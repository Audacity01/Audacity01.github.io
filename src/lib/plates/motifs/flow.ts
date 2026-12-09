/**
 * flow (python-scripts; docs/DESIGN_SPEC.md §6.5.5): about forty seeded Bezier strands converging into one output
 * line, which is the plate's accent. Strands are drawn in three tones, merged into one path per tone.
 * One-shot: the dashes flow along the strands for 1.2 s, then stop where they started.
 */
import { n, xy, type El, type Motif } from '../frame.ts';

/** Whole units: these paths are long, and sub-unit precision is invisible at plate scale. */
const i0 = (v: number) => String(Math.round(v));

export const flow: Motif = ({ rng, safe, px }) => {
  const cx = safe.x + safe.w * 0.64;
  const cy = safe.y + safe.h * rng.range(0.42, 0.58);
  const count = rng.int(38, 44);
  const tones: [string, string, string] = ['', '', ''];
  // About 68% hairlines, 22% dashed, 10% bright dashed; every tone always gets strands.
  const toneOf = rng.shuffle(Array.from({ length: count }, (_, i) => (i < count * 0.1 ? 2 : i < count * 0.32 ? 1 : 0)));
  for (let i = 0; i < count; i++) {
    const x0 = safe.x + rng.range(0, safe.w * 0.08);
    const y0 = safe.y + (safe.h * (i + 0.5)) / count + rng.range(-0.4, 0.4) * (safe.h / count);
    const c1x = x0 + (cx - x0) * rng.range(0.3, 0.55), c1y = y0 + rng.range(-1, 1) * safe.h * 0.03;
    const c2x = cx - (cx - x0) * rng.range(0.16, 0.36), c2y = cy + (y0 - cy) * rng.range(0, 0.1);
    tones[toneOf[i]!] += `M${i0(x0)} ${i0(y0)}C${i0(c1x)} ${i0(c1y)} ${i0(c2x)} ${i0(c2y)} ${i0(cx)} ${i0(cy)}`;
  }
  const dash = Math.round(px(3)), gap = Math.round(px(6));          // whole units: the flow ends exactly in phase
  const travel = -(dash + gap) * 5;
  const dashed = { 'stroke-dasharray': `${n(dash)} ${n(gap)}`, 'stroke-width': px(1.25) };

  const els: El[] = [
    { tag: 'path', cls: 'p-ln', a: { d: tones[0] } },
    { tag: 'path', cls: 'p-ln2 m-a m-flow', a: { d: tones[1], ...dashed }, vars: { flow: n(travel) } },
    { tag: 'path', cls: 'p-ink m-a m-flow', a: { d: tones[2], ...dashed }, vars: { flow: n(travel) } },
    { tag: 'path', cls: 'p-acc', a: { d: `M${xy(cx, cy)}H${n(safe.x + safe.w)}`, 'stroke-width': px(2.25) } },
    { tag: 'circle', cls: 'p-node', a: { cx, cy, r: px(4), 'stroke-width': px(1.5) } },
  ];
  return { els };
};
