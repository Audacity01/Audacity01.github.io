/**
 * src/lib/crossing.ts: pointer physics and choreography for the Edge Crossing demo (docs/DESIGN_SPEC.md §6.6.3).
 *
 * Pure and DOM-free (§4.4): erasable TypeScript, explicit `.ts` imports, no environment access, so `node --test`
 * loads it through Node's type stripping and the client module (src/scripts/modules/edge-crossing.ts) bundles it.
 * Every coordinate is in global desk millimetres from src/data/displays.ts deskLayout(): the ultrawide's top-left
 * corner is the origin, y grows downwards. "Local" y is measured from the top of a given screen.
 *
 * Rules:
 * 1. The pointer is always inside its active screen. Targets are clamped to that screen.
 * 2. A move whose segment passes the active screen's shared edge crosses when the intersection lies on the seam
 *    (the y range both screens share). It then lands on the other screen at the same global y, entering by the
 *    overshoot distance: the 16 mm gap between the displays is visual only and skipped. Off the seam the pointer
 *    is clamped at the edge and the move reports `blocked` on the `shared` edge.
 * 3. Any other edge clamps silently (`blocked` / `outer`, never announced).
 */
import type { DeskLayout, Rect } from '../data/displays.ts';

export type ScreenId = 'uw' | 'lt';
/** Global millimetres, always inside `screen`. */
export interface PointerState { screen: ScreenId; x: number; y: number }
export type CrossEvent =
  | { type: 'cross'; to: ScreenId; yLocal: number }                    // mm from the top of the destination screen
  | { type: 'blocked'; edge: 'shared' | 'outer'; yLocal: number };     // mm from the top of the active screen
export interface StepResult { state: PointerState; event?: CrossEvent }

/** Keyboard nudge, and with Shift (§6.6.4). */
export const NUDGE_MM = 8;
export const NUDGE_SHIFT_MM = 40;
/** The laptop's Wi-Fi wakes while the pointer is on the ultrawide within this distance of its shared edge. */
export const WAKE_RANGE_MM = 40;
/** How far into a screen a scripted crossing travels (§6.6.4: "40 mm into the laptop"). */
export const ARRIVAL_MM = 40;
/** The scripted approach point sits this far before the shared edge (§6.6.5: x 780 on the ultrawide). */
export const APPROACH_MM = 16;
/** The "Try above the laptop" probe height, capped at half the space above the seam. */
export const ABOVE_Y_MM = 80;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const finite = (n: number, fallback: number) => (Number.isFinite(n) ? n : fallback);

export const other = (screen: ScreenId): ScreenId => (screen === 'uw' ? 'lt' : 'uw');

export function rectOf(layout: DeskLayout, screen: ScreenId): Rect {
  return screen === 'uw' ? layout.ultrawide : layout.laptop;
}

/** x of the edge a screen shares with the other one: the ultrawide's right edge, or the laptop's left edge. */
export function sharedEdgeX(layout: DeskLayout, screen: ScreenId): number {
  const r = rectOf(layout, screen);
  return screen === 'uw' ? r.x + r.w : r.x;
}

/** Middle of the seam in global y: (y0 + y1) / 2 = 251.7 for the seed displays. */
export function seamMid(layout: DeskLayout): number {
  return (layout.seam.y0 + layout.seam.y1) / 2;
}

/** The seam's y range measured from the top of `screen`. */
export function seamLocal(layout: DeskLayout, screen: ScreenId): { y0: number; y1: number } {
  const top = rectOf(layout, screen).y;
  return { y0: layout.seam.y0 - top, y1: layout.seam.y1 - top };
}

export function centre(layout: DeskLayout, screen: ScreenId): PointerState {
  const r = rectOf(layout, screen);
  return { screen, x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/** Position relative to the top-left corner of the pointer's own screen (what the status readout shows). */
export function local(layout: DeskLayout, s: PointerState): { x: number; y: number } {
  const r = rectOf(layout, s.screen);
  return { x: s.x - r.x, y: s.y - r.y };
}

/** A valid state: a known screen, finite coordinates, inside that screen (non-finite values fall back to its centre). */
export function settle(layout: DeskLayout, s: PointerState): PointerState {
  const screen: ScreenId = s.screen === 'lt' ? 'lt' : 'uw';
  const r = rectOf(layout, screen);
  const c = centre(layout, screen);
  return { screen, x: clamp(finite(s.x, c.x), r.x, r.x + r.w), y: clamp(finite(s.y, c.y), r.y, r.y + r.h) };
}

/** Moves the pointer towards `target` (global mm) under the crossing rules. */
export function step(layout: DeskLayout, s: PointerState, target: { x: number; y: number }): StepResult {
  const cur = settle(layout, s);
  const r = rectOf(layout, cur.screen);
  const tx = finite(target.x, cur.x);
  const ty = finite(target.y, cur.y);
  const edge = sharedEdgeX(layout, cur.screen);
  const dir = cur.screen === 'uw' ? 1 : -1;

  if ((tx - edge) * dir > 0) {
    // The segment leaves through the shared edge: where does it meet it?
    const dx = tx - cur.x;
    const t = dx === 0 ? 0 : clamp((edge - cur.x) / dx, 0, 1);
    const yi = cur.y + t * (ty - cur.y);
    const { y0, y1, length } = layout.seam;
    if (length > 0 && yi >= y0 && yi <= y1) {
      const to = other(cur.screen);
      const o = rectOf(layout, to);
      const over = Math.abs(tx - edge);                       // the gap is skipped: overshoot counts from the edge
      const x = dir > 0 ? o.x + over : o.x + o.w - over;
      return {
        state: { screen: to, x: clamp(x, o.x, o.x + o.w), y: clamp(ty, o.y, o.y + o.h) },
        event: { type: 'cross', to, yLocal: yi - o.y },
      };
    }
    return {
      state: { screen: cur.screen, x: edge, y: clamp(ty, r.y, r.y + r.h) },
      event: { type: 'blocked', edge: 'shared', yLocal: clamp(yi, r.y, r.y + r.h) - r.y },
    };
  }

  const x = clamp(tx, r.x, r.x + r.w);
  const y = clamp(ty, r.y, r.y + r.h);
  const state: PointerState = { screen: cur.screen, x, y };
  return x !== tx || y !== ty ? { state, event: { type: 'blocked', edge: 'outer', yLocal: y - r.y } } : { state };
}

/** Keyboard move by (dx, dy) mm under the same rules. */
export function nudge(layout: DeskLayout, s: PointerState, dx: number, dy: number): StepResult {
  const cur = settle(layout, s);
  return step(layout, cur, { x: cur.x + finite(dx, 0), y: cur.y + finite(dy, 0) });
}

/**
 * Turns a mouse position over the drawing into a step() target, so the bridged pointer stays 1:1 under the cursor:
 * - over the gap between the displays, the target is pinned to the active screen's shared edge (no crossing);
 * - over the other screen, the gap is removed from the target, because step() skips it when crossing.
 */
export function mouseTarget(layout: DeskLayout, s: PointerState, cursor: { x: number; y: number }): { x: number; y: number } {
  const gapL = sharedEdgeX(layout, 'uw');
  const gapR = sharedEdgeX(layout, 'lt');
  const gap = gapR - gapL;
  const x = finite(cursor.x, s.x);
  const y = finite(cursor.y, s.y);
  if (x > gapL && x < gapR) return { x: sharedEdgeX(layout, s.screen), y };
  if (s.screen === 'uw' && x >= gapR) return { x: x - gap, y };
  if (s.screen === 'lt' && x <= gapL) return { x: x + gap, y };
  return { x, y };
}

/** True while the laptop's Wi-Fi is woken by the pointer: on the laptop, or near the ultrawide's shared edge. */
export function nearSeam(layout: DeskLayout, s: PointerState): boolean {
  return s.screen === 'lt' || s.x >= sharedEdgeX(layout, 'uw') - WAKE_RANGE_MM;
}

/**
 * The two camera frames of the drawing, as SVG viewBoxes in desk mm (§6.6.1): the whole desk, and the crop used
 * below 640 px of figure width, which keeps the laptop ≥ 150 px wide at a 375 px viewport.
 */
export const FRAMES = {
  full: { x: -48, y: -56, w: 1196, h: 466 },
  crop: { x: 520, y: -40, w: 620, h: 440 },
} as const;

/** Derived drawing geometry shared by CrossingFigure.astro (the art), EdgeCrossing.astro and the client module. */
export function scene(layout: DeskLayout) {
  const uw = layout.ultrawide;
  const lt = layout.laptop;
  const uwR = uw.x + uw.w;
  const uwB = uw.y + uw.h;
  const ltR = lt.x + lt.w;
  const ltB = lt.y + lt.h;
  const desk = Math.max(uwB, ltB) + 7;                 // the laptop deck sits on the desk line
  const lan = desk + 24;                               // the dashed LAN link runs under the desk
  const uwCx = uw.x + uw.w / 2;
  const ltCx = lt.x + lt.w / 2;
  return {
    uw, lt, uwR, uwB, ltR, ltB, desk, lan, uwCx, ltCx,
    /** Dimension lines sit this far outside the screens. */
    dim: 24,
    /** The LAN link, Windows to Mac: down from the monitor stand, along under the desk, up into the laptop. */
    lanPath: [{ x: uwCx, y: desk }, { x: uwCx, y: lan }, { x: ltCx, y: lan }, { x: ltCx, y: desk }].map((p): PointerState => ({ screen: 'uw', ...p })),
    /** Where the KEYS and CLIPBOARD chips ride the LAN link, under each screen. */
    chips: { uw: uw.x + uw.w * 0.75, lt: ltCx },
  };
}

/** Scripted positions shared by the buttons, the autoplay and the no-JS frame. */
export function marks(layout: DeskLayout) {
  const mid = seamMid(layout);
  const uwEdge = sharedEdgeX(layout, 'uw');
  const ltEdge = sharedEdgeX(layout, 'lt');
  return {
    start: centre(layout, 'uw'),
    approach: { screen: 'uw', x: uwEdge - APPROACH_MM, y: mid } as PointerState,
    toMac: { screen: 'lt', x: ltEdge + ARRIVAL_MM, y: mid } as PointerState,
    toWindows: { screen: 'uw', x: uwEdge - ARRIVAL_MM, y: mid } as PointerState,
    above: { screen: 'uw', x: uwEdge - APPROACH_MM, y: Math.min(ABOVE_Y_MM, layout.seam.y0 / 2) } as PointerState,
  };
}

/**
 * A point along a polyline of states, by arc length. A segment between two screens is the crossing itself:
 * it has no length (the gap is skipped), so the pointer jumps it at the moment it reaches the edge.
 * `p` is the eased progress, 0..1.
 */
export function along(points: readonly PointerState[], p: number): PointerState {
  const lengths = points.slice(1).map((b, i) => {
    const a = points[i]!;
    return a.screen === b.screen ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
  });
  const total = lengths.reduce((sum, n) => sum + n, 0);
  let d = clamp(finite(p, 1), 0, 1) * total;
  for (let i = 0; i < lengths.length; i++) {
    const len = lengths[i]!;
    const a = points[i]!;
    const b = points[i + 1]!;
    if (len === 0) continue;
    if (d <= len) {
      const t = d / len;
      return { screen: a.screen, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    d -= len;
  }
  return { ...points[points.length - 1]! };
}

/** CSS --ease-glide, cubic-bezier(0.65, 0, 0.35, 1) (the easeInOutCubic curve). */
export function easeGlide(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** CSS --ease-settle territory (expo out): used for the slow drift after the autoplay crossing. */
export function easeSettle(t: number): number {
  const x = clamp(t, 0, 1);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

/** Autoplay timeline in ms (§6.6.5): glide to the approach, cross, drift into the laptop, then the cue. */
export const AUTOPLAY = { glide: 1200, cross: 1500, drift: 2300, cue: 2300, cueFor: 4000 } as const;

/** The autoplay pointer at `ms` after it started. Once and for all ≤ AUTOPLAY.drift ms; never announces. */
export function autoplayAt(layout: DeskLayout, ms: number): PointerState {
  const m = marks(layout);
  const t = finite(ms, AUTOPLAY.drift);
  const uwEdge = sharedEdgeX(layout, 'uw');
  const ltEdge = sharedEdgeX(layout, 'lt');
  const mid = m.approach.y;
  const lead = 4;                                                      // mm past the edge at the end of the crossing
  if (t <= AUTOPLAY.glide) return along([m.start, m.approach], easeGlide(t / AUTOPLAY.glide));
  if (t <= AUTOPLAY.cross) {
    const p = (t - AUTOPLAY.glide) / (AUTOPLAY.cross - AUTOPLAY.glide);
    return along([m.approach, { screen: 'uw', x: uwEdge, y: mid }, { screen: 'lt', x: ltEdge, y: mid }, { screen: 'lt', x: ltEdge + lead, y: mid }], p);
  }
  const p = easeSettle((t - AUTOPLAY.cross) / (AUTOPLAY.drift - AUTOPLAY.cross));
  return along([{ screen: 'lt', x: ltEdge + lead, y: mid }, m.toMac], p);
}
