/**
 * pipe (cli-tools-dotnet; docs/DESIGN_SPEC.md §6.5.5): a large `>_` prompt in Mona Sans wdth 75, `{ }` braces
 * flowing through a pipe into a column grid. The pipe is the plate's accent.
 * One-shot: the caret blinks three times (no typing) and the exit arrow edge-crosses.
 */
import { n, xy, type El, type Motif } from '../frame.ts';

/** The site's arrow-right glyph (Icon.astro), drawn on its 24-unit grid. */
const ARROW = 'M4 12h14M13 6l6 6-6 6';

export const pipe: Motif = ({ rng, safe, px }) => {
  const size = safe.h * rng.range(0.74, 0.8);
  const baseline = safe.y + safe.h * 0.8;
  const cap = size * 0.729;                                   // Mona cap height (metrics: 0.729 em)
  const yc = baseline - cap / 2;

  // The pipe: two walls with flanges at both ends.
  const p0 = safe.x + safe.w * 0.44, p1 = safe.x + safe.w * 0.64;
  const th = safe.h * 0.08, fl = th * 0.45;
  const tube = `M${xy(p0, yc - th)}H${n(p1)}M${xy(p0, yc + th)}H${n(p1)}`
    + `M${xy(p0, yc - th - fl)}V${n(yc + th + fl)}M${xy(p1, yc - th - fl)}V${n(yc + th + fl)}`;

  // The column grid the stream lands in.
  const g0 = p1 + safe.w * 0.1, g1 = safe.x + safe.w;
  const cols = rng.int(3, 4), rows = rng.int(6, 7);
  const gy0 = safe.y + safe.h * 0.06, gy1 = baseline + safe.h * 0.08;
  const cw = (g1 - g0) / cols, rh = (gy1 - gy0) / rows;
  let lattice = `M${xy(g0, gy0)}H${n(g1)}V${n(gy1)}H${n(g0)}z`;
  for (let c = 1; c < cols; c++) lattice += `M${xy(g0 + c * cw, gy0)}V${n(gy1)}`;
  for (let r = 1; r < rows; r++) lattice += `M${xy(g0, gy0 + r * rh)}H${n(g1)}`;

  const brace = th * 1.45;
  const arrow = Math.min(th * 1.7, g0 - p1 - px(4));
  const els: El[] = [
    {
      tag: 'text', cls: 'p-prompt', text: '>',
      a: { x: safe.x + px(2), y: baseline, 'font-size': size },
      kids: [{ tag: 'tspan', cls: 'm-a m-blink', text: '_' }],
    },
    { tag: 'text', cls: 'p-mono p-faint', text: '{ }', a: { x: p0 - brace * 0.55, y: yc + brace * 0.36, 'font-size': brace, 'text-anchor': 'end' } },
    { tag: 'text', cls: 'p-mono', text: '{ }', a: { x: (p0 + p1) / 2, y: yc + brace * 0.36, 'font-size': brace, 'text-anchor': 'middle' } },
    { tag: 'path', cls: 'p-acc', a: { d: tube, 'stroke-width': px(1.75) } },
    {
      tag: 'svg', a: { x: p1 + (g0 - p1 - arrow) / 2, y: yc - arrow / 2, width: arrow, height: arrow, viewBox: '0 0 24 24', overflow: 'hidden' },
      kids: [{ tag: 'path', cls: 'p-ink m-a m-cross', a: { d: ARROW, 'stroke-width': 2 } }],
    },
    { tag: 'rect', cls: 'p-fill', a: { x: g0, y: gy0, width: g1 - g0, height: rh } },
    { tag: 'path', cls: 'p-ln', a: { d: lattice } },
  ];
  return { els };
};
