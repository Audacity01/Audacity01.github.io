/**
 * Edge Crossing demo runtime (docs/DESIGN_SPEC.md §6.6), loaded for [data-module="edge-crossing"] when visible, or
 * on the first focus or press inside the figure.
 *
 * - Mount: handlers only. The loader (core/modules.ts, tier 1) has already made the stage a focusable role="group"
 *   with its label, role description and help, so Tab reaches it while this chunk loads. Strings come from the
 *   figure's <script type="application/json" data-strings> (label and roleDescription are the loader's); this chunk
 *   never imports copy.ts. The loader mounts each root once.
 * - Physics: src/lib/crossing.ts (pure). `state` is the semantic pointer, `view` what is drawn. A scripted glide sets
 *   `state` to its end at once (an interrupted glide snaps there); the autoplay moves both together.
 * - Input: the mouse drives the pointer 1:1 (rAF-throttled, reads before writes), the keyboard on the focused stage,
 *   the four buttons, a touch drag on the 44 px handle (the only touch-action:none element), tap-to-cross. A touch or
 *   pen press on the stage counts only when it ends as a tap: a scroll that starts on the stage (pointercancel) is
 *   not input, so the autoplay still runs.
 * - Output: custom properties and data attributes on the stage (never the <use> shadow DOM), the status readout,
 *   the position line `${id}-where` (part of the stage's description, not live; while the stage has focus written
 *   only when the screen changes, after keyboard and scripted moves and when a drag or hover ends; never during the
 *   autoplay or Replay, only at their end) and throttled polite announcements from user actions only (never from
 *   the autoplay; mouse-hover crossings only once a press or focus in the figure has armed them; a keyboard push
 *   against an outer edge once per push).
 * - Motion: autoplay once (full motion only), cancelled by any input; under reduced motion glides become instant
 *   states and flashes become steady 1 s colour states. A stage already on screen at mount keeps its static frame.
 *   An input or a scroll-away that cancels the autoplay before it played rests the pointer on that frame.
 */
import type { ModuleMount } from '../core/modules';
import type { CopyDoneDetail } from '../core/clipboard';
import { deskLayout } from '../../data/displays';
import {
  AUTOPLAY, FRAMES, NUDGE_MM, NUDGE_SHIFT_MM, along, autoplayAt, centre, easeGlide, local, marks, mouseTarget, nearSeam,
  nudge, other, rectOf, scene, seamLocal, seamMid, settle, sharedEdgeX, step,
  type CrossEvent, type PointerState, type ScreenId, type StepResult,
} from '../../lib/crossing';

interface Strings {
  messages: Record<'crossedToMac' | 'crossedBack' | 'blocked' | 'onWindows' | 'onMac' | 'recalled' | 'replaying' | 'pasted' | 'wall', string>;
  readout: { screen: string; coords: string };
  where: string;
  active: string;
  edge: string;
  os: Record<ScreenId, string>;
}
type Source = 'key' | 'pointer';

const GLIDE = 600;           // button and tap crossings (--ease-glide)
const PUSH = 200;            // the push against the wall at the end of "Try above the laptop"
const PULSE = 300;           // seam 2 > 4 > 2 px
const FLASH = 200;           // blocked wall flash
const STEADY = 1000;         // reduced motion: a flash becomes a steady colour state
const PACKET = 500;          // paste packet along the LAN link
const HOLD = 400;            // reduced-motion replay: three states, 400 ms apart
const CUE_OUT = 400;         // cue fade (--dur-base)
const WAKE_HOLD = 30_000;    // the Wi-Fi stays awake this long after the pointer leaves
const AUTO_DWELL = 1500;     // ≥ 50% visible this long before the autoplay starts
const EDGE_GAP = 44;         // the touch handle's centre keeps ≥ 20 px + half its 44 px (+ 2 px for the glyph hotspot) from the viewport edges
const CROP_BELOW = 640;      // figure width under which the crop frame shows (the container query in EdgeCrossing)
/** Short landscape screens always show the full frame (edge-crossing.css and crossing-figure.css use this query). */
const SHORT_LANDSCAPE = '(orientation: landscape) and (max-height: 520px)';
const PIN = 2;               // px: a pointer outside the crop waits this far inside its left edge (EdgeCrossing CSS)

const fill = (template: string, vars: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ''));

const mount: ModuleMount = (root, env) => {
  const $ = <T extends Element>(selector: string) => root.querySelector<T>(selector);
  const stage = $<HTMLElement>('.xing__stage');
  const pointer = $<HTMLElement>('.xing__pointer');
  const handle = $<HTMLElement>('.xing__handle');
  const readout = $<HTMLElement>('[data-xing-readout]');
  const coords = $<HTMLElement>('[data-xing-coords]');
  const status = $<HTMLElement>('.xing__status');
  const paste = $<HTMLElement>('.xing__paste');
  const cue = $<HTMLElement>('.xing__cue');
  const packet = $<HTMLElement>('.xing__packet');
  const controls = $<HTMLElement>('.xing__controls');
  const json = $<HTMLScriptElement>('script[data-strings]')?.textContent;
  if (!stage || !pointer || !handle || !readout || !coords || !status || !paste || !cue || !packet || !json) return;
  const t = JSON.parse(json) as Strings;
  const svgs = [...stage.querySelectorAll<SVGSVGElement>('.xf-svg')];
  // The position line joins the stage's description after the help the loader set with the stage's role (the
  // loader mounts each root once). It is never live.
  const whereLine = document.getElementById(`${root.id}-where`);
  const described = stage.getAttribute('aria-describedby');
  if (whereLine && described) stage.setAttribute('aria-describedby', `${described} ${whereLine.id}`);

  const layout = deskLayout();
  const lanPath = scene(layout).lanPath;
  const m = marks(layout);
  const mid = seamMid(layout);

  const ac = new AbortController();
  env.signal.addEventListener('abort', () => ac.abort(), { once: true });
  const on = <E extends Event>(target: EventTarget, type: string, fn: (e: E) => void, passive = false) =>
    target.addEventListener(type, fn as EventListener, { signal: ac.signal, passive });

  const timers = new Map<string, number>();
  const later = (key: string, ms: number, fn: () => void) => {
    window.clearTimeout(timers.get(key));
    timers.set(key, window.setTimeout(() => { timers.delete(key); fn(); }, ms));
  };
  const cancelTimer = (key: string) => { window.clearTimeout(timers.get(key)); timers.delete(key); };
  const rafs = new Map<string, number>();
  const cancelRaf = (key: string) => { cancelAnimationFrame(rafs.get(key) ?? 0); rafs.delete(key); };
  const reduced = () => env.profile.get() === 'reduce';
  const coarse = matchMedia('(pointer: coarse)');

  // ---- State ----
  let played = false;              // a sequence (the autoplay or Replay) has started: the autoplay runs at most once
  let interacted = false;
  /** Pointer crossings and blocks from plain mouse hover stay silent until a deliberate action: a press on the stage,
   *  focus inside the figure (the stage, a control, Copy). Leaving the figure with focus disarms them again (§5.13). */
  let armed = root.contains(document.activeElement);   // focus may already be inside: it started the load
  // The pointer starts on the ultrawide for the autoplay, unless the static frame (pointer just past the seam on
  // the laptop) is already on screen: an anchor jump or a fast scroll. Then it stays put, with no snap at mount,
  // and the autoplay starts from it. Reduced motion always keeps the static frame.
  const shown = (() => {
    const r = stage.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < innerHeight;
  })();
  let state: PointerState = reduced() || shown ? m.toMac : m.start;
  let view = state;
  let edgeY: number | null = null; // blocked readout: mm from the top of the active screen
  let wasBlocked = false;          // pointer input flashes and announces a block once, not on every move
  let pushed = '';                 // the arrow key whose push against an outer edge was announced (once per push)
  let whereDue = false;            // the position line is due: a keyboard or scripted move, a drag, hover or sequence ended
  let trail = true;                // the static frame's trajectory shows until a visitor takes over from a sequence
  let pastePending = false;        // a successful copy waits for the next arrival on the Mac
  let pasteOnArrival = false;
  let sayPaste = false;            // Replay announces the paste when it lands
  let awake = nearSeam(layout, state);

  // ---- Coordinates: the visible SVG's CTM, recomputed after pointerenter, scroll and resize ----
  let ctm: DOMMatrix | null = null;
  let inverse: DOMMatrix | null = null;
  const invalidate = () => { ctm = inverse = null; };
  const measure = () => {
    if (!ctm) {
      ctm = svgs.find((svg) => svg.getBoundingClientRect().width > 0)?.getScreenCTM() ?? null;
      inverse = ctm?.inverse() ?? null;
    }
  };
  const toMm = (x: number, y: number) => {
    measure();
    if (!inverse) return null;
    const p = new DOMPoint(x, y).matrixTransform(inverse);
    return { x: p.x, y: p.y };
  };
  let cropped = false;             // the crop frame is showing: part of the ultrawide is out of view
  let width = CROP_BELOW;          // the figure's width, from the ResizeObserver
  const shortLandscape = matchMedia(SHORT_LANDSCAPE);
  const reframe = () => {
    invalidate();
    cropped = width < CROP_BELOW && !shortLandscape.matches;
    schedule();
  };
  on(window, 'scroll', invalidate, true);
  on(stage, 'pointerenter', invalidate);
  on(shortLandscape, 'change', reframe);
  const ro = new ResizeObserver((entries) => {
    width = entries[0]?.contentRect.width ?? width;
    reframe();
  });
  ro.observe(root);

  // ---- Effects ----
  const tween = (key: string, ms: number, frameFn: (p: number) => void, done: () => void) => {
    cancelRaf(key);
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      frameFn(p);
      if (p < 1) rafs.set(key, requestAnimationFrame(tick));
      else { rafs.delete(key); done(); }
    };
    rafs.set(key, requestAnimationFrame(tick));
  };
  const prop = (name: string, value: string | null) => {
    if (value === null) stage.style.removeProperty(name);
    else stage.style.setProperty(name, value);
  };
  /** A colour or width held for `ms`, then released. */
  const hold = (name: string, value: string, ms: number) => {
    prop(name, value);
    later(name, ms, () => prop(name, null));
  };
  const pulse = () => {
    if (reduced()) return hold('--xa-seam-w', '4px', STEADY);
    tween('seam', PULSE, (p) => prop('--xa-seam-w', `${(2 + 2 * Math.sin(Math.PI * p)).toFixed(2)}px`), () => prop('--xa-seam-w', null));
  };
  const flash = (screen: ScreenId) => hold(`--xa-wall-${screen}`, 'var(--accent)', reduced() ? STEADY : FLASH);
  const showPaste = () => {
    paste.hidden = false;
    if (reduced()) return hold('--xa-lan', 'var(--accent)', STEADY);
    const place = (p: number) => {
      const at = along(lanPath, easeGlide(p));
      packet.style.setProperty('--ax', at.x.toFixed(2));
      packet.style.setProperty('--ay', at.y.toFixed(2));
    };
    place(0);
    packet.hidden = false;
    tween('packet', PACKET, place, () => { packet.hidden = true; });
  };
  /** The pointer is on the Mac: a pending paste lands (Replay announces it then; other moves already said so). */
  const land = () => {
    if (!pasteOnArrival) return;
    pasteOnArrival = false;
    showPaste();
    if (sayPaste) env.announce(t.messages.pasted);
    sayPaste = false;
  };
  /** The drawn pointer crossed the seam: it pulses (the chips glide in CSS), and arriving on the Mac lands a paste. */
  const crossed = (to: ScreenId) => {
    pulse();
    if (to === 'lt') land();
  };

  // ---- Rendering (one rAF: reads first, then writes) ----
  let frame = 0;
  let rendering = false;
  let pending: { x: number; y: number; dx: number; dy: number } | null = null;
  const written = { px: '', py: '', hdx: '', text: '', at: '', edge: false, off: false, screen: '', where: whereLine?.textContent ?? '' };
  /** In the crop, a pointer on the cut-off part of the ultrawide waits at the frame's edge (CSS dims it). */
  const offFrame = () => cropped && view.x < FRAMES.crop.x;

  const render = () => {
    rendering = true;
    // Read
    if (pending || coarse.matches) measure();
    if (pending) {
      const p = toMm(pending.x, pending.y);
      if (p) apply(step(layout, state, mouseTarget(layout, state, { x: p.x + pending.dx, y: p.y + pending.dy })), 'pointer');
      pending = null;
    }
    const off = offFrame();
    let hdx = 0;
    if (coarse.matches && ctm) {
      // Where the glyph is drawn: at its position, or pinned 2 px inside the crop's left edge (CSS, data-off).
      const x = off ? ctm.a * FRAMES.crop.x + ctm.e + PIN : ctm.a * view.x + ctm.c * view.y + ctm.e;
      hdx = Math.min(innerWidth - EDGE_GAP, Math.max(EDGE_GAP, x)) - x;
    }
    if (nearSeam(layout, view)) {
      awake = true;
      cancelTimer('wake');
    } else if (awake && !timers.has('wake')) {
      later('wake', WAKE_HOLD, () => { awake = false; schedule(); });
    }
    // Write
    const px = view.x.toFixed(2);
    const py = view.y.toFixed(2);
    const h = `${Math.round(hdx)}px`;
    if (px !== written.px) pointer.style.setProperty('--px', (written.px = px));
    if (py !== written.py) pointer.style.setProperty('--py', (written.py = py));
    if (h !== written.hdx) handle.style.setProperty('--hdx', (written.hdx = h));
    if (off !== written.off) pointer.toggleAttribute('data-off', (written.off = off));
    if (stage.dataset.screen !== view.screen) stage.dataset.screen = view.screen;
    stage.toggleAttribute('data-wake', awake);
    const at = local(layout, view);
    const text = edgeY !== null ? fill(t.edge, { y: edgeY.toFixed(1) }) : fill(t.readout.screen, { active: t.active, os: t.os[view.screen] });
    const where = edgeY !== null ? '' : fill(t.readout.coords, { x: at.x.toFixed(1), y: at.y.toFixed(1) });
    if (text !== written.text) readout.textContent = written.text = text;
    if (where !== written.at) coords.textContent = written.at = where;
    if ((edgeY !== null) !== written.edge) {
      written.edge = edgeY !== null;
      if (written.edge) status.dataset.state = 'edge';
      else delete status.dataset.state;
    }
    // The position line (the semantic pointer): on a new screen, when a keyboard or scripted move made it due, or
    // freely while the stage isn't focused (a focused element's changed description may be spoken); never
    // mid-sequence (the autoplay and Replay write it once, at their end).
    if (whereLine && !sequence && !stepping && (whereDue || state.screen !== written.screen || document.activeElement !== stage)) {
      whereDue = false;
      written.screen = state.screen;
      const p = local(layout, state);
      const line = fill(t.where, { os: t.os[state.screen], x: Math.round(p.x), y: Math.round(p.y) });
      if (line !== written.where) whereLine.textContent = written.where = line;
    }
    rendering = false;
  };
  const schedule = () => {
    if (rendering || frame) return;
    frame = requestAnimationFrame(() => { frame = 0; render(); });
  };

  // ---- Announcements (press, keyboard or pointer actions only) ----
  const crossMessage = (e: Extract<CrossEvent, { type: 'cross' }>) =>
    fill(e.to === 'lt' ? t.messages.crossedToMac : t.messages.crossedBack, { mm: Math.round(e.yLocal) });
  const blockedMessage = (e: CrossEvent, screen: ScreenId) => {
    const seam = seamLocal(layout, screen);
    return fill(t.messages.blocked, { mm: Math.round(e.yLocal), y0: Math.round(seam.y0), y1: Math.round(seam.y1) });
  };
  /** Arriving on the Mac with a copied address: the paste lands there, and the same message says so. */
  const arrive = (message: string, to: ScreenId) => {
    if (to !== 'lt' || !pastePending) return message;
    pastePending = false;
    pasteOnArrival = true;
    return `${message} ${t.messages.pasted}`;
  };

  /** An immediate move (keyboard, mouse, touch drag) under the crossing rules. Pointer moves announce only once armed. */
  const apply = (r: StepResult, source: Source) => {
    state = view = r.state;
    const e = r.event;
    const blocked = e?.type === 'blocked' && e.edge === 'shared';
    const say = source === 'key' || armed;
    edgeY = null;
    if (e?.type === 'cross') {
      const message = arrive(crossMessage(e), e.to);
      crossed(e.to);
      if (say) env.announce(message);
    } else if (blocked) {
      edgeY = e.yLocal;
      if (source === 'key' || !wasBlocked) {
        flash(state.screen);
        if (say) env.announce(blockedMessage(e, state.screen));
      }
    }
    wasBlocked = blocked;
    if (source === 'pointer') pushed = '';
    schedule();
  };

  // ---- Scripted glides (buttons, tap) ----
  let glideEnd: (() => void) | null = null;
  const stopGlide = () => {
    const end = glideEnd;
    if (!end) return;
    glideEnd = null;
    cancelRaf('glide');
    end();
  };
  /** Glides the drawn pointer along `points` (the semantic state is the last point from the start), then `done`.
   *  A glide with nowhere to go finishes at once. */
  const glide = (points: PointerState[], ms: number, done: () => void = () => {}) => {
    stopGlide();
    const last = points[points.length - 1]!;
    state = last;
    wasBlocked = false;
    pushed = '';
    whereDue = true;
    const finish = () => {
      if (view.screen !== last.screen) crossed(last.screen);
      view = last;
      done();
      schedule();
    };
    if (reduced() || points.every((p) => p.screen === last.screen && p.x === last.x && p.y === last.y)) return finish();
    glideEnd = finish;
    tween('glide', ms, (p) => {
      const next = along(points, easeGlide(p));
      if (next.screen !== view.screen) crossed(next.screen);
      view = next;
      render();
    }, () => { glideEnd = null; finish(); });
  };

  const edgePoint = (screen: ScreenId): PointerState => ({ screen, x: sharedEdgeX(layout, screen), y: mid });
  /** The legal crossing at the seam midpoint, as the physics reports it. */
  const seamCross = (from: ScreenId) => {
    const dir = from === 'uw' ? 1 : -1;
    const edge = sharedEdgeX(layout, from);
    return step(layout, { screen: from, x: edge - dir, y: mid }, { x: edge + dir, y: mid }).event;
  };

  /** Animated crossing to `to` through the seam midpoint, ending at `end` (default: 40 mm into that screen).
   *  Already on that screen, it glides to `end`; on the Mac a copied address still lands when the glide ends (the
   *  one message says so: "Pointer on the Mac. Pasted on the Mac."). */
  const crossTo = (to: ScreenId, end: PointerState = to === 'lt' ? m.toMac : m.toWindows) => {
    edgeY = null;
    if (state.screen === to) {
      env.announce(to === 'lt' ? arrive(t.messages.onMac, to) : t.messages.onWindows);
      return glide([view, end], GLIDE, to === 'lt' ? land : undefined);
    }
    const e = seamCross(other(to));
    if (e?.type === 'cross') env.announce(arrive(crossMessage(e), to));
    glide([view, edgePoint(other(to)), edgePoint(to), end], GLIDE);
  };

  /** Up to the ultrawide's right edge above the laptop, then a push right: blocked. */
  const tryAbove = () => {
    const probe = m.above;
    const r = step(layout, probe, { x: sharedEdgeX(layout, 'uw') + NUDGE_MM, y: probe.y });
    const path: PointerState[] = state.screen === 'lt' ? [view, edgePoint('lt'), edgePoint('uw'), probe, r.state] : [view, probe, r.state];
    edgeY = null;
    if (r.event) env.announce(blockedMessage(r.event, 'uw'));
    glide(path, GLIDE + PUSH, () => {
      if (r.event?.type !== 'blocked') return;
      edgeY = r.event.yLocal;
      flash('uw');
    });
  };

  /** Keyboard jumps (MouseBridge's Ctrl+Alt+Shift+1…9 and +Esc): instant, not through the seam. A jump to the Mac,
   *  from Windows or on the Mac already, lands a copied address there (arrive() adds it to the message). */
  const jump = (screen: ScreenId, message: string) => {
    stopGlide();
    state = view = centre(layout, screen);
    edgeY = null;
    wasBlocked = false;
    pushed = '';
    whereDue = true;
    env.announce(arrive(message, screen));
    if (screen === 'lt') land();
    schedule();
  };

  // ---- Autoplay (once, full motion) and Replay ----
  let sequence = 0;                // rAF id while the scripted crossing runs
  let stepping = false;            // reduced-motion replay stepper
  const stopSequence = () => {
    cancelAnimationFrame(sequence);
    sequence = 0;
    if (!stepping) return;
    stepping = false;
    cancelTimer('step-1');
    cancelTimer('step-2');
  };
  const hideCue = (now = false) => {
    cancelTimer('cue');
    if (cue.hidden) return;
    if (now || reduced()) {
      cancelTimer('cue-out');
      cue.classList.remove('is-leaving');
      cue.hidden = true;
      return;
    }
    cue.classList.add('is-leaving');
    later('cue-out', CUE_OUT, () => { cue.hidden = true; cue.classList.remove('is-leaving'); });
  };
  /**
   * The scripted crossing (2.3 s of motion) shared by the autoplay and Replay; the autoplay ends with the cue.
   * Replay starts over from the ultrawide centre. The autoplay starts from the pointer on screen: when the static
   * frame was kept at mount (pointer on the laptop), its first leg glides from there back through the seam to the
   * approach point instead (same 1.2 s), so nothing snaps.
   */
  const play = (autoplay: boolean) => {
    stopGlide();
    stopSequence();
    played = true;
    edgeY = null;
    wasBlocked = false;
    if (!autoplay && pastePending) {
      pastePending = false;
      pasteOnArrival = sayPaste = true;
    }
    const from = autoplay ? view : m.start;
    const atStart = from.screen === m.start.screen && from.x === m.start.x && from.y === m.start.y;
    const lead = atStart ? null : from.screen === 'lt' ? [from, edgePoint('lt'), edgePoint('uw'), m.approach] : [from, m.approach];
    state = view = from;
    schedule();
    if (reduced()) {
      stepping = true;
      later('step-1', HOLD, () => { state = view = m.approach; schedule(); });
      later('step-2', HOLD * 2, () => {
        stepping = false;
        state = view = m.toMac;
        crossed('lt');
        whereDue = true;
        schedule();
      });
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const ms = now - start;
      const next = lead && ms <= AUTOPLAY.glide ? along(lead, easeGlide(ms / AUTOPLAY.glide)) : autoplayAt(layout, ms);
      if (next.screen !== view.screen) crossed(next.screen);
      state = view = next;
      render();
      if (ms < AUTOPLAY.drift) {
        sequence = requestAnimationFrame(tick);
        return;
      }
      sequence = 0;
      whereDue = true;
      schedule();
      if (autoplay && !interacted) {
        cue.hidden = false;
        later('cue', AUTOPLAY.cueFor, () => hideCue());
      }
    };
    sequence = requestAnimationFrame(tick);
  };

  /** The composed static frame: the pointer just past the seam on the laptop. */
  const rest = () => {
    state = view = m.toMac;
    schedule();
  };
  /**
   * Any input: a running sequence stops where it is, the pending autoplay is off, the cue fades. Once a sequence
   * ran or has played, the trajectory gives way to the visitor. The first input before any sequence keeps the
   * trajectory and rests the pointer on the static frame, unless the input places the pointer itself (`place`
   * false: a mouse move, a handle drag, a button, a tap on a screen).
   */
  const input = (place = true) => {
    const running = !!sequence || stepping;
    if (running) stopSequence();
    cancelTimer('auto');
    hideCue();
    if (trail && (running || played)) {
      trail = false;
      prop('--xa-trail', '0');
    } else if (place && !interacted && !played) {
      rest();
    }
    interacted = true;
  };

  let visible = false;
  const canAutoplay = () => !played && !interacted && !reduced() && document.visibilityState === 'visible';
  /** Scrolled away or the page hidden: the pending autoplay waits; one cut short rests on the static frame. */
  const halt = () => {
    cancelTimer('auto');
    if (!sequence || interacted) return;
    stopSequence();
    rest();
  };
  const io = new IntersectionObserver((entries) => {
    const entry = entries[entries.length - 1];
    visible = !!entry && entry.isIntersecting && entry.intersectionRatio >= 0.5;
    if (!visible) halt();
    else if (canAutoplay() && !timers.has('auto')) {
      later('auto', AUTO_DWELL, () => {
        if (visible && canAutoplay()) play(true);
      });
    }
  }, { threshold: [0, 0.5] });
  io.observe(stage);
  on(document, 'visibilitychange', () => {
    if (document.visibilityState !== 'visible') halt();
  });

  // ---- Keyboard: on the focused stage only (Tab, Shift+Tab and Esc stay native: no trap) ----
  on<KeyboardEvent>(stage, 'keydown', (e) => {
    if (e.target !== stage || e.ctrlKey || e.altKey || e.metaKey) return;
    const d = e.shiftKey ? NUDGE_SHIFT_MM : NUDGE_MM;
    const move = ({ ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] } as Record<string, [number, number]>)[e.key];
    if (move) {
      input();
      stopGlide();
      whereDue = true;
      const r = nudge(layout, state, move[0], move[1]);
      apply(r, 'key');
      // An outer edge (no screen beyond it) is said once per push: again after a free move or a new direction.
      const wall = r.event?.type === 'blocked' && r.event.edge === 'outer' ? e.key : '';
      if (wall && wall !== pushed) env.announce(t.messages.wall);
      pushed = wall;
    } else if (e.key === '1' || e.key === 'Home') {
      input();
      jump('uw', e.key === 'Home' ? t.messages.recalled : t.messages.onWindows);
    } else if (e.key === '2') {
      input();
      jump('lt', t.messages.onMac);
    } else {
      return;
    }
    e.preventDefault();
  });

  // ---- Buttons (ignored while the loader still marks them aria-disabled) ----
  if (controls) on<MouseEvent>(controls, 'click', (e) => {
    const button = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-xing-action]') : null;
    if (!button || button.getAttribute('aria-disabled') === 'true') return;
    armed = true;
    input(false);
    const action = button.dataset.xingAction;
    if (action === 'cross') crossTo('lt');
    else if (action === 'back') crossTo('uw');
    else if (action === 'above') tryAbove();
    else if (action === 'replay') {
      env.announce(t.messages.replaying);
      play(false);
    }
  });

  // ---- Mouse: the bridged pointer follows 1:1 with no easing (the system cursor is never hidden) ----
  let pointerType = '';
  let dragging: number | null = null;
  let press: number | null = null; // a touch or pen press on the stage: input only if it ends as a tap, not a scroll
  on<PointerEvent>(stage, 'pointerdown', (e) => {
    pointerType = e.pointerType;
    if (e.pointerType !== 'mouse') {
      press = e.pointerId;
      return;
    }
    armed = true;
    input(false);
  });
  on(stage, 'pointerleave', () => {
    whereDue = true;
    schedule();
  });
  on(root, 'focusin', () => { armed = true; });
  on<FocusEvent>(root, 'focusout', (e) => {
    if (!(e.relatedTarget instanceof Node && root.contains(e.relatedTarget))) armed = false;
  });
  on<PointerEvent>(stage, 'pointermove', (e) => {
    if (e.pointerType !== 'mouse' || dragging !== null) return;
    input(false);
    stopGlide();
    pending = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    schedule();
  });

  // ---- Touch: drag the handle with pointer capture, or tap a screen to cross to it (WCAG 2.5.7) ----
  let grab = { dx: 0, dy: 0 };
  on<PointerEvent>(handle, 'pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    armed = true;                  // a deliberate grab (touch-action: none), unlike a press on the stage
    input(false);
    stopGlide();
    dragging = e.pointerId;
    handle.setPointerCapture(e.pointerId);
    const p = toMm(e.clientX, e.clientY);
    // A pointer waiting at the crop's edge comes straight to the finger, at once.
    if (p && !offFrame()) grab = { dx: view.x - p.x, dy: view.y - p.y };
    else {
      grab = { dx: 0, dy: 0 };
      pending = { x: e.clientX, y: e.clientY, ...grab };
      schedule();
    }
    wasBlocked = false;
  });
  on<PointerEvent>(handle, 'pointermove', (e) => {
    if (e.pointerId !== dragging) return;
    pending = { x: e.clientX, y: e.clientY, ...grab };
    schedule();
  });
  const release = (e: PointerEvent) => {
    if (e.pointerId !== dragging) return;
    dragging = null;
    whereDue = true;
    schedule();
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) on(handle, type, release);

  /** Where a tap lands on a screen (not on the clipboard chip or the handle), as a settled pointer state. */
  const tapped = (e: MouseEvent): PointerState | undefined => {
    if (!(e.target instanceof Element) || e.target.closest('.xing__clip, .xing__handle')) return;
    const p = toMm(e.clientX, e.clientY);
    const hit = p && (['uw', 'lt'] as const).find((screen) => {
      const r = rectOf(layout, screen);
      return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    });
    return p && hit ? settle(layout, { screen: hit, x: p.x, y: p.y }) : undefined;
  };
  // A touch or pen press is input once it ends as a tap. A pointercancel means the browser took the gesture for a
  // scroll or a pinch: not input, so the pending autoplay and its visibility watch carry on.
  on<PointerEvent>(stage, 'pointerup', (e) => {
    if (e.pointerId !== press) return;
    press = null;
    armed = true;
    input(!tapped(e));
  });
  on<PointerEvent>(stage, 'pointercancel', (e) => { if (e.pointerId === press) press = null; });
  on<MouseEvent>(stage, 'click', (e) => {
    if (pointerType === 'mouse' || pointerType === '') return;
    const to = tapped(e);
    armed = true;
    input(!to);
    if (to) crossTo(to.screen, to);
  });

  // ---- Clipboard: a successful copy pastes on the next arrival on the Mac ----
  on<CustomEvent<CopyDoneDetail>>(root, 'copy:done', (e) => {
    armed = true;
    input();
    if (e.detail.ok) pastePending = true;
  });

  // ---- Motion toggle or OS reduce mid-way: everything jumps to its final state ----
  const unsubscribe = env.profile.subscribe((profile) => {
    if (profile !== 'reduce') return;
    cancelTimer('auto');
    if (sequence || stepping) {
      stopSequence();
      rest();
    }
    stopGlide();
    for (const key of [...rafs.keys()]) cancelRaf(key);
    prop('--xa-seam-w', null);
    packet.hidden = true;
    hideCue(true);
    schedule();
  });

  schedule();

  return () => {
    ac.abort();
    io.disconnect();
    ro.disconnect();
    unsubscribe();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(sequence);
    for (const id of rafs.values()) cancelAnimationFrame(id);
    for (const id of timers.values()) window.clearTimeout(id);
  };
};

export default mount;
