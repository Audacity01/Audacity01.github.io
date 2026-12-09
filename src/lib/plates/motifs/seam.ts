/**
 * seam (MouseBridge; docs/DESIGN_SPEC.md §6.5.5): the two displays in true proportion from src/data/displays.ts,
 * a dotted pointer path that crosses exactly at the seam, and the seam itself in accent. Consumed by the case
 * page's Fig. CS-1 (size "case") and by the feature's image plate when cover.style is "both".
 *
 * Every dimension comes from deskLayout(): the outlines, the seam, the walls (the edges with no screen beyond)
 * and a millimetre rule along the top. No labels, no numerals.
 * One-shot: the pointer dot travels the path (stroke-dashoffset), 1.0 s.
 */
import { deskLayout } from '../../../data/displays.ts';
import { clamp, n, poly, rectPath, xy, type El, type Motif } from '../frame.ts';

/** Drawing furniture around the screens, in millimetres (not data: proportions of the stand, deck and rule). */
const FURNITURE = { neck: 56, base: 260, baseH: 8, deck: 10, deckOver: 12, ruleGap: 18, tickMinor: 5, tickMajor: 10, bleed: 30 };

export const seam: Motif = ({ rng, safe, size, px }) => {
  const { ultrawide: uw, laptop: lt, seam: s } = deskLayout();
  const f = FURNITURE;
  const desk = lt.y + lt.h + f.deck;                              // the desk surface line
  const ruleY = -f.ruleGap;
  const x0 = -f.bleed, x1 = lt.x + lt.w + f.bleed;
  const y0 = ruleY - f.tickMajor, y1 = desk;
  const k = Math.min(safe.w / (x1 - x0), safe.h / (y1 - y0));
  const ox = safe.x + (safe.w - (x1 - x0) * k) / 2 - x0 * k;
  const oy = safe.y + (safe.h - (y1 - y0) * k) / 2 - y0 * k;
  const X = (mm: number) => ox + mm * k;
  const Y = (mm: number) => oy + mm * k;
  const box = (x: number, y: number, w: number, h: number) => ({ x: X(x), y: Y(y), width: w * k, height: h * k });

  // Millimetre rule over the whole desk: a tick every 10 mm (case) or 50 mm (smaller plates), longer every 50 / 100.
  const step = size === 'case' ? 10 : 50;
  const major = step * (size === 'case' ? 5 : 2);
  const ticks: string[] = [`M${xy(X(0), Y(ruleY))}H${n(X(lt.x + lt.w))}`];
  for (let mm = 0; mm <= lt.x + lt.w + 0.01; mm += step) {
    const len = mm % major === 0 ? f.tickMajor : f.tickMinor;
    ticks.push(`M${xy(X(mm), Y(ruleY))}v${n(-len * k)}`);
  }

  // OS chrome (abstract, no logos): a taskbar along the bottom of Windows, a menu bar along the top of the Mac.
  const chrome = [
    `M${xy(X(uw.x), Y(uw.y + uw.h - 14))}H${n(X(uw.x + uw.w))}`,
    `M${xy(X(lt.x), Y(lt.y + 9))}H${n(X(lt.x + lt.w))}`,
  ].join('');

  // Stand, laptop deck and the desk line.
  const mid = uw.x + uw.w / 2;
  const furniture = [
    rectPath(X(mid - f.neck / 2), Y(uw.y + uw.h), f.neck * k, (desk - f.baseH - uw.y - uw.h) * k),
    rectPath(X(mid - f.base / 2), Y(desk - f.baseH), f.base * k, f.baseH * k),
    poly([[X(lt.x - f.deckOver), Y(lt.y + lt.h)], [X(lt.x + lt.w + f.deckOver), Y(lt.y + lt.h)],
      [X(lt.x + lt.w + f.deckOver / 2), Y(desk)], [X(lt.x - f.deckOver / 2), Y(desk)]]),
    `M${xy(X(x0), Y(desk))}H${n(X(x1))}`,
  ].join('');

  // Walls: the shared edges where no screen lies beyond (Windows above the laptop, the laptop below Windows).
  const walls = `M${xy(X(uw.x + uw.w), Y(uw.y))}V${n(Y(s.y0))}M${xy(X(lt.x), Y(s.y1))}V${n(Y(lt.y + lt.h))}`;

  // Pointer path: from somewhere on Windows, through the seam at its midpoint, a few centimetres into the Mac.
  const seamMid = (s.y0 + s.y1) / 2;
  const start: [number, number] = [uw.w * rng.range(0.3, 0.44), uw.h * rng.range(0.26, 0.5)];
  const end: [number, number] = [lt.x + rng.range(36, 54), clamp(seamMid + rng.range(-16, 16), lt.y + 20, lt.y + lt.h - 20)];
  const reach = uw.w - start[0];
  const d = `M${xy(X(start[0]), Y(start[1]))}`
    + `C${xy(X(start[0] + reach * 0.5), Y(start[1] + rng.range(-12, 28)))} ${xy(X(uw.w - reach * 0.26), Y(seamMid))} ${xy(X(uw.w), Y(seamMid))}`
    + `L${xy(X(lt.x), Y(seamMid))}`
    + `C${xy(X(lt.x + 16), Y(seamMid))} ${xy(X(end[0] - 14), Y(end[1]))} ${xy(X(end[0]), Y(end[1]))}`;

  const els: El[] = [
    { tag: 'path', cls: 'p-ln', a: { d: ticks.join('') } },
    { tag: 'rect', cls: 'p-scr', a: box(uw.x, uw.y, uw.w, uw.h) },
    { tag: 'rect', cls: 'p-scr', a: box(lt.x, lt.y, lt.w, lt.h) },
    { tag: 'path', cls: 'p-ln', a: { d: chrome } },
    { tag: 'path', cls: 'p-ln', a: { d: furniture } },
    { tag: 'path', cls: 'p-wall', a: { d: walls, 'stroke-width': px(1.25), 'stroke-dasharray': `${n(px(3))} ${n(px(3))}` } },
    { tag: 'line', cls: 'p-acc', a: { x1: X(uw.x + uw.w), y1: Y(s.y0), x2: X(uw.x + uw.w), y2: Y(s.y1), 'stroke-width': px(2.5) } },
    { tag: 'path', cls: 'p-trail', a: { d, 'stroke-width': px(2), 'stroke-dasharray': `0 ${n(px(7))}` } },
    { tag: 'path', cls: 'p-ptr m-a m-travel', a: { d, pathLength: 100, 'stroke-width': px(9) } },
  ];
  return { els };
};
