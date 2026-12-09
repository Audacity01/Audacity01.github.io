/**
 * bids (Indian Banquet Tracker; docs/DESIGN_SPEC.md §6.5.5): a seating plan of 9-14 round tables with seat ticks,
 * under a seeded monotonic stepped line (14-22 steps; each step a higher bid, with no values). The final step is
 * the plate's accent.
 * Chairs are drawn as short arcs on a ring around each table (one dash per seat).
 * One-shot: the stepped line draws on, then the last step draws and pulses once (1.2 s in total).
 */
import { circlePath, n, xy, type El, type Motif } from '../frame.ts';

export const bids: Motif = ({ rng, safe, px }) => {
  // Seating plan: a 5 x 3 hall (4 x 3 on narrow plates) with seeded empty slots and a little drift per table.
  const cols = safe.w > safe.h * 1.3 ? 5 : 4;
  const rows = 3;
  const tables = Math.min(rng.int(9, 14), cols * rows);
  const slots = rng.shuffle(Array.from({ length: cols * rows }, (_, i) => i)).slice(0, tables).sort((a, b) => a - b);
  const cw = safe.w / cols, ch = safe.h / rows;
  const r = Math.min(cw, ch) * 0.25;
  const chairRing = r + px(6), chairDepth = px(4);
  let circles = '';
  const chairs: El[] = [];
  for (const slot of slots) {
    const cx = safe.x + (slot % cols + 0.5) * cw + rng.range(-0.1, 0.1) * cw;
    const cy = safe.y + (Math.floor(slot / cols) + 0.5) * ch + rng.range(-0.08, 0.08) * ch;
    circles += circlePath(cx, cy, r);
    // Chairs: short arcs on a ring around the table, one dash per seat (pathLength = seats).
    const seats = rng.pick([6, 8, 8, 10]);
    chairs.push({
      tag: 'circle', cls: 'p-seat',
      a: { cx, cy, r: chairRing, pathLength: seats, 'stroke-width': chairDepth, 'stroke-dasharray': '0.26 0.74', 'stroke-dashoffset': rng.next() },
    });
  }

  // Monotonic stepped line: S risers, S + 1 treads, rising from the lower left to the upper right.
  const steps = rng.int(14, 22);
  const left = safe.x, right = safe.x + safe.w;
  const low = safe.y + safe.h * 0.94, high = safe.y + safe.h * 0.06;
  // The winning (final) tread runs long, so the accent step reads at thumbnail size.
  const treads = rng.split(steps + 1, right - left, 0.45, 1.6).map((t, i, all) => (i === all.length - 1 ? t * 2.4 : t));
  const scale = (right - left) / treads.reduce((a, b) => a + b, 0);
  treads.forEach((t, i) => { treads[i] = t * scale; });
  const risers = rng.split(steps, low - high, 0.3, 1.8);
  let x = left, y = low;
  let line = `M${xy(x, y)}`;
  for (let i = 0; i < steps - 1; i++) {
    x += treads[i]!;
    y -= risers[i]!;
    line += `H${n(x)}V${n(y)}`;
  }
  x += treads[steps - 1]!;
  line += `H${n(x)}`;
  const last = `M${xy(x, y)}V${n(y - risers[steps - 1]!)}H${n(right)}`;
  const width = px(2);

  const els: El[] = [
    { tag: 'path', cls: 'p-scr', a: { d: circles } },
    ...chairs,
    { tag: 'path', cls: 'p-ink m-a m-draw', a: { d: line, pathLength: 1, 'stroke-width': width } },
    { tag: 'path', cls: 'p-acc m-a m-step', a: { d: last, pathLength: 1, 'stroke-width': width * 1.25 }, vars: { sw: `${n(width * 1.25)}px` } },
  ];
  return { els };
};
