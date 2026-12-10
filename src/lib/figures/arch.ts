/**
 * src/lib/figures/arch.ts: the architecture figures of /work/platform/ (Fig. W-1 to W-3; docs/DESIGN_SPEC.md
 * Appendix H, "Figure system"). Deterministic: no seeded randomness, so every build draws the same figure.
 *
 * Input: an ArchSpec from src/data/work-page.ts (boxes on a 4-column x 3-row cell grid, edges by node id). Output: the
 * drawing as plate elements (El[]), serialised through plates/frame.ts serialize(), plus what the HTML legend needs.
 * The frame layer (the 24-unit grid and the 1 px inset frame) is plates/frame.ts frameMarkup('case'); the FIG label,
 * the stack label, the legend and the crop marks are HTML (ArchFigure.astro).
 *
 * Geometry (viewBox 1600 x 900, units):
 *   cells    240 x 144, column gutter 144, row gutter 72. The four columns are centred on the drawn grid (the frame's
 *            grid lines sit at 8 + 24k across and 6 + 24k down), so every box edge lies on a grid line: columns at
 *            x = 104 + (c - 1) * 384. The occupied rows, with the padding of group frames and the offset copies of
 *            stacked boxes, are centred in the safe area (y 120 to 792) and snapped up to the grid.
 *   groups   a frame around their cells, 48 above (the label band), 24 at the sides and below. A group may not
 *            include column 1 or 4. Edges to or from a group leave it between two of its children (the middle of
 *            the gutter between them), never level with a child, so they read as the group's, not a child's.
 *   halves   a cell split into two 48-unit boxes, 48 apart.
 *   stacks   `stack: n` draws n - 1 copies behind the box, each 6 up and 6 right of the one in front.
 *   edges    orthogonal: straight, one bend (L) or two (Z, through the gutter between the boxes), tried in that
 *            order; the first route that keeps 12 units clear of every other box and every other edge, crosses only
 *            the frames of its own ends' groups and never the lane between two unconnected groups, is used. Two
 *            edges between the same two nodes run 24 either side of the centre line, nested on a bend, so they never
 *            cross. Edges from one node to two or more boxes in one column share a trunk (a fan-out). Every edge
 *            ends in an open chevron that is part of its own path (no <marker>, which would need an id).
 *   kinds    call: solid · message: dashed (10 on, about 8 off, laid out per segment so each segment starts and ends
 *            on a dash and every corner is drawn) · trace: dots. Strokes are 1 px (non-scaling), in --text-3; the
 *            accent is 2 px in --signal.
 *   labels   JetBrains Mono, upper case, no tracking (the cells are sized for it): box labels 22 units in --text-2,
 *            sub-labels and edge labels 20 in --text-3. Box text is centred; a label fits when its advance width
 *            (0.6 em a character) leaves 12 units each side: maxChars = floor((w - 24) / (0.6 * size)), so 16
 *            label and 18 sub-label characters in one cell. An edge label (at most 12 characters) is knocked out of
 *            its line with a --surface backing (8 clear of corners, chevrons and frame lines) where a segment has
 *            room, or set beside the line (above, below, right, left). Every place must keep 8 units from every box,
 *            frame line, other edge and other label; of those, the one farthest from other edges and labels wins,
 *            nearer its segment's middle and with a knockout preferred (placeLabel). Labels are placed again once
 *            every edge is routed, so each sees all the others.
 *   accent   exactly one element (`p-acc`): a box outline (drawn over the box) or a whole edge with its chevron.
 *   marks    ownership: a filled 8-unit square 12 in from a box's (or frame's) top left = designed, built or owned by
 *            me; a hollow one = contributed to; none = the platform's, or another system's.
 *   lane     two groups that share no edge are two separate pieces of work: a decorative divider in --plate-line
 *            runs down the gutter between them, and no edge may cross it.
 *
 * Build-time asserts (every one throws, so the build fails): node ids /^[a-z]+$/ and unique; known edge ends; at most
 * one edge per direction between two nodes; no digit in any label; the width rule above; edge labels at most 12
 * characters and placed clear; every box and frame on the grid and inside the safe area; no box overlaps another (a
 * group's children aside); no two edges cross or touch (a fan-out's own branches aside); plates/frame.ts
 * assertLimits (at most 150 elements, exactly one accent) plus no ids and no filters.
 */
import type { ArchEdge, ArchNode, ArchSpec } from '../../data/types.ts';
import { assertLimits, gridLines, n, rectPath, serialize, VIEWBOX, type El } from '../plates/frame.ts';

/* ---- Constants (viewBox units) ---- */

export const VIEW = VIEWBOX.case;
/** The drawable area: clear of the inset frame and the HTML labels (FIG. top left, stack bottom left). */
export const SAFE = { x0: 96, y0: 120, x1: 1512, y1: 792 } as const;
export const CELL = { w: 240, h: 144, gapX: 144, gapY: 72 } as const;
const PITCH_X = CELL.w + CELL.gapX;
const PITCH_Y = CELL.h + CELL.gapY;
export const GROUP_PAD = { top: 48, side: 24, bottom: 24 } as const;
const HALF_H = 48;
const STACK_STEP = 6;
const OWN = { inset: 12, size: 8 } as const;
export const PAIR_OFFSET = 24;
const HEAD = { depth: 14, half: 8 } as const;
const DASH = { on: 10, off: 8 } as const;
const DOT_STEP = 12;
export const TYPE = { label: 22, sub: 20, edge: 20, advance: 0.6, cap: 0.73 } as const;
const KNOCK = { padX: 8, h: 24 } as const;
/** Clearance between an edge and any box it does not end at, and between parallel edges. */
const CLEAR = 12;
/** Shortest leg of a route, and shortest last leg (it carries the chevron). */
const MIN_LEG = 24;
const MIN_LAST_LEG = 36;
/** Clearance around every edge label. */
export const LABEL_CLEAR = 8;
export const MAX_EDGE_LABEL = 12;
const GRID = 24;

/** The drawn grid's phase (frameMarkup centres its lines inside the inset frame). */
const GRID_LINES = gridLines('case');
export const GRID_X = GRID_LINES.xs[0]! % GRID;
export const GRID_Y = GRID_LINES.ys[0]! % GRID;
const COLS_W = 4 * CELL.w + 3 * CELL.gapX;
/** Left edge of column 1: the four columns centred, on a grid line. */
export const X0 = GRID_X + Math.round(((VIEW.w - COLS_W) / 2 - GRID_X) / GRID) * GRID;

/* ---- Types ---- */

export interface Rect { x: number; y: number; w: number; h: number }
type Side = 'top' | 'bottom' | 'left' | 'right';
type Pt = readonly [number, number];
type Kind = ArchEdge['kind'];

export interface PlacedNode {
  node: ArchNode;
  /** The box (or, for a group, its frame). */
  rect: Rect;
  /** The box with its stacked copies (equal to rect without a stack). */
  outer: Rect;
  role: 'box' | 'group' | 'band' | 'half';
  /** Group only: ids of the boxes inside the frame. */
  children: readonly string[];
  /** Group only: the label band's text box (an obstacle for edges and labels). */
  labelBox?: Rect;
}

export interface EdgeLabel {
  text: string;
  /** The occupied box (a knockout's backing, or the text's own box beside the line). */
  box: Rect;
  mode: 'knock' | 'beside';
  anchor: 'middle' | 'start' | 'end';
  tx: number;
  ty: number;
}

export interface Route {
  /** Index in spec.edges. */
  index: number;
  edge: ArchEdge;
  /** The polyline, from the `from` node's border to the `to` node's border (the chevron's tip). */
  points: readonly Pt[];
  /** Fan-out branches share their first segments with their siblings: the shared key, else undefined. */
  fan?: string;
  label?: EdgeLabel;
}

export interface ArchLayout {
  spec: ArchSpec;
  /** Top of the first occupied row. */
  top: number;
  nodes: ReadonlyMap<string, PlacedNode>;
  routes: readonly Route[];
  /** The lane divider between two unconnected groups, if any (x, y from, y to). */
  lane?: { x: number; y0: number; y1: number };
  /** Every drawn box and frame plus the edges' bounds: for the safe-area assert. */
  bounds: Rect;
}

export interface ArchFigure {
  layout: ArchLayout;
  els: readonly El[];
  markup: string;
  /** For the HTML legend: the edge kinds drawn and the marks used. */
  legend: { kinds: readonly Kind[]; mine: boolean; contributed: boolean; unmarked: boolean; accent: 'node' | 'edge' };
}

/* ---- Small geometry ---- */

const right = (r: Rect) => r.x + r.w;
const bottom = (r: Rect) => r.y + r.h;
const cx = (r: Rect) => r.x + r.w / 2;
const cy = (r: Rect) => r.y + r.h / 2;
const inflate = (r: Rect, d: number): Rect => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });
/** Open interiors overlap (touching edges don't count). */
const overlaps = (a: Rect, b: Rect) => a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);
const segRect = (a: Pt, b: Pt): Rect => ({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) });
/** An axis-aligned segment against a rect's open interior. A zero-width segment counts when it lies strictly inside. */
function segHits(a: Pt, b: Pt, r: Rect): boolean {
  const s = segRect(a, b);
  const xIn = s.w === 0 ? s.x > r.x && s.x < right(r) : s.x < right(r) && right(s) > r.x;
  const yIn = s.h === 0 ? s.y > r.y && s.y < bottom(r) : s.y < bottom(r) && bottom(s) > r.y;
  return xIn && yIn;
}
/** Two axis-aligned segments share a point, or come closer than `gap` while parallel. */
function segsMeet(a0: Pt, a1: Pt, b0: Pt, b1: Pt, gap: number): boolean {
  const A = segRect(a0, a1);
  const B = segRect(b0, b1);
  const aH = A.h === 0;
  const bH = B.h === 0;
  if (aH === bH) {
    // Parallel: too close across, and overlapping along.
    const across = aH ? Math.abs(A.y - B.y) : Math.abs(A.x - B.x);
    const along = aH ? Math.min(right(A), right(B)) - Math.max(A.x, B.x) : Math.min(bottom(A), bottom(B)) - Math.max(A.y, B.y);
    return across < gap && along >= 0;
  }
  const h = aH ? A : B;
  const v = aH ? B : A;
  return v.x >= h.x && v.x <= right(h) && h.y >= v.y && h.y <= bottom(v);
}
const sign = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);
const segments = (pts: readonly Pt[]): [Pt, Pt][] => pts.slice(1).map((p, i) => [pts[i]!, p]);
const onGrid = (v: number, phase: number) => (((v - phase) % GRID) + GRID) % GRID === 0;

/** Advance width of mono text, no tracking. */
export const textWidth = (text: string, size: number) => text.length * TYPE.advance * size;
/** The width rule: characters that fit a box `w` wide with 12 units clear each side. */
export const maxChars = (w: number, size: number) => Math.floor((w - 24) / (TYPE.advance * size));

const fail = (spec: ArchSpec, message: string): never => {
  throw new Error(`Figure ${spec.id}: ${message}`);
};

/* ---- Validation of the data ---- */

function validate(spec: ArchSpec): void {
  const ids = new Set<string>();
  for (const node of spec.nodes) {
    if (!/^[a-z]+$/.test(node.id)) fail(spec, `node id "${node.id}" must be one lower-case word (/^[a-z]+$/).`);
    if (ids.has(node.id)) fail(spec, `duplicate node id "${node.id}".`);
    ids.add(node.id);
    for (const text of [node.label, node.sub ?? '']) {
      if (/\d/.test(text)) fail(spec, `node "${node.id}" label "${text}" contains a digit (versions belong in the HTML stack label).`);
      if (text !== text.toUpperCase()) fail(spec, `node "${node.id}" label "${text}" must be upper case.`);
    }
    if (node.stack !== undefined && (!Number.isInteger(node.stack) || node.stack < 2 || node.stack > 8)) fail(spec, `node "${node.id}" stack must be an integer from 2 to 8.`);
    if (node.half && (node.group || node.band || node.rowSpan || node.colSpan)) fail(spec, `node "${node.id}": a half cell cannot span or group.`);
    if (node.group && (node.col === 1 || node.col + (node.colSpan ?? 1) - 1 === 4)) fail(spec, `group "${node.id}" includes column 1 or 4 (its side padding would leave the safe area).`);
    if (node.col + (node.colSpan ?? 1) - 1 > 4 || node.row + (node.rowSpan ?? 1) - 1 > 3) fail(spec, `node "${node.id}" leaves the 4 x 3 grid.`);
  }
  const seen = new Set<string>();
  spec.edges.forEach((edge, i) => {
    if (!ids.has(edge.from) || !ids.has(edge.to)) fail(spec, `edge ${i} (${edge.from} -> ${edge.to}) names an unknown node.`);
    if (edge.from === edge.to) fail(spec, `edge ${i} is a loop.`);
    const key = `${edge.from}>${edge.to}`;
    if (seen.has(key)) fail(spec, `edge ${i} repeats ${edge.from} -> ${edge.to}.`);
    seen.add(key);
    if (edge.label !== undefined) {
      if (edge.label.length > MAX_EDGE_LABEL) fail(spec, `edge ${i} label "${edge.label}" is longer than ${MAX_EDGE_LABEL} characters.`);
      if (/\d/.test(edge.label)) fail(spec, `edge ${i} label "${edge.label}" contains a digit.`);
      if (edge.label !== edge.label.toUpperCase()) fail(spec, `edge ${i} label "${edge.label}" must be upper case.`);
    }
    if (spec.nodes.find((nd) => nd.id === edge.from)?.band || spec.nodes.find((nd) => nd.id === edge.to)?.band) fail(spec, `edge ${i} touches a band (bands have no edges).`);
  });
  if ('node' in spec.accent) {
    if (!ids.has(spec.accent.node)) fail(spec, `the accent names an unknown node "${spec.accent.node}".`);
  } else if (!Number.isInteger(spec.accent.edge) || !spec.edges[spec.accent.edge]) {
    fail(spec, `the accent names edge ${spec.accent.edge}, which does not exist.`);
  }
}

/* ---- Layout: boxes ---- */

function place(spec: ArchSpec): { nodes: Map<string, PlacedNode>; top: number } {
  const colX = (c: number) => X0 + (c - 1) * PITCH_X;
  const spanW = (k: number) => k * CELL.w + (k - 1) * CELL.gapX;
  const spanH = (k: number) => k * CELL.h + (k - 1) * CELL.gapY;
  const minRow = Math.min(...spec.nodes.map((nd) => nd.row));
  const build = (top: number) => {
    const rowY = (r: number) => top + (r - minRow) * PITCH_Y;
    const nodes = new Map<string, PlacedNode>();
    for (const node of spec.nodes) {
      const cell: Rect = { x: colX(node.col), y: rowY(node.row), w: spanW(node.colSpan ?? 1), h: spanH(node.rowSpan ?? 1) };
      if (node.group) {
        const rect = { x: cell.x - GROUP_PAD.side, y: cell.y - GROUP_PAD.top, w: cell.w + 2 * GROUP_PAD.side, h: cell.h + GROUP_PAD.top + GROUP_PAD.bottom };
        nodes.set(node.id, { node, rect, outer: rect, role: 'group', children: [] });
        continue;
      }
      const rect = node.half ? { ...cell, y: node.half === 'top' ? cell.y : bottom(cell) - HALF_H, h: HALF_H } : cell;
      const s = node.stack ? STACK_STEP * (node.stack - 1) : 0;
      const outer = s ? { x: rect.x, y: rect.y - s, w: rect.w + s, h: rect.h + s } : rect;
      nodes.set(node.id, { node, rect, outer, role: node.band ? 'band' : node.half ? 'half' : 'box', children: [] });
    }
    // A group's children: the boxes whose cells lie inside its cells.
    for (const g of nodes.values()) {
      if (g.role !== 'group') continue;
      const { col, row } = g.node;
      const c1 = col + (g.node.colSpan ?? 1) - 1;
      const r1 = row + (g.node.rowSpan ?? 1) - 1;
      const kids = [...nodes.values()].filter((p) => p.role !== 'group'
        && p.node.col >= col && p.node.col + (p.node.colSpan ?? 1) - 1 <= c1
        && p.node.row >= row && p.node.row + (p.node.rowSpan ?? 1) - 1 <= r1);
      if (!kids.length) fail(spec, `group "${g.node.id}" frames no box.`);
      const text = g.node.label;
      const lx = g.rect.x + (g.node.own ? OWN.inset + OWN.size + 12 : OWN.inset);
      const avail = right(g.rect) - lx - OWN.inset;
      if (textWidth(text, TYPE.label) > avail) fail(spec, `group "${g.node.id}" label "${text}" (${text.length} characters) is wider than its frame allows (${Math.floor(avail / (TYPE.advance * TYPE.label))}).`);
      nodes.set(g.node.id, { ...g, children: kids.map((k) => k.node.id), labelBox: { x: lx - 4, y: g.rect.y, w: textWidth(text, TYPE.label) + 8, h: GROUP_PAD.top - 12 } });
    }
    return nodes;
  };
  // Measure at top 0, then centre the extent (frames, stacks) in the safe area and snap the rows up to the grid.
  const trial = build(0);
  const all = [...trial.values()].map((p) => p.outer);
  const minY = Math.min(...all.map((r) => r.y));
  const maxY = Math.max(...all.map(bottom));
  const safeH = SAFE.y1 - SAFE.y0;
  const want = SAFE.y0 + (safeH - (maxY - minY)) / 2 - minY;
  const top = GRID_Y + Math.floor((want - GRID_Y) / GRID) * GRID;
  return { nodes: build(top), top };
}

/* ---- Layout: ports ---- */

/** Positions along a side where an edge may attach: a box's centre; a group's gutters between its children. */
function ports(p: PlacedNode, side: Side, nodes: ReadonlyMap<string, PlacedNode>): number[] {
  const horizontal = side === 'top' || side === 'bottom';
  if (p.role !== 'group') return [horizontal ? cx(p.rect) : cy(p.rect)];
  const kids = p.children.map((id) => nodes.get(id)!.rect);
  // Children side by side along this side's axis: the middles of the gaps between them.
  const spans = kids.map((r) => (horizontal ? [r.x, right(r)] : [r.y, bottom(r)]) as [number, number]).sort((a, b) => a[0] - b[0]);
  const gaps: number[] = [];
  for (let i = 1; i < spans.length; i++) {
    const prevEnd = Math.max(...spans.slice(0, i).map((s) => s[1]));
    if (spans[i]![0] > prevEnd) gaps.push((prevEnd + spans[i]![0]) / 2);
  }
  return gaps;
}

/** The coordinate of a side line (the stack's copies count on top and right). */
function sideAt(p: PlacedNode, side: Side): number {
  const r = side === 'top' || side === 'right' ? p.outer : p.rect;
  return side === 'top' ? r.y : side === 'bottom' ? bottom(r) : side === 'left' ? r.x : right(r);
}

/** Positions on a side where a box may be entered: its centre, or a straight edge's position within reach. */
function arrivalRange(p: PlacedNode, side: Side): [number, number] {
  const r = side === 'top' || side === 'right' ? p.outer : p.rect;
  return side === 'top' || side === 'bottom' ? [r.x + 24, right(r) - 24] : [r.y + 24, bottom(r) - 24];
}

/* ---- Layout: routing ---- */

interface Ctx {
  spec: ArchSpec;
  nodes: ReadonlyMap<string, PlacedNode>;
  lane?: { x: number; y0: number; y1: number };
  routes: Route[];
}

const facing = (a: Rect, b: Rect): { v?: Side; h?: Side } => ({
  v: bottom(a) <= b.y ? 'bottom' : bottom(b) <= a.y ? 'top' : undefined,
  h: right(a) <= b.x ? 'right' : right(b) <= a.x ? 'left' : undefined,
});
const opposite: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

/** Is this polyline clear of every box, frame, lane and earlier edge it must avoid? */
function clear(ctx: Ctx, from: PlacedNode, to: PlacedNode, pts: readonly Pt[], fan?: string): boolean {
  const ends = new Set([from.node.id, to.node.id]);
  // Groups an edge may cross: those that are, or contain, one of its ends.
  const own = new Set<string>();
  for (const p of ctx.nodes.values()) {
    if (p.role === 'group' && (ends.has(p.node.id) || p.children.some((c) => ends.has(c)))) own.add(p.node.id);
  }
  for (const [a, b] of segments(pts)) {
    for (const p of ctx.nodes.values()) {
      if (p.role === 'group') {
        if (p.labelBox && segHits(a, b, inflate(p.labelBox, 4))) return false;
        if (own.has(p.node.id)) {
          // Crossing its own group's frame is fine, running along it is not.
          if (runsAlongFrame(a, b, p.rect)) return false;
          continue;
        }
        if (segHits(a, b, inflate(p.rect, CLEAR))) return false;
        continue;
      }
      if (ends.has(p.node.id)) {
        if (segHits(a, b, p.outer)) return false;
        continue;
      }
      if (segHits(a, b, inflate(p.outer, CLEAR))) return false;
    }
    if (ctx.lane) {
      const l = ctx.lane;
      if (segsMeet(a, b, [l.x, l.y0], [l.x, l.y1], CLEAR)) return false;
    }
    for (const r of ctx.routes) {
      if (fan && r.fan === fan) continue;
      for (const [c, d] of segments(r.points)) if (segsMeet(a, b, c, d, CLEAR)) return false;
    }
  }
  return true;
}

/** A segment lying on (or within CLEAR of) one of a frame's four lines, along it. */
function runsAlongFrame(a: Pt, b: Pt, f: Rect): boolean {
  const lines: [Pt, Pt][] = [[[f.x, f.y], [right(f), f.y]], [[f.x, bottom(f)], [right(f), bottom(f)]], [[f.x, f.y], [f.x, bottom(f)]], [[right(f), f.y], [right(f), bottom(f)]]];
  const s = segRect(a, b);
  return lines.some(([c, d]) => {
    const l = segRect(c, d);
    if ((s.h === 0) !== (l.h === 0)) return false;
    return segsMeet(a, b, c, d, CLEAR);
  });
}

/**
 * Candidate polylines from A to B, best first, each with a key naming its shape and ports (so the two edges of a
 * pair take the same shape). `pair`: 0 for a single edge; 1 and -1 for the two edges of a pair. A straight pair runs
 * 24 either side of the centre line (1 on the upper or left line). On a bend, 1 is the inner line, nearer the
 * target, which turns first, so the two never cross: for a route that leaves A vertically, the first leg moves
 * dx * 24 across and the second -dy * 24; for one that leaves horizontally, dy * 24 and -dx * 24 (dx, dy: the side B
 * lies on). A two-bend route keeps its first offset on its last leg.
 */
function candidates(ctx: Ctx, A: PlacedNode, B: PlacedNode, pair: -1 | 0 | 1): { key: string; pts: Pt[] }[] {
  const { nodes } = ctx;
  const out: { key: string; pts: Pt[] }[] = [];
  const f = facing(A.rect, B.rect);
  const dx = sign(cx(B.rect) - cx(A.rect)) || 1;
  const dy = sign(cy(B.rect) - cy(A.rect)) || 1;
  const straight = pair * -PAIR_OFFSET;
  const within = (v: number, [lo, hi]: [number, number]) => v >= lo && v <= hi;
  const portsOf = (p: PlacedNode, side: Side, toward: number) => [...ports(p, side, nodes)].sort((a, b) => Math.abs(a - toward) - Math.abs(b - toward));
  const fits = (p: PlacedNode, side: Side, base: number, at: number) => (p.role === 'group' ? ports(p, side, nodes).includes(base) : within(at, arrivalRange(p, side)));

  // Straight, vertical then horizontal.
  if (f.v) {
    const sa = f.v;
    const sb = opposite[sa];
    const lo = Math.max(A.rect.x, B.rect.x);
    const hi = Math.min(right(A.rect), right(B.rect));
    const pref = A.role !== 'group' && B.role !== 'group' ? [cx(A.rect) === cx(B.rect) ? cx(A.rect) : (lo + hi) / 2] : [];
    for (const x0 of new Set([...pref, ...portsOf(A, sa, cx(B.rect)), ...portsOf(B, sb, cx(A.rect))])) {
      const x = x0 + straight;
      if (fits(A, sa, x0, x) && fits(B, sb, x0, x)) out.push({ key: `sv${x0}`, pts: [[x, sideAt(A, sa)], [x, sideAt(B, sb)]] });
    }
  }
  if (f.h) {
    const sa = f.h;
    const sb = opposite[sa];
    const lo = Math.max(A.rect.y, B.rect.y);
    const hi = Math.min(bottom(A.rect), bottom(B.rect));
    const pref = A.role !== 'group' && B.role !== 'group' ? [cy(A.rect) === cy(B.rect) ? cy(A.rect) : (lo + hi) / 2] : [];
    for (const y0 of new Set([...pref, ...portsOf(A, sa, cy(B.rect)), ...portsOf(B, sb, cy(A.rect))])) {
      const y = y0 + straight;
      if (fits(A, sa, y0, y) && fits(B, sb, y0, y)) out.push({ key: `sh${y0}`, pts: [[sideAt(A, sa), y], [sideAt(B, sb), y]] });
    }
  }
  // One bend: out of A vertically and into B's side, where the leg passes beside B; then the other way round.
  if (f.v) {
    for (const px0 of portsOf(A, f.v, cx(B.rect))) {
      const into: Side | undefined = px0 < B.rect.x ? 'left' : px0 > right(B.rect) ? 'right' : undefined;
      if (!into) continue;
      const ddx = into === 'left' ? 1 : -1;
      const o = pair * ddx * PAIR_OFFSET;
      const b = -pair * dy * PAIR_OFFSET;
      for (const py0 of portsOf(B, into, cy(A.rect))) {
        out.push({ key: `lv${px0},${py0}`, pts: [[px0 + o, sideAt(A, f.v)], [px0 + o, py0 + b], [sideAt(B, into), py0 + b]] });
      }
    }
  }
  if (f.h) {
    for (const py0 of portsOf(A, f.h, cy(B.rect))) {
      const into: Side | undefined = py0 < B.rect.y ? 'top' : py0 > bottom(B.rect) ? 'bottom' : undefined;
      if (!into) continue;
      const ddy = into === 'top' ? 1 : -1;
      const o = pair * ddy * PAIR_OFFSET;
      const b = -pair * dx * PAIR_OFFSET;
      for (const px0 of portsOf(B, into, cx(A.rect))) {
        out.push({ key: `lh${py0},${px0}`, pts: [[sideAt(A, f.h), py0 + o], [px0 + b, py0 + o], [px0 + b, sideAt(B, into)]] });
      }
    }
  }
  // Two bends, through the middle of the gutter between them.
  if (f.v) {
    const o = pair * dx * PAIR_OFFSET;
    const b = -pair * dy * PAIR_OFFSET;
    const ya = sideAt(A, f.v);
    const yb = sideAt(B, opposite[f.v]);
    for (const xa of portsOf(A, f.v, cx(B.rect))) {
      for (const xb of portsOf(B, opposite[f.v], cx(A.rect))) {
        if (xa === xb) continue;
        const ym = (ya + yb) / 2 + b;
        out.push({ key: `zv${xa},${xb}`, pts: [[xa + o, ya], [xa + o, ym], [xb + o, ym], [xb + o, yb]] });
      }
    }
  }
  if (f.h) {
    const o = pair * dy * PAIR_OFFSET;
    const b = -pair * dx * PAIR_OFFSET;
    const xa = sideAt(A, f.h);
    const xb = sideAt(B, opposite[f.h]);
    for (const ya of portsOf(A, f.h, cy(B.rect))) {
      for (const yb of portsOf(B, opposite[f.h], cy(A.rect))) {
        if (ya === yb) continue;
        const xm = (xa + xb) / 2 + b;
        out.push({ key: `zh${ya},${yb}`, pts: [[xa, ya + o], [xm, ya + o], [xm, yb + o], [xb, yb + o]] });
      }
    }
  }
  // Keep polylines whose legs are long enough to read: 24 units, and the last one (the chevron's) 36.
  const length = ([a, b]: [Pt, Pt]) => Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
  return out.filter(({ pts }) => {
    const legs = segments(pts);
    return legs.every((leg) => length(leg) >= MIN_LEG) && length(legs.at(-1)!) >= MIN_LAST_LEG;
  });
}

const reverse = (pts: readonly Pt[]): Pt[] => [...pts].reverse();

function routeAll(ctx: Ctx): void {
  const { spec, nodes } = ctx;
  const done = new Set<number>();
  const accentEdge = 'edge' in spec.accent ? spec.accent.edge : -1;

  // Fan-outs: two or more unlabelled edges of one kind from one node to boxes in one column on one side of it.
  const byFrom = new Map<string, number[]>();
  spec.edges.forEach((e, i) => byFrom.set(`${e.from}|${e.kind}`, [...(byFrom.get(`${e.from}|${e.kind}`) ?? []), i]));
  for (const [key, list] of byFrom) {
    if (list.length < 2 || list.some((i) => spec.edges[i]!.label || i === accentEdge)) continue;
    const A = nodes.get(spec.edges[list[0]!]!.from)!;
    const targets = list.map((i) => nodes.get(spec.edges[i]!.to)!);
    const col = targets[0]!.node.col;
    if (targets.some((t) => t.node.col !== col || t.role === 'group')) continue;
    const sideH: Side | undefined = targets.every((t) => t.rect.x >= right(A.rect)) ? 'right' : targets.every((t) => right(t.rect) <= A.rect.x) ? 'left' : undefined;
    if (!sideH) continue;
    const ys = targets.map((t) => cy(t.rect));
    const mean = ys.reduce((s, v) => s + v, 0) / ys.length;
    const port = ports(A, sideH, nodes).sort((a, b) => Math.abs(a - mean) - Math.abs(b - mean))[0];
    if (port === undefined) continue;
    const xa = sideAt(A, sideH);
    const into: Side = sideH === 'right' ? 'left' : 'right';
    const xb = sideH === 'right' ? Math.min(...targets.map((t) => sideAt(t, into))) : Math.max(...targets.map((t) => sideAt(t, into)));
    const trunk = (xa + xb) / 2;
    const fan = `fan:${key}`;
    const made: Route[] = [];
    for (const i of list) {
      const T = nodes.get(spec.edges[i]!.to)!;
      const ty = cy(T.rect);
      const pts: Pt[] = ty === port ? [[xa, port], [sideAt(T, into), ty]] : [[xa, port], [trunk, port], [trunk, ty], [sideAt(T, into), ty]];
      if (!clear(ctx, A, T, pts, fan)) break;
      made.push({ index: i, edge: spec.edges[i]!, points: pts, fan });
    }
    if (made.length !== list.length) continue;
    ctx.routes.push(...made);
    list.forEach((i) => done.add(i));
  }

  spec.edges.forEach((edge, i) => {
    if (done.has(i)) return;
    const twin = spec.edges.findIndex((e, j) => j !== i && e.from === edge.to && e.to === edge.from);
    if (twin < 0) {
      const A = nodes.get(edge.from)!;
      const B = nodes.get(edge.to)!;
      for (const { pts } of candidates(ctx, A, B, 0)) {
        const route: Route = { index: i, edge, points: pts };
        if (!clear(ctx, A, B, pts)) continue;
        if (edge.label && !placeLabel(ctx, route)) continue;
        ctx.routes.push(route);
        done.add(i);
        return;
      }
      fail(spec, `edge ${i} (${edge.from} -> ${edge.to}) has no clear route; move a box.`);
    }
    // A pair, routed together from the lower index's `from`: that edge on the upper, left or inner line.
    const first = Math.min(i, twin);
    const second = Math.max(i, twin);
    const E1 = spec.edges[first]!;
    const E2 = spec.edges[second]!;
    const P = nodes.get(E1.from)!;
    const Q = nodes.get(E1.to)!;
    const outer = new Map(candidates(ctx, P, Q, -1).map((c) => [c.key, c.pts]));
    for (const { key, pts } of candidates(ctx, P, Q, 1)) {
      const back = outer.get(key);
      if (!back) continue;
      const r1: Route = { index: first, edge: E1, points: pts };
      const r2: Route = { index: second, edge: E2, points: reverse(back) };
      if (!clear(ctx, P, Q, r1.points)) continue;
      ctx.routes.push(r1);
      if (!clear(ctx, P, Q, r2.points) || (E1.label && !placeLabel(ctx, r1))) { ctx.routes.pop(); delete r1.label; continue; }
      ctx.routes.push(r2);
      if (E2.label && !placeLabel(ctx, r2)) { ctx.routes.pop(); ctx.routes.pop(); delete r1.label; continue; }
      done.add(first);
      done.add(second);
      return;
    }
    fail(spec, `edges ${first} and ${second} (${E1.from} <-> ${E1.to}) have no clear parallel route; move a box.`);
  });
  ctx.routes.sort((a, b) => a.index - b.index);
  // Labels were placed as their routes were chosen, before the later edges existed: place them again now that
  // every edge is drawn (twice, so each sees the others' final places), keeping a label where no better place fits.
  for (let pass = 0; pass < 2; pass++) {
    for (const r of ctx.routes) {
      if (!r.edge.label) continue;
      const before = r.label;
      delete r.label;
      if (!placeLabel(ctx, r)) r.label = before;
    }
  }
}

/* ---- Layout: edge labels ---- */

/** Obstacles a label must keep LABEL_CLEAR from: boxes, frame lines, group labels, the lane, other edges and labels. */
function labelFits(ctx: Ctx, route: Route, box: Rect, ownSeg?: [Pt, Pt]): boolean {
  const near = inflate(box, LABEL_CLEAR);
  for (const p of ctx.nodes.values()) {
    if (p.role === 'group') {
      if (p.labelBox && overlaps(near, p.labelBox)) return false;
      const f = p.rect;
      const lines: Rect[] = [{ x: f.x, y: f.y, w: f.w, h: 0 }, { x: f.x, y: bottom(f), w: f.w, h: 0 }, { x: f.x, y: f.y, w: 0, h: f.h }, { x: right(f), y: f.y, w: 0, h: f.h }];
      if (lines.some((l) => segHits([l.x, l.y], [right(l), bottom(l)], near))) return false;
      continue;
    }
    if (overlaps(near, p.outer)) return false;
  }
  if (box.x < SAFE.x0 - 48 || right(box) > SAFE.x1 + 48 || box.y < SAFE.y0 - 24 || bottom(box) > SAFE.y1 + 24) return false;
  if (ctx.lane && segHits([ctx.lane.x, ctx.lane.y0], [ctx.lane.x, ctx.lane.y1], near)) return false;
  for (const r of ctx.routes) {
    if (r.label && r !== route && overlaps(near, r.label.box)) return false;
    for (const [a, b] of segments(r.points)) {
      if (r === route && ownSeg && a === ownSeg[0] && b === ownSeg[1]) continue;
      if (segHits(a, b, r === route ? box : near)) return false;
    }
  }
  return true;
}

/** Distance between two rects (0 when they touch or overlap). */
function rectGap(a: Rect, b: Rect): number {
  const dx = Math.max(0, b.x - right(a), a.x - right(b));
  const dy = Math.max(0, b.y - bottom(a), a.y - bottom(b));
  return Math.hypot(dx, dy);
}

/** How far a label sits from everything it could be confused with: other edges, other labels and the lane. */
function clearance(ctx: Ctx, route: Route, box: Rect): number {
  let d = Infinity;
  for (const r of ctx.routes) {
    if (r === route) continue;
    if (r.label) d = Math.min(d, rectGap(box, r.label.box));
    for (const [a, b] of segments(r.points)) d = Math.min(d, rectGap(box, segRect(a, b)));
  }
  if (ctx.lane) d = Math.min(d, rectGap(box, { x: ctx.lane.x, y: ctx.lane.y0, w: 0, h: ctx.lane.y1 - ctx.lane.y0 }));
  return d;
}

/**
 * Places an edge's label. Candidates: knocked out of the line on every clear stretch of every segment (centred, then
 * slid along it in 12-unit steps), and beside the line (above or below a horizontal segment, right or left of a
 * vertical one), likewise. Every candidate must keep LABEL_CLEAR from every box, frame line, edge and label; the
 * best scores highest on clearance from other edges and labels (counted up to 48 units), less a little for each
 * step away from the stretch's middle, with a bonus for a knockout (the figure system's first choice).
 */
function placeLabel(ctx: Ctx, route: Route): boolean {
  const text = route.edge.label!;
  const tw = textWidth(text, TYPE.edge);
  const cap = TYPE.cap * TYPE.edge;
  const segs = segments(route.points);
  const last = segs.length - 1;
  // Clear stretches of each segment: 8 from its ends (corners) and 8 either side of any frame line it crosses; for a
  // knockout also the chevron's length at the tip (a label beside the line clears the chevron by its offset).
  const stretchesOf = (knock: boolean) => segs.flatMap(([a, b], i) => {
    const horizontal = a[1] === b[1];
    const lo0 = Math.min(horizontal ? a[0] : a[1], horizontal ? b[0] : b[1]);
    const hi0 = Math.max(horizontal ? a[0] : a[1], horizontal ? b[0] : b[1]);
    const forward = (horizontal ? b[0] - a[0] : b[1] - a[1]) > 0;
    let lo = lo0 + LABEL_CLEAR;
    let hi = hi0 - LABEL_CLEAR;
    if (knock && i === last) { if (forward) hi -= HEAD.depth; else lo += HEAD.depth; }
    const cuts: number[] = [];
    for (const p of ctx.nodes.values()) {
      if (p.role !== 'group') continue;
      const f = p.rect;
      if (horizontal) { for (const x of [f.x, right(f)]) if (x > lo0 && x < hi0 && a[1] > f.y && a[1] < bottom(f)) cuts.push(x); }
      else { for (const y of [f.y, bottom(f)]) if (y > lo0 && y < hi0 && a[0] > f.x && a[0] < right(f)) cuts.push(y); }
    }
    const marks = [lo - LABEL_CLEAR, ...cuts.sort((p, q) => p - q), hi + LABEL_CLEAR];
    const out: { a: Pt; b: Pt; horizontal: boolean; lo: number; hi: number }[] = [];
    for (let k = 1; k < marks.length; k++) {
      const s = marks[k - 1]! + LABEL_CLEAR;
      const e = marks[k]! - LABEL_CLEAR;
      if (e > s) out.push({ a, b, horizontal, lo: s, hi: e });
    }
    return out;
  }).sort((p, q) => (q.hi - q.lo) - (p.hi - p.lo));

  const STEP = 12;
  let best: { label: EdgeLabel; score: number } | undefined;
  const consider = (label: EdgeLabel, offset: number, own?: [Pt, Pt]) => {
    if (!labelFits(ctx, route, label.box, own)) return;
    const score = Math.min(clearance(ctx, route, label.box), 48) - Math.abs(offset) / 24 + (label.mode === 'knock' ? 24 : 0);
    if (!best || score > best.score + 1e-9) best = { label, score };
  };
  /** Offsets from the middle of [lo, hi] that keep a span of `size` inside it: 0, then ±12, ±24, … */
  const slides = (lo: number, hi: number, size: number) => {
    const room = (hi - lo - size) / 2;
    if (room < 0) return [];
    const out = [0];
    for (let o = STEP; o <= room; o += STEP) out.push(o, -o);
    return out;
  };

  for (const s of stretchesOf(true)) {
    const size = s.horizontal ? tw + 2 * KNOCK.padX : KNOCK.h;
    const mid = (s.lo + s.hi) / 2;
    for (const o of slides(s.lo, s.hi, size)) {
      const [px, py] = s.horizontal ? [mid + o, s.a[1]] : [s.a[0], mid + o];
      const box = { x: px - tw / 2 - KNOCK.padX, y: py - KNOCK.h / 2, w: tw + 2 * KNOCK.padX, h: KNOCK.h };
      consider({ text, box, mode: 'knock', anchor: 'middle', tx: px, ty: py + cap / 2 }, o, [s.a, s.b]);
    }
  }
  for (const s of stretchesOf(false)) {
    const size = s.horizontal ? tw : cap + 4;
    const mid = (s.lo + s.hi) / 2;
    for (const o of slides(s.lo - LABEL_CLEAR, s.hi + LABEL_CLEAR, size)) {
      const m = mid + o;
      const tries: EdgeLabel[] = s.horizontal
        ? [
            { text, mode: 'beside', anchor: 'middle', tx: m, ty: s.a[1] - 10, box: { x: m - tw / 2, y: s.a[1] - 10 - cap - 2, w: tw, h: cap + 4 } },
            { text, mode: 'beside', anchor: 'middle', tx: m, ty: s.a[1] + 10 + cap, box: { x: m - tw / 2, y: s.a[1] + 8, w: tw, h: cap + 4 } },
          ]
        : [
            { text, mode: 'beside', anchor: 'start', tx: s.a[0] + 12, ty: m + cap / 2, box: { x: s.a[0] + 10, y: m - cap / 2 - 2, w: tw + 4, h: cap + 4 } },
            { text, mode: 'beside', anchor: 'end', tx: s.a[0] - 12, ty: m + cap / 2, box: { x: s.a[0] - 14 - tw, y: m - cap / 2 - 2, w: tw + 4, h: cap + 4 } },
          ];
      for (const t of tries) consider(t, o);
    }
  }
  if (!best) return false;
  route.label = best.label;
  return true;
}

/* ---- Layout: the whole figure ---- */

export function layoutArch(spec: ArchSpec): ArchLayout {
  validate(spec);
  const { nodes, top } = place(spec);

  // Boxes: inside the safe area, on the grid, apart (a group's own children aside).
  const placed = [...nodes.values()];
  for (const p of placed) {
    const r = p.rect;
    if (![r.x, right(r)].every((v) => onGrid(v, GRID_X)) || ![r.y, bottom(r)].every((v) => onGrid(v, GRID_Y))) fail(spec, `node "${p.node.id}" is off the grid.`);
    // A stack's copies may reach past the right edge of the safe area by their offset (still 40 clear of the frame).
    const o = p.outer;
    const slackX = p.node.stack ? STACK_STEP * (p.node.stack - 1) : 0;
    if (r.x < SAFE.x0 || right(r) > SAFE.x1 || right(o) > SAFE.x1 + slackX || o.y < SAFE.y0 || bottom(o) > SAFE.y1) fail(spec, `node "${p.node.id}" leaves the safe area.`);
  }
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i]!;
      const b = placed[j]!;
      if (a.role === 'group' || b.role === 'group') {
        const g = a.role === 'group' ? a : b;
        const o = g === a ? b : a;
        if (o.role === 'group') { if (overlaps(a.rect, b.rect)) fail(spec, `groups "${a.node.id}" and "${b.node.id}" overlap.`); continue; }
        if (g.children.includes(o.node.id)) continue;
        if (overlaps(g.rect, o.outer)) fail(spec, `"${o.node.id}" overlaps the frame of group "${g.node.id}" without being inside it.`);
        continue;
      }
      if (overlaps(a.outer, b.outer)) fail(spec, `boxes "${a.node.id}" and "${b.node.id}" overlap.`);
    }
  }
  // Box text: the width rule (12 units clear each side), label and sub-label.
  for (const p of placed) {
    if (p.role === 'group') continue;
    for (const [text, size] of [[p.node.label, TYPE.label], [p.node.sub ?? '', TYPE.sub]] as const) {
      if (text.length > maxChars(p.rect.w, size)) fail(spec, `node "${p.node.id}" ${size === TYPE.label ? 'label' : 'sub-label'} "${text}" has ${text.length} characters; ${maxChars(p.rect.w, size)} fit its width.`);
    }
    if (p.role === 'half' && p.node.sub) fail(spec, `node "${p.node.id}": a half cell has room for a label only.`);
  }

  // A lane between two groups that share no edge.
  const groups = placed.filter((p) => p.role === 'group');
  const memberOf = (id: string) => groups.find((g) => g.node.id === id || g.children.includes(id))?.node.id;
  let lane: ArchLayout['lane'];
  for (let i = 0; i < groups.length && !lane; i++) {
    for (let j = i + 1; j < groups.length && !lane; j++) {
      const [g, h] = [groups[i]!, groups[j]!].sort((a, b) => a.rect.x - b.rect.x) as [PlacedNode, PlacedNode];
      const linked = spec.edges.some((e) => {
        const a = memberOf(e.from);
        const b = memberOf(e.to);
        return (a === g.node.id && b === h.node.id) || (a === h.node.id && b === g.node.id);
      });
      if (linked || right(g.rect) >= h.rect.x) continue;
      lane = {
        x: (right(g.rect) + h.rect.x) / 2,
        y0: Math.min(g.rect.y, h.rect.y) - GRID,
        y1: Math.max(bottom(g.rect), bottom(h.rect)) + GRID,
      };
    }
  }

  const ctx: Ctx = { spec, nodes, lane, routes: [] };
  routeAll(ctx);

  // Edges: on the half grid, clear of each other (a fan-out's own branches aside), labels clear.
  for (const r of ctx.routes) {
    for (const [x, y] of r.points) {
      if (!onGrid(2 * x, 2 * GRID_X) || !onGrid(2 * y, 2 * GRID_Y)) fail(spec, `edge ${r.index} bends off the grid at ${n(x)},${n(y)}.`);
    }
  }
  for (let i = 0; i < ctx.routes.length; i++) {
    for (let j = i + 1; j < ctx.routes.length; j++) {
      const a = ctx.routes[i]!;
      const b = ctx.routes[j]!;
      if (a.fan && a.fan === b.fan) continue;
      for (const [p, q] of segments(a.points)) for (const [s, t] of segments(b.points)) {
        if (segsMeet(p, q, s, t, CLEAR)) fail(spec, `edges ${a.index} and ${b.index} cross or run too close.`);
      }
      if (a.label && b.label && overlaps(inflate(a.label.box, LABEL_CLEAR), b.label.box)) fail(spec, `the labels of edges ${a.index} and ${b.index} overlap.`);
    }
    const r = ctx.routes[i]!;
    if (r.edge.label && !r.label) fail(spec, `edge ${r.index} label "${r.edge.label}" has no clear place.`);
  }

  const rects = [...placed.map((p) => p.outer), ...ctx.routes.map((r) => segRect(r.points[0]!, r.points.at(-1)!))];
  const bounds = { x: Math.min(...rects.map((r) => r.x)), y: Math.min(...rects.map((r) => r.y)), w: 0, h: 0 };
  bounds.w = Math.max(...rects.map(right)) - bounds.x;
  bounds.h = Math.max(...rects.map(bottom)) - bounds.y;
  return { spec, top, nodes, routes: ctx.routes, lane, bounds };
}

/* ---- Drawing ---- */

/** The path of one edge: its line(s) in its kind's pattern, then the chevron at its tip. */
function edgePath(route: Route, kind: Kind, skipShared = false): string {
  const pts = route.points;
  const parts: string[] = [];
  const segs = segments(pts);
  segs.forEach(([a, b], i) => {
    if (skipShared && i < segs.length - 1) return;
    const len = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
    const ux = sign(b[0] - a[0]);
    const uy = sign(b[1] - a[1]);
    if (kind === 'call') {
      parts.push(i === 0 || skipShared ? `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}` : `L${n(b[0])} ${n(b[1])}`);
    } else if (kind === 'message') {
      // Dashes laid out per segment: it starts and ends on a dash, so every corner and the chevron are drawn.
      let count = Math.max(1, Math.round((len + DASH.off) / (DASH.on + DASH.off)));
      while (count > 1 && (len - count * DASH.on) / (count - 1) < DASH.off * 0.6) count--;
      const gap = count > 1 ? (len - count * DASH.on) / (count - 1) : 0;
      const on = count === 1 ? len : DASH.on;
      for (let k = 0; k < count; k++) {
        const s = k * (on + gap);
        parts.push(`M${n(a[0] + ux * s)} ${n(a[1] + uy * s)}l${n(ux * on)} ${n(uy * on)}`);
      }
    } else {
      const count = Math.max(1, Math.round(len / DOT_STEP));
      for (let k = i === 0 ? 0 : 1; k <= count; k++) {
        const s = (k * len) / count;
        parts.push(`M${n(a[0] + ux * s)} ${n(a[1] + uy * s)}h0`);
      }
    }
  });
  const [a, b] = segs.at(-1)!;
  const ux = sign(b[0] - a[0]);
  const uy = sign(b[1] - a[1]);
  const [tx, ty] = b;
  const bx = tx - ux * HEAD.depth;
  const by = ty - uy * HEAD.depth;
  parts.push(`M${n(bx - uy * HEAD.half)} ${n(by + ux * HEAD.half)}L${n(tx)} ${n(ty)}L${n(bx + uy * HEAD.half)} ${n(by - ux * HEAD.half)}`);
  return parts.join('');
}

/** A fan-out drawn once: the shared stub and trunk, then each branch with its chevron. */
function fanPath(routes: readonly Route[], kind: Kind): string {
  const first = routes[0]!.points;
  const port = first[0]!;
  const trunkX = first.length > 2 ? first[1]![0] : port[0];
  const ys = routes.map((r) => r.points.at(-1)![1]);
  const parts = [`M${n(port[0])} ${n(port[1])}L${n(trunkX)} ${n(port[1])}`, `M${n(trunkX)} ${n(Math.min(port[1], ...ys))}L${n(trunkX)} ${n(Math.max(port[1], ...ys))}`];
  return parts.join('') + routes.map((r) => edgePath({ ...r, points: [[trunkX, r.points.at(-1)![1]], r.points.at(-1)!] }, kind)).join('');
}

/** The figure's elements and markup. Throws on any rule the figure system sets (see the file header). */
export function buildArch(spec: ArchSpec): ArchFigure {
  const layout = layoutArch(spec);
  const { nodes, routes, lane } = layout;
  const placed = [...nodes.values()];
  const accentNode = 'node' in spec.accent ? spec.accent.node : undefined;
  const accentEdge = 'edge' in spec.accent ? spec.accent.edge : undefined;
  const els: El[] = [];

  if (lane) els.push({ tag: 'path', cls: 'a-lane', a: { d: `M${n(lane.x)} ${n(lane.y0)}V${n(lane.y1)}` } });
  const frames = placed.filter((p) => p.role === 'group');
  if (frames.length) els.push({ tag: 'path', cls: 'a-frame', a: { d: frames.map((p) => rectPath(p.rect.x, p.rect.y, p.rect.w, p.rect.h)).join('') } });

  // Stacked copies, behind their boxes: one fill for the area they show, one path for their visible edges.
  const stacked = placed.filter((p) => p.node.stack);
  if (stacked.length) {
    const fills: string[] = [];
    const lips: string[] = [];
    for (const p of stacked) {
      const { x, y, w, h } = p.rect;
      const s = STACK_STEP * (p.node.stack! - 1);
      fills.push(`M${n(x + STACK_STEP)} ${n(y)}V${n(y - s)}H${n(x + w + s)}V${n(y + h - STACK_STEP)}H${n(x + w)}V${n(y)}z`);
      for (let k = 1; k < p.node.stack!; k++) {
        const ox = x + STACK_STEP * k;
        const oy = y - STACK_STEP * k;
        lips.push(`M${n(ox)} ${n(oy + STACK_STEP)}V${n(oy)}H${n(ox + w)}V${n(oy + h)}H${n(ox + w - STACK_STEP)}`);
      }
    }
    els.push({ tag: 'path', cls: 'a-stackf', a: { d: fills.join('') } });
    els.push({ tag: 'path', cls: 'a-stack', a: { d: lips.join('') } });
  }
  const boxes = placed.filter((p) => p.role !== 'group');
  els.push({ tag: 'path', cls: 'a-box', a: { d: boxes.map((p) => rectPath(p.rect.x, p.rect.y, p.rect.w, p.rect.h)).join('') } });
  if (accentNode) {
    const r = nodes.get(accentNode)!.rect;
    els.push({ tag: 'path', cls: 'p-acc', a: { d: rectPath(r.x, r.y, r.w, r.h) } });
  }

  // Edges: one path per kind (the accent edge on its own), fan-outs drawn once.
  const kinds: Kind[] = [];
  for (const kind of ['call', 'message', 'trace'] as const) {
    const mine = routes.filter((r) => r.edge.kind === kind && r.index !== accentEdge);
    if (!mine.length && !routes.some((r) => r.edge.kind === kind)) continue;
    kinds.push(kind);
    const fans = new Map<string, Route[]>();
    const singles: Route[] = [];
    for (const r of mine) (r.fan ? fans.set(r.fan, [...(fans.get(r.fan) ?? []), r]) : singles.push(r));
    const d = [...singles.map((r) => edgePath(r, kind)), ...[...fans.values()].map((list) => fanPath(list, kind))].join('');
    if (d) els.push({ tag: 'path', cls: `a-${kind === 'message' ? 'msg' : kind}`, a: { d } });
  }
  if (accentEdge !== undefined) {
    const r = routes.find((x) => x.index === accentEdge)!;
    if (r.fan) fail(spec, 'the accent edge is part of a fan-out; accent the target box instead.');
    els.push({ tag: 'path', cls: `p-acc a-acc-${r.edge.kind === 'message' ? 'msg' : r.edge.kind}`, a: { d: edgePath(r, r.edge.kind) } });
  }

  // Knock-outs under the edge labels.
  const knocks = routes.filter((r) => r.label?.mode === 'knock').map((r) => r.label!.box);
  if (knocks.length) els.push({ tag: 'path', cls: 'a-knock', a: { d: knocks.map((b) => rectPath(b.x, b.y, b.w, b.h)).join('') } });

  // Ownership marks.
  const mine = placed.filter((p) => p.node.own === 'mine');
  const contributed = placed.filter((p) => p.node.own === 'contributed');
  if (mine.length) els.push({ tag: 'path', cls: 'a-own', a: { d: mine.map((p) => rectPath(p.rect.x + OWN.inset, p.rect.y + OWN.inset, OWN.size, OWN.size)).join('') } });
  if (contributed.length) els.push({ tag: 'path', cls: 'a-own2', a: { d: contributed.map((p) => rectPath(p.rect.x + OWN.inset + 0.5, p.rect.y + OWN.inset + 0.5, OWN.size - 1, OWN.size - 1)).join('') } });

  // Text: group labels, box labels and sub-labels, edge labels.
  const capL = TYPE.cap * TYPE.label;
  const capS = TYPE.cap * TYPE.sub;
  for (const p of frames) {
    const x = p.rect.x + (p.node.own ? OWN.inset + OWN.size + 12 : OWN.inset);
    els.push({ tag: 'text', cls: 'a-g', a: { x, y: p.rect.y + OWN.inset + OWN.size / 2 + capL / 2 }, text: p.node.label });
  }
  for (const p of boxes) {
    const midY = cy(p.rect);
    const x = cx(p.rect);
    if (p.node.sub) {
      // Label and sub-label as one block, centred: 12 units between the label's baseline and the sub-label's caps.
      const block = capL + 12 + capS;
      const base = midY - block / 2 + capL;
      els.push({ tag: 'text', cls: 'a-l', a: { x, y: base }, text: p.node.label });
      els.push({ tag: 'text', cls: 'a-s', a: { x, y: base + 12 + capS }, text: p.node.sub });
    } else {
      els.push({ tag: 'text', cls: 'a-l', a: { x, y: midY + capL / 2 }, text: p.node.label });
    }
  }
  for (const r of routes) {
    if (!r.label) continue;
    const cls = r.label.anchor === 'middle' ? 'a-e' : r.label.anchor === 'start' ? 'a-e a-start' : 'a-e a-end';
    els.push({ tag: 'text', cls, a: { x: r.label.tx, y: r.label.ty }, text: r.label.text });
  }

  assertLimits(`arch ${spec.id}`, els);
  const markup = serialize(els);
  if (/\sid="|<filter|\sfilter=/.test(markup)) fail(spec, 'the drawing has an id or a filter.');
  return {
    layout,
    els,
    markup,
    legend: {
      kinds,
      mine: mine.length > 0,
      contributed: contributed.length > 0,
      unmarked: placed.some((p) => !p.node.own && p.role !== 'group') || frames.some((p) => !p.node.own),
      accent: accentNode ? 'node' : 'edge',
    },
  };
}
