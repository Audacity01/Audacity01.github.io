/**
 * Masthead inspector (docs/DESIGN_SPEC.md §6.2.7): the cursor reads the name like the DevTools element picker.
 * Mouse only; hero.ts imports it on the first mouse move over .hero__grid after html.mast-done and mounts it on
 * that grid, with the pointer's last position over it: a pointer already resting on a line gets the lens and the
 * chip in the first frame after mount, without another move. No GSAP: its own rAF loop, running only while
 * something is moving.
 *
 * - Geometry: character boxes are cached and re-read only after a scroll (plus the scrub's 0.6 s settle), a
 *   resize or the font swap, at the start of a frame, before any write.
 * - Lens: lens_i = max(0, 1 - d_i / (1.2 x average box width))^2, eased with x += (t - x)(1 - e^(-dt / 90 ms));
 *   on leaving a line every lens eases back to 0 (about 600 ms). Written as --lens on each .ch, quantised to 0.01
 *   and skipped when unchanged. Under reduced motion the lens snaps.
 * - The hovered letter gets .is-inspected (tinted box, accent outline) and a DevTools chip above it, from the
 *   grid's data-chip template: `span.ch · V · 0.869em × 0.729em · wght 200–800`.
 * - Their styles (CSS, below) ship with this chunk, not in the page's inline CSS: only a fine pointer that reaches
 *   the masthead ever needs them, and the home page's first bytes are budgeted (§8).
 */
import type { ModuleEnv } from '../core/modules';

/** Lens radius, in average character widths. */
const REACH = 1.2;
/** Easing time constants (ms): toward the pointer, and back to rest (e^(-600 / 130) is about 1 %). */
const TAU_IN = 90;
const TAU_OUT = 130;
const SETTLED = 0.004;
/** The scroll decompile's scrub smoothing (0.6 s) keeps moving the lines after the last scroll event. */
const SCROLL_SETTLE_MS = 700;

/**
 * The inspected box and the chip (mono --step--2, --text-2 on --surface, z-index --z-chip), in a <style> added at
 * mount. Written minified, with the prefix the CSS minifier would add for Safari (it never sees this string).
 * - The chip sits 8 px above the box; in spec view (Masthead.astro's per-letter chips, 2 px above the boxes, desktop
 *   layout only) it takes their row, so it covers them whole.
 * - One line wherever it fits; in a narrow window it wraps at the separators (inspect(): nowrap segments) inside its
 *   shrink-to-fit width (the grid, less the anchored edge) instead of running past the grid and being clipped.
 */
const CSS = '.ch.is-inspected::before{background-color:var(--tint);outline-color:var(--accent);opacity:1}'
  + '.mast-chip{position:absolute;z-index:var(--z-chip);padding:4px 8px;border:var(--hairline-strong);'
  + 'background-color:var(--surface);color:var(--text-2);font-family:var(--font-mono);font-size:var(--step--2);'
  + 'font-weight:400;font-feature-settings:"zero" 1;line-height:1.3;white-space:normal;pointer-events:none;'
  + '-webkit-user-select:none;user-select:none;opacity:0;transform:translateY(calc(-100% - var(--lift,8px)));'
  + 'transition:opacity var(--dur-fast) var(--ease-snap)}'
  + '.mast-chip>span{white-space:nowrap}.mast-chip.is-on{opacity:1}'
  + '@media (min-width:1024px) and (min-height:541px){.mast-chip{--lift:calc(8px - 6px * clamp(0,(var(--spec) - .5) * 1000,1))}}';

interface Box { l: number; t: number; r: number; b: number; cx: number; cy: number }
/** Where the pointer is, in viewport coordinates (hero.ts passes its last mouse event over the grid). */
export interface Point { clientX: number; clientY: number }

/** A ModuleMount, plus where the pointer was when hero.ts loaded it. */
const inspector = (grid: HTMLElement, env: ModuleEnv, at?: Point): void | (() => void) => {
  const chars = [...grid.querySelectorAll<HTMLElement>('.mast-line .ch')];
  const lines = [...grid.querySelectorAll<HTMLElement>('.mast-line')];
  const n = chars.length;
  if (n === 0) return;
  const ac = new AbortController();
  const { signal } = ac;
  env.signal.addEventListener('abort', () => ac.abort(), { once: true });
  const passive = { signal, passive: true } as const;

  const boxes: Box[] = chars.map(() => ({ l: 0, t: 0, r: 0, b: 0, cx: 0, cy: 0 }));
  const advances: string[] = chars.map(() => '');
  const lens = new Float64Array(n);
  const written = new Float64Array(n).fill(-1);
  const template = grid.dataset.chip ?? '';
  let reach = 1;
  let grid0 = { l: 0, t: 0, w: 0 };
  let rectsDirty = true;
  let stepDirty = true;
  let movingUntil = 0;
  let inside = false;
  let px = 0;
  let py = 0;
  let raf = 0;
  let last = 0;
  let inspected = -1;

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const chip = document.createElement('span');
  chip.className = 'mast-chip';
  chip.setAttribute('aria-hidden', 'true');
  chip.dataset.print = 'hide';
  grid.append(chip);

  /** Read phase only. */
  const measure = () => {
    const g = grid.getBoundingClientRect();
    grid0 = { l: g.left, t: g.top, w: g.width };
    let sum = 0;
    chars.forEach((ch, i) => {
      const r = ch.getBoundingClientRect();
      const box = boxes[i]!;
      box.l = r.left;
      box.t = r.top;
      box.r = r.right;
      box.b = r.bottom;
      box.cx = r.left + r.width / 2;
      box.cy = r.top + r.height / 2;
      sum += r.width;
      if (stepDirty) advances[i] = (Number.parseFloat(getComputedStyle(ch).getPropertyValue('--adv')) || 0).toFixed(3);
    });
    reach = Math.max(1, (REACH * sum) / n);
    rectsDirty = false;
    stepDirty = false;
  };

  const inspect = (i: number) => {
    if (inspected >= 0) chars[inspected]?.classList.remove('is-inspected');
    inspected = i;
    if (i < 0) {
      chip.classList.remove('is-on');
      return;
    }
    const ch = chars[i]!;
    ch.classList.add('is-inspected');
    // Nowrap segments: a narrow window wraps the chip only after a ' · ' separator, never inside '200–800'.
    const parts = template.replace('{char}', ch.textContent ?? '').replace('{adv}', advances[i] ?? '').split(' · ');
    chip.replaceChildren(...parts.flatMap((part, n) => {
      const seg = document.createElement('span');
      seg.textContent = n < parts.length - 1 ? `${part} ·` : part;
      return n ? [' ', seg] : [seg];
    }));
    place(i);
    chip.classList.add('is-on');
  };
  /** Anchors the chip above box i, on the side that keeps it inside the grid (left half: left edges). */
  const place = (i: number) => {
    const box = boxes[i]!;
    const rightHalf = box.cx - grid0.l > grid0.w / 2;
    chip.style.left = rightHalf ? 'auto' : `${box.l - grid0.l}px`;
    chip.style.right = rightHalf ? `${grid0.l + grid0.w - box.r}px` : 'auto';
    chip.style.top = `${box.t - grid0.t}px`;
  };

  const tick = (now: number) => {
    raf = 0;
    const dt = last ? Math.min(64, now - last) : 16;
    last = now;
    const settling = now < movingUntil;
    const measured = rectsDirty || settling;
    if (measured) measure();                                     // read
    const snap = env.profile.get() === 'reduce';
    const ease = snap ? 1 : 1 - Math.exp(-dt / (inside ? TAU_IN : TAU_OUT));
    let hit = -1;
    let moving = false;
    for (let i = 0; i < n; i++) {
      const box = boxes[i]!;
      let target = 0;
      if (inside) {
        target = Math.max(0, 1 - Math.hypot(px - box.cx, py - box.cy) / reach) ** 2;
        if (px >= box.l && px < box.r && py >= box.t && py < box.b) hit = i;
      }
      let x = lens[i]! + (target - lens[i]!) * ease;
      if (Math.abs(target - x) < SETTLED) x = target;
      else moving = true;
      lens[i] = x;
    }
    for (let i = 0; i < n; i++) {                                // write
      const q = Math.round(lens[i]! * 100) / 100;
      if (q === written[i]) continue;
      written[i] = q;
      chars[i]!.style.setProperty('--lens', String(q));
    }
    if (hit !== inspected) inspect(hit);
    else if (measured && inspected >= 0) place(inspected);
    if (moving || (inside && settling)) raf = requestAnimationFrame(tick);
    else last = 0;
  };
  const schedule = () => { raf ||= requestAnimationFrame(tick); };

  for (const line of lines) {
    line.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse') return;
      inside = true;
      px = event.clientX;
      py = event.clientY;
      schedule();
    }, passive);
    line.addEventListener('pointerleave', () => {
      inside = false;
      schedule();
    }, passive);
  }
  addEventListener('scroll', () => {
    rectsDirty = true;
    movingUntil = performance.now() + SCROLL_SETTLE_MS;
    if (inside || inspected >= 0) schedule();
  }, passive);
  addEventListener('resize', () => {
    rectsDirty = true;
    stepDirty = true;
    schedule();
  }, passive);
  void document.fonts.ready.then(() => {
    rectsDirty = true;
    stepDirty = true;
  });
  // The pointer that loaded this module may have come to rest on a line: inspect it now (measured in the tick).
  if (at && lines.some((line) => line.contains(document.elementFromPoint(at.clientX, at.clientY)))) {
    inside = true;
    px = at.clientX;
    py = at.clientY;
    schedule();
  }

  return () => {
    ac.abort();
    cancelAnimationFrame(raf);
    chip.remove();
    style.remove();
    for (const ch of chars) {
      ch.style.removeProperty('--lens');
      ch.classList.remove('is-inspected');
    }
  };
};

export default inspector;
