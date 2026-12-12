/**
 * ledger (the ASP.NET Core MVC Blog on /code/; docs/DESIGN_SPEC.md §6.5.5): a ruled ledger page with blank entry and
 * value bars (no figures) beside a seeded category treemap. The smallest category is the plate's accent.
 * One-shot: the treemap rebalances to a second seeded split (transform only, 800 ms) and rests there.
 */
import { n, xy, type El, type Motif } from '../frame.ts';

interface Cell { x: number; y: number; w: number; h: number }

/** Scale factors need more precision than coordinates, or the gaps drift. */
const f3 = (v: number) => String(Math.round(v * 1000) / 1000);

export const ledger: Motif = ({ rng, safe, px, grid }) => {
  // ---- Ledger page: rules on the plate grid, a double margin rule, blank bars on most lines.
  const lx0 = safe.x, lx1 = safe.x + safe.w * 0.44;
  const ys = grid.ys.filter((y) => y >= safe.y && y <= safe.y + safe.h);
  const top = ys[0]!, bottom = ys[ys.length - 1]!;
  const margin = lx0 + (lx1 - lx0) * 0.17;
  const bar = px(3.5);
  let rules = ys.map((y) => `M${xy(lx0, y)}H${n(lx1)}`).join('');
  rules += `M${xy(margin, top)}V${n(bottom)}M${xy(margin + px(3), top)}V${n(bottom)}`;
  rules += `M${xy(lx1 - (lx1 - lx0) * 0.3, bottom + px(3))}H${n(lx1)}`;          // the double rule under the total
  let bars = '';
  for (let i = 0; i < ys.length - 1; i++) {
    const base = ys[i + 1]! - px(5);
    const isTotal = i === ys.length - 2;
    if (!isTotal && rng.chance(0.18)) continue;
    if (!isTotal) {
      const entry = (lx1 - margin) * rng.range(0.22, 0.5);
      bars += `M${xy(margin + px(8), base - bar)}h${n(entry)}v${n(bar)}h${n(-entry)}z`;
    }
    const amount = (lx1 - lx0) * (isTotal ? 0.26 : rng.range(0.07, 0.2));
    bars += `M${xy(lx1 - px(4) - amount, base - bar)}h${n(amount)}v${n(bar)}h${n(-amount)}z`;
  }

  // ---- Treemap: categories sorted by weight, dealt into balanced columns; the same columns hold split B.
  const tx0 = safe.x + safe.w * 0.52, tx1 = safe.x + safe.w;
  const count = rng.int(6, 8);
  const weights = rng.split(count, 1, 0.35, 2.4).sort((a, b) => b - a);
  const columns: number[][] = Array.from({ length: count >= 7 ? 3 : 2 }, () => []);
  const sums = columns.map(() => 0);
  weights.forEach((w, i) => {
    const c = sums.indexOf(Math.min(...sums));
    columns[c]!.push(i);
    sums[c]! += w;
  });
  const rebalanced = weights.map((w) => w * rng.range(0.5, 1.75));
  const layout = (ws: readonly number[]): Cell[] => {
    const cells: Cell[] = [];
    const total = ws.reduce((a, b) => a + b, 0);
    let x = tx0;
    for (const col of columns) {
      const colSum = col.reduce((a, i) => a + ws[i]!, 0);
      const w = ((tx1 - tx0) * colSum) / total;
      let y = safe.y;
      for (const i of col) {
        const h = (safe.h * ws[i]!) / colSum;
        cells[i] = { x, y, w, h };
        y += h;
      }
      x += w;
    }
    return cells;
  };
  const a = layout(weights), b = layout(rebalanced);
  const gap = px(4);
  // The smallest category carries the accent: one quiet signal block, not the loudest shape on the page.
  const accent = count - 1;
  const rects: El[] = a.map((c, i) => {
    const t = b[i]!;
    const to = `translate(${n(t.x - c.x)}px,${n(t.y - c.y)}px) scale(${f3((t.w - gap) / (c.w - gap))},${f3((t.h - gap) / (c.h - gap))})`;
    return {
      tag: 'rect',
      cls: `${i === accent ? 'p-accf' : 'p-cell'} m-t m-rebalance`,
      a: { x: c.x + gap / 2, y: c.y + gap / 2, width: c.w - gap, height: c.h - gap },
      vars: { to },
    };
  });

  const els: El[] = [
    { tag: 'path', cls: 'p-ln', a: { d: rules } },
    { tag: 'path', cls: 'p-bar', a: { d: bars } },
    ...rects,
  ];
  return { els };
};
