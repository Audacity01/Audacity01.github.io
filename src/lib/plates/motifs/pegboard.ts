/**
 * pegboard (dotnet-toolbox; docs/DESIGN_SPEC.md §6.5.5): a perforated board on the plate grid holding seeded
 * geometric tool silhouettes, each hung on a peg through its own hole. One tool is the plate's accent.
 * One-shot: the tools lift off their pegs in sequence (40 ms stagger) and rest lifted.
 */
import { circlePath, n, poly, rectPath, xy, type El, type Motif, type Point } from '../frame.ts';

type Kind = 'spanner' | 'driver' | 'rule' | 'hammer' | 'nut' | 'washer' | 'square' | 'key';

/** Footprint in board cells (24 units): width, and the height range. */
const SPECS: Record<Kind, { w: number; h: readonly [number, number] }> = {
  spanner: { w: 3, h: [8, 9] },
  driver: { w: 2, h: [7, 9] },
  rule: { w: 2, h: [8, 9] },
  hammer: { w: 4, h: [6, 8] },
  nut: { w: 3, h: [3, 3] },
  washer: { w: 3, h: [3, 3] },
  square: { w: 4, h: [5, 7] },
  key: { w: 2, h: [4, 5] },
};

interface Tool { d: string; peg: Point }

/** Each silhouette in a box (x, y, w, h); the peg sits in the hole at `peg`. Holes are cut with even-odd fill. */
function draw(kind: Kind, x: number, y: number, w: number, h: number, hole: number): Tool {
  const cx = x + w / 2;
  switch (kind) {
    case 'spanner': {
      const R = w / 2, a = w * 0.19, cy = y + R;
      const s = Math.sqrt(R * R - a * a);
      const d = `M${xy(cx - a, cy + s)}V${n(y + h - a)}a${n(a)} ${n(a)} 0 0 0 ${n(2 * a)} 0V${n(cy + s)}A${n(R)} ${n(R)} 0 1 0 ${xy(cx - a, cy + s)}z`
        + circlePath(cx, cy, R * 0.46);
      return { d, peg: [cx, cy] };
    }
    case 'driver': {
      const shaft = w * 0.09, grip = w * 0.4, hy = y + h * 0.5, c = grip * 0.4, peg = y + h - grip;
      const d = poly([[cx - shaft * 0.5, y], [cx + shaft * 0.5, y], [cx + shaft, y + h * 0.08], [cx + shaft, hy],
        [cx + grip, hy + c], [cx + grip, y + h - c], [cx + grip - c, y + h], [cx - grip + c, y + h], [cx - grip, y + h - c],
        [cx - grip, hy + c], [cx - shaft, hy], [cx - shaft, y + h * 0.08]])
        + `M${xy(cx - grip * 0.45, hy + grip * 1.4)}V${n(peg - hole * 2.2)}M${xy(cx + grip * 0.45, hy + grip * 1.4)}V${n(peg - hole * 2.2)}`
        + circlePath(cx, peg, hole);
      return { d, peg: [cx, peg] };
    }
    case 'rule': {
      const rw = w * 0.62, rx = cx - rw / 2;
      let d = rectPath(rx, y, rw, h) + circlePath(cx, y + rw * 0.5, hole);
      for (let t = y + rw * 1.25, i = 0; t < y + h - 4; t += h / 18, i++) d += `M${xy(rx, t)}h${n(i % 4 === 0 ? rw * 0.55 : rw * 0.28)}`;
      return { d, peg: [cx, y + rw * 0.5] };
    }
    case 'hammer': {
      const head = h * 0.2, a = w * 0.08;
      const d = poly([[x, y + head * 0.35], [x + w * 0.14, y], [x + w, y], [x + w, y + head], [cx + a, y + head],
        [cx + a, y + h], [cx - a, y + h], [cx - a, y + head], [x + w * 0.14, y + head], [x, y + head * 0.65]])
        + circlePath(cx + w * 0.22, y + head / 2, hole);
      return { d, peg: [cx + w * 0.22, y + head / 2] };
    }
    case 'nut': {
      const R = Math.min(w, h) / 2, cy = y + h / 2;
      const pts = Array.from({ length: 6 }, (_, i): Point => [cx + R * Math.cos((i * Math.PI) / 3), cy + R * Math.sin((i * Math.PI) / 3)]);
      return { d: poly(pts) + circlePath(cx, cy, R * 0.42), peg: [cx, cy] };
    }
    case 'washer': {
      const R = Math.min(w, h) / 2, cy = y + h / 2;
      return { d: circlePath(cx, cy, R) + circlePath(cx, cy, R * 0.45), peg: [cx, cy] };
    }
    case 'square': {
      const t = w * 0.2;
      const d = poly([[x, y], [x + t, y], [x + t, y + h - t], [x + w, y + h - t], [x + w, y + h], [x, y + h]])
        + circlePath(x + t / 2, y + t * 0.9, hole);
      return { d, peg: [x + t / 2, y + t * 0.9] };
    }
    case 'key': {
      const t = w * 0.22;
      const d = poly([[cx - t / 2, y], [cx + t / 2, y], [cx + t / 2, y + h - t], [x + w * 0.92, y + h - t], [x + w * 0.92, y + h],
        [cx - t / 2, y + h]]);
      return { d, peg: [cx, y + t] };
    }
  }
}

export const pegboard: Motif = ({ rng, safe, px, grid }) => {
  // Holes at the centres of the plate's grid cells inside the drawable area.
  const hx = grid.xs.map((x) => x + 12).filter((x) => x >= safe.x && x <= safe.x + safe.w);
  const hy = grid.ys.map((y) => y + 12).filter((y) => y >= safe.y && y <= safe.y + safe.h);
  const cell = hx[1]! - hx[0]!;
  const holes = hy.map((y) => `M${xy(hx[0]!, y)}H${n(hx[hx.length - 1]!)}`).join('');

  // Tools hang left to right, one per column band, each from a peg on the board's lattice.
  const order = rng.shuffle<Kind>(['spanner', 'driver', 'rule', 'hammer', 'nut', 'washer', 'square', 'key']);
  const hole = px(2.6);
  const tools: Tool[] = [];
  let col = 0;
  for (const kind of order) {
    const spec = SPECS[kind];
    if (col + spec.w > hx.length) continue;
    const rowsLeft = hy.length - 1;
    const h = Math.min(rng.int(spec.h[0], spec.h[1]), rowsLeft) * cell;
    const drop = spec.h[1] <= 3 ? rng.int(0, Math.max(0, rowsLeft - spec.h[1] - 1)) : rng.int(0, 1);
    const x = hx[col]! - cell / 2 + px(1);
    const y = hy[0]! - cell / 2 + drop * cell + px(1);
    tools.push(draw(kind, x, y, spec.w * cell - px(2), h - px(2), hole));
    col += spec.w + 1;
  }
  const accent = rng.int(0, tools.length - 1);
  const pegs = tools.map((t) => `M${xy(t.peg[0], t.peg[1])}h0`).join('');

  const els: El[] = [
    { tag: 'path', cls: 'p-holes', a: { d: holes, 'stroke-width': px(2.2), 'stroke-dasharray': `0 ${n(cell)}` } },
    ...tools.map((t, i): El => ({
      tag: 'path',
      cls: `${i === accent ? 'p-accf' : 'p-tool'} m-t m-lift`,
      a: { d: t.d },
      vars: { i },
    })),
    { tag: 'path', cls: 'p-peg', a: { d: pegs, 'stroke-width': px(3) } },
  ];
  return { els };
};
