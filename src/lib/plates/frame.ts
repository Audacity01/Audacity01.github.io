/**
 * src/lib/plates/frame.ts: geometry and markup shared by every generative plate (docs/DESIGN_SPEC.md §6.5.5).
 *
 * A plate is two inline SVGs inside an HTML frame (Plate.astro):
 *   1. the static frame layer: a 24-unit grid in --plate-grid and a 1 px inset frame at 12 units in --plate-line;
 *   2. the motif layer, drawn by one function in ./motifs/, which is the element the develop reveal settles and
 *      the spread parallax moves.
 * The mono labels (FIG. index, stack), crop marks and vignette are HTML, so they keep their CSS size while the
 * drawing scales with its column.
 *
 * Motifs return plain element descriptors; `serialize()` turns them into compact SVG markup (one decimal, positions
 * on a half-unit grid, relative path data: COORD_STEP and compactPath() below; no ids, no filters). Colours are
 * never written here: every element carries a `p-*` class that Plate.astro maps to edition tokens, and `m-*` classes opt an element into the card one-shot (`m-a`: keyframes read from --anim;
 * `m-t`: a transition to the transform in --to). Limits enforced at build time: at most 150 elements per plate and
 * exactly one accent element (`p-acc` stroke or `p-accf` fill).
 */
import type { Project } from '../../data/types.ts';
import type { Rng } from './prng.ts';

export type PlateSize = 'spread' | 'brief' | 'case';
export interface Size2 { w: number; h: number }
export interface Box { x: number; y: number; w: number; h: number }
export type Point = readonly [number, number];

/** viewBox per size (§6.5.5): spread 4:3, brief 3:2, case 16:9. */
export const VIEWBOX = {
  spread: { w: 800, h: 600 },
  brief: { w: 600, h: 400 },
  case: { w: 1600, h: 900 },
} as const satisfies Record<PlateSize, Size2>;

export const GRID = 24;
export const INSET = 12;
export const MAX_ELEMENTS = 150;
/** Elements every plate spends before its motif: the frame SVG, its grid path and inset rect, the motif SVG. */
export const FRAME_ELEMENTS = 4;

/**
 * Typical rendered scale (CSS px per viewBox unit) of each size across its layouts, used to size strokes that
 * must not use non-scaling strokes (dashes, round-cap dots, travelling markers).
 */
const SCALE: Record<PlateSize, number> = { spread: 0.75, brief: 0.45, case: 0.7 };

/**
 * Margins of the motif drawing, in viewBox units. Each clears the inset frame and the HTML labels (top-left FIG.,
 * bottom-left stack) at the smallest rendering of that size: spread and case at a 320 px phone, brief as the
 * desktop ledger thumbnail (about 216 px wide at 1024).
 */
const PAD: Record<PlateSize, { x: number; y: number }> = {
  spread: { x: 64, y: 84 },
  brief: { x: 48, y: 80 },
  case: { x: 128, y: 136 },
};

/** An SVG element to serialise. */
export interface El {
  tag: 'path' | 'rect' | 'circle' | 'line' | 'text' | 'tspan' | 'g' | 'svg';
  /** Space-separated plate classes (`p-*` tone, `m-*` motion). */
  cls?: string;
  /** Attributes; numbers are written with one decimal. Undefined values are skipped. */
  a?: Readonly<Record<string, string | number | undefined>>;
  /** Inline custom properties, e.g. { i: 3 } becomes style="--i:3". */
  vars?: Readonly<Record<string, string | number>>;
  /** Text content (escaped). */
  text?: string;
  kids?: readonly El[];
}

/** A legend entry: a mark style next to the stack label it stands for. */
export interface LegendItem { label: string; mark: 'fill' | 'ring' }

export interface MotifContext {
  rng: Rng;
  size: PlateSize;
  view: Size2;
  /** The drawable area: clear of the frame and the labels. */
  safe: Box;
  project: Project;
  /** User units that render about `cssPx` CSS pixels wide at this size's typical scale. */
  px(cssPx: number): number;
  /** The frame grid lines, for motifs that snap to the plate grid. */
  grid: { xs: readonly number[]; ys: readonly number[] };
}

export interface MotifResult {
  els: readonly El[];
  /**
   * Marks explained next to the stack label. Only for marks that encode real data from src/data (a style chosen by
   * the seed must never be labelled: §2.5 bans invented numbers, §6.5.5). No current motif returns one.
   */
  legend?: readonly LegendItem[];
}

export type Motif = (ctx: MotifContext) => MotifResult;

/* ---- Numbers and paths ---- */

/** One decimal, no trailing zeros, never '-0'. */
export function n(value: number): string {
  if (!Number.isFinite(value)) throw new Error(`plates/frame: non-finite coordinate ${value}.`);
  const r = Math.round(value * 10) / 10;
  return Object.is(r, -0) || r === 0 ? '0' : String(r);
}

/** 'x y' */
export const xy = (x: number, y: number): string => `${n(x)} ${n(y)}`;

/** A closed or open polyline path. */
export function poly(points: readonly Point[], close = true): string {
  return `M${points.map(([x, y]) => xy(x, y)).join('L')}${close ? 'z' : ''}`;
}

/** A rectangle as a path (to merge many into one element). */
export function rectPath(x: number, y: number, w: number, h: number): string {
  return `M${xy(x, y)}h${n(w)}v${n(h)}h${n(-w)}z`;
}

/** A circle as a path: two arcs. */
export function circlePath(cx: number, cy: number, r: number): string {
  return `M${xy(cx - r, cy)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0z`;
}

/** A rounded rectangle as a path. */
export function roundRectPath(x: number, y: number, w: number, h: number, radius: number): string {
  const r = Math.min(radius, w / 2, h / 2);
  const arc = (dx: number, dy: number) => `a${n(r)} ${n(r)} 0 0 1 ${n(dx)} ${n(dy)}`;
  return `M${xy(x + r, y)}h${n(w - 2 * r)}${arc(r, r)}v${n(h - 2 * r)}${arc(-r, r)}h${n(-(w - 2 * r))}${arc(-r, -r)}v${n(-(h - 2 * r))}${arc(r, -r)}z`;
}

/**
 * The grid the plates' coordinates are written on, in viewBox units: the nearest half unit (§8: the plates are a
 * large part of the home page's first bytes). Its largest error, a quarter unit, stays under half a device pixel
 * wherever a plate renders at 1440 x 2 (spread .47 px, brief thumbnail .17 px, case .41 px) and on phones at x 3
 * (at most .43 px); the widest case, a spread at 1920 x 2, is .64 px. serialize() snaps the ends of moves and lines
 * and the position and size attributes below; curves and arcs keep the values they were written with (an arc whose
 * chord and radius were rounded apart would no longer close into a circle), so a circle moves whole and keeps its
 * size, and stroke widths, dashes and path lengths are untouched.
 */
export const COORD_STEP = 0.5;
const SNAPPED = new Set(['x', 'y', 'width', 'height', 'cx', 'cy', 'r']);
const snap = (v: number): string => n(Math.round(v / COORD_STEP) * COORD_STEP);

/** Parameters of each path command. */
const PARAMS: Readonly<Record<string, number>> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 };
const PATH_TOKEN = /[MLHVCSQTAZ]|-?(?:\d+\.?\d*|\.\d+)/gi;

/**
 * Path data re-encoded for the wire (serialize() applies it to every `d`). The ends of moves and lines (M L H V) are
 * snapped to COORD_STEP, and after the first move they are written relative (m l h v; a level or plumb line as h or
 * v), so a run of parallel rules, the frame grid or a staircase repeats the same few bytes and gzips to almost
 * nothing; curves and arcs keep their values and the form they were written in. The numbers are exact decimals (one
 * decimal, from n()), so the steps are computed in integer units of the finest decimal in the path: every point
 * lands exactly on its snapped position, with no drift along the path. Numbers drop the leading zero and the
 * separator before a minus sign. Anything it doesn't parse (exponents, stray characters) is returned as written.
 */
export function compactPath(d: string): string {
  const tokens = d.match(PATH_TOKEN) ?? [];
  if (d.replace(PATH_TOKEN, '').replace(/[\s,]/g, '') !== '') return d;
  const unit = 10 ** Math.min(4, Math.max(0, ...tokens.map((t) => t.split('.')[1]?.length ?? 0)));
  const q = (t: string): number => Math.round(Number(t) * unit);
  const grid = COORD_STEP * unit;
  const on = (v: number): number => Math.round(v / grid) * grid;
  const list = (values: readonly number[]): string => values.map((v, i) => {
    const s = String(v / unit).replace(/^(-?)0\./, '$1.');
    return i && !s.startsWith('-') ? ` ${s}` : s;
  }).join('');
  let out = '';
  let cmd = '';
  // The current point as written (tx, ty) and as drawn (x, y: snapped ends, and what curves add to them), and the
  // same for the subpath's start. Relative segments are measured from the written point, so errors never add up.
  let tx = 0, ty = 0, tsx = 0, tsy = 0;
  let x = 0, y = 0, sx = 0, sy = 0;
  for (let i = 0; i < tokens.length;) {
    const t = tokens[i]!;
    if (/^[a-z]$/i.test(t)) {
      i++;
      cmd = t;
      if (t === 'z' || t === 'Z') {
        out += 'z';
        x = sx;
        y = sy;
        tx = tsx;
        ty = tsy;
      }
      continue;
    }
    const C = cmd.toUpperCase();
    const k = PARAMS[C];
    if (!k || i + k > tokens.length) return d;
    const rel = cmd !== C;
    const v = tokens.slice(i, i + k).map(q);
    i += k;
    // The segment's end as written, then as drawn.
    const ex = C === 'V' ? tx : (rel ? tx : 0) + v[k - (C === 'H' ? 1 : 2)]!;
    const ey = C === 'H' ? ty : (rel ? ty : 0) + v[k - 1]!;
    let ax: number, ay: number;
    if (C === 'M' || C === 'L' || C === 'H' || C === 'V') {
      ax = C === 'V' ? x : on(ex);
      ay = C === 'H' ? y : on(ey);
      if (!out) out += `M${list([ax, ay])}`;
      else if (ay === y && C !== 'M') out += `h${list([ax - x])}`;
      else if (ax === x && C !== 'M') out += `v${list([ay - y])}`;
      else out += `${C === 'M' ? 'm' : 'l'}${list([ax - x, ay - y])}`;
    } else {
      // A curve or an arc, as written: relative ones move with the drawn start point.
      ax = rel ? x + ex - tx : ex;
      ay = rel ? y + ey - ty : ey;
      out += cmd + list(v);
    }
    x = ax;
    y = ay;
    tx = ex;
    ty = ey;
    if (C === 'M') {
      sx = ax;
      sy = ay;
      tsx = ex;
      tsy = ey;
      cmd = rel ? 'l' : 'L';                // extra pairs after a move are lines
    }
  }
  return out;
}

/** A dot at each point, drawn as zero-length round-capped segments of one path (one element for many dots). */
export function dotsPath(points: readonly Point[]): string {
  return points.map(([x, y]) => `M${xy(x, y)}h0`).join('');
}

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/* ---- Frame ---- */

/** Grid lines inside the inset frame, centred so both margins match and none hugs the frame. */
export function gridLines(size: PlateSize): { xs: number[]; ys: number[] } {
  const { w, h } = VIEWBOX[size];
  const axis = (length: number) => {
    const inner = length - 2 * INSET;
    const rest = inner % GRID;
    const start = INSET + (rest === 0 ? GRID : (rest + GRID) / 2);
    const lines: number[] = [];
    for (let v = start; v <= length - INSET - GRID / 2; v += GRID) lines.push(v);
    return lines;
  };
  return { xs: axis(w), ys: axis(h) };
}

/** Markup of the static frame layer: the grid (one path) and the inset frame. */
export function frameMarkup(size: PlateSize): string {
  const { w, h } = VIEWBOX[size];
  const { xs, ys } = gridLines(size);
  const d = [
    ...xs.map((x) => `M${xy(x, INSET)}V${n(h - INSET)}`),
    ...ys.map((y) => `M${xy(INSET, y)}H${n(w - INSET)}`),
  ].join('');
  return serialize([
    { tag: 'path', cls: 'p-grid', a: { d } },
    { tag: 'rect', cls: 'p-frame', a: { x: INSET, y: INSET, width: w - 2 * INSET, height: h - 2 * INSET } },
  ]);
}

/** The motif context for one plate. */
export function motifContext(project: Project, size: PlateSize, rng: Rng): MotifContext {
  const view = VIEWBOX[size];
  const pad = PAD[size];
  return {
    rng,
    size,
    view,
    safe: { x: pad.x, y: pad.y, w: view.w - 2 * pad.x, h: view.h - 2 * pad.y },
    project,
    px: (cssPx) => cssPx / SCALE[size],
    grid: gridLines(size),
  };
}

/* ---- Markup ---- */

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ESCAPES[c]!);
const value = (v: string | number): string => (typeof v === 'number' ? n(v) : esc(v));

/** Compact SVG markup for a list of elements. */
export function serialize(els: readonly El[]): string {
  return els.map(element).join('');
}

function element(e: El): string {
  const attrs: string[] = [];
  if (e.cls) attrs.push(`class="${esc(e.cls)}"`);
  for (const [key, v] of Object.entries(e.a ?? {})) {
    if (v === undefined) continue;
    const out = key === 'd' && typeof v === 'string' ? esc(compactPath(v)) : SNAPPED.has(key) && typeof v === 'number' ? snap(v) : value(v);
    attrs.push(`${key}="${out}"`);
  }
  if (e.vars) attrs.push(`style="${Object.entries(e.vars).map(([k, v]) => `--${k}:${value(v)}`).join(';')}"`);
  const open = `<${e.tag}${attrs.length ? ` ${attrs.join(' ')}` : ''}`;
  const inner = (e.text === undefined ? '' : esc(e.text)) + (e.kids ? serialize(e.kids) : '');
  return inner ? `${open}>${inner}</${e.tag}>` : `${open}/>`;
}

/** Number of elements, nested ones included. */
export function countElements(els: readonly El[]): number {
  return els.reduce((total, e) => total + 1 + (e.kids ? countElements(e.kids) : 0), 0);
}

const hasClass = (e: El, cls: string) => (e.cls ?? '').split(/\s+/).includes(cls);
function countWhere(els: readonly El[], test: (e: El) => boolean): number {
  return els.reduce((total, e) => total + (test(e) ? 1 : 0) + (e.kids ? countWhere(e.kids, test) : 0), 0);
}

/** Build-time limits (§6.5.5): at most 150 elements per plate and exactly one accent element. */
export function assertLimits(label: string, els: readonly El[]): void {
  const total = countElements(els) + FRAME_ELEMENTS;
  if (total > MAX_ELEMENTS) throw new Error(`Plate ${label}: ${total} elements (at most ${MAX_ELEMENTS}).`);
  const accents = countWhere(els, (e) => hasClass(e, 'p-acc') || hasClass(e, 'p-accf'));
  if (accents !== 1) throw new Error(`Plate ${label}: ${accents} accent elements (exactly one allowed).`);
}
