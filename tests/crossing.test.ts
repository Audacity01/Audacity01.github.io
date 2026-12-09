/**
 * Unit tests for src/lib/crossing.ts, the Edge Crossing physics (docs/DESIGN_SPEC.md §6.6.3).
 * Run with `npm test` (node --test, native type stripping).
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { deskLayout } from '../src/data/displays.ts';
import {
  AUTOPLAY, NUDGE_MM, NUDGE_SHIFT_MM, along, autoplayAt, centre, easeGlide, marks, mouseTarget, nearSeam, nudge,
  rectOf, seamLocal, seamMid, settle, sharedEdgeX, step, type PointerState,
} from '../src/lib/crossing.ts';

const L = deskLayout();
const UW_EDGE = L.ultrawide.x + L.ultrawide.w;   // 796.62
const LT_EDGE = L.laptop.x;                      // 812.62
const near = (actual: number, expected: number, tolerance = 0.01) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${actual} to be within ${tolerance} of ${expected}`);
const inside = (s: PointerState) => {
  const r = rectOf(L, s.screen);
  assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y), `finite state ${JSON.stringify(s)}`);
  assert.ok(s.x >= r.x && s.x <= r.x + r.w && s.y >= r.y && s.y <= r.y + r.h, `state inside ${s.screen}: ${JSON.stringify(s)}`);
};

describe('deskLayout()', () => {
  test('the seam is 163.47 mm long, from 170 to 333.47', () => {
    near(L.seam.length, 163.47);
    near(L.seam.y0, 170);
    near(L.seam.y1, 333.47);
  });
  test('seamMid is the middle of the seam', () => {
    near(seamMid(L), 251.735, 0.01);
  });
  test('seamLocal measures from the top of each screen', () => {
    near(seamLocal(L, 'uw').y0, 170);
    near(seamLocal(L, 'lt').y0, 0);
    near(seamLocal(L, 'lt').y1, 163.47);
  });
});

describe('step()', () => {
  test('crossing the ultrawide edge at y 250 lands on the laptop 80 mm down its left edge', () => {
    const { state, event } = step(L, { screen: 'uw', x: 790, y: 250 }, { x: 800, y: 250 });
    assert.equal(event?.type, 'cross');
    assert.ok(event?.type === 'cross' && event.to === 'lt');
    near(event.yLocal, 80);
    assert.equal(state.screen, 'lt');
    near(state.x, LT_EDGE + (800 - UW_EDGE));       // entered by the overshoot: the 16 mm gap is skipped
    near(state.y, 250);
  });

  test('the ultrawide edge at y 80 is blocked (no screen beside it)', () => {
    const { state, event } = step(L, { screen: 'uw', x: 790, y: 80 }, { x: 820, y: 80 });
    assert.deepEqual(event, { type: 'blocked', edge: 'shared', yLocal: 80 });
    assert.equal(state.screen, 'uw');
    near(state.x, UW_EDGE);
  });

  test('moving left on the laptop at y 340 is blocked (below the ultrawide)', () => {
    const { state, event } = step(L, { screen: 'lt', x: 820, y: 340 }, { x: 800, y: 340 });
    assert.equal(event?.type, 'blocked');
    assert.ok(event?.type === 'blocked' && event.edge === 'shared');
    near(event.yLocal, 340 - L.laptop.y);
    assert.equal(state.screen, 'lt');
    near(state.x, LT_EDGE);
  });

  test('crossing back from the laptop reports the ultrawide y', () => {
    const { state, event } = step(L, { screen: 'lt', x: 820, y: 250 }, { x: 790, y: 250 });
    assert.ok(event?.type === 'cross' && event.to === 'uw');
    near(event.yLocal, 250);
    assert.equal(state.screen, 'uw');
    near(state.x, UW_EDGE - (LT_EDGE - 790));
  });

  test('a diagonal move uses the intersection with the edge, not the target y', () => {
    // From (700, 100) to (900, 300): meets x 796.62 at y ≈ 196.6, which is on the seam.
    const { state, event } = step(L, { screen: 'uw', x: 700, y: 100 }, { x: 900, y: 300 });
    assert.ok(event?.type === 'cross');
    near(event.yLocal, 100 + ((UW_EDGE - 700) / 200) * 200 - L.laptop.y, 0.01);
    near(state.y, 300);
    inside(state);
  });

  test('a segment that meets the edge above the seam is blocked even if the target is beside the laptop', () => {
    const { state, event } = step(L, { screen: 'uw', x: 780, y: 20 }, { x: 900, y: 260 });
    assert.ok(event?.type === 'blocked' && event.edge === 'shared');
    assert.equal(state.screen, 'uw');
  });

  test('other edges clamp silently as blocked/outer', () => {
    const left = step(L, { screen: 'uw', x: 4, y: 100 }, { x: -30, y: 100 });
    assert.deepEqual(left.event, { type: 'blocked', edge: 'outer', yLocal: 100 });
    near(left.state.x, 0);
    const top = step(L, { screen: 'lt', x: 900, y: 175 }, { x: 900, y: 100 });
    assert.ok(top.event?.type === 'blocked' && top.event.edge === 'outer');
    near(top.state.y, L.laptop.y);
  });

  test('a move inside the screen has no event', () => {
    const { state, event } = step(L, centre(L, 'uw'), { x: 500, y: 200 });
    assert.equal(event, undefined);
    assert.deepEqual(state, { screen: 'uw', x: 500, y: 200 });
  });

  test('no NaN at extreme inputs', () => {
    const states: PointerState[] = [
      { screen: 'uw', x: Number.NaN, y: Number.NaN },
      { screen: 'lt', x: Infinity, y: -Infinity },
      { screen: 'uw', x: 1e12, y: -1e12 },
    ];
    const targets = [
      { x: Number.NaN, y: 10 }, { x: Infinity, y: Infinity }, { x: -Infinity, y: 250 },
      { x: 1e15, y: 250 }, { x: -1e15, y: -1e15 }, { x: 800, y: Number.NaN },
    ];
    for (const s of states) {
      for (const t of targets) {
        const { state, event } = step(L, s, t);
        inside(state);
        if (event) assert.ok(Number.isFinite(event.yLocal), `finite yLocal for ${JSON.stringify({ s, t })}`);
      }
      inside(nudge(L, s, Number.NaN, Infinity).state);
    }
  });
});

describe('nudge()', () => {
  test('steps 8 mm, or 40 mm with Shift', () => {
    const s: PointerState = { screen: 'uw', x: 300, y: 200 };
    near(nudge(L, s, NUDGE_MM, 0).state.x, 308);
    near(nudge(L, s, 0, -NUDGE_SHIFT_MM).state.y, 160);
    assert.equal(NUDGE_SHIFT_MM, 5 * NUDGE_MM);
  });
  test('a Shift step across the seam enters the laptop by the overshoot', () => {
    const { state, event } = nudge(L, { screen: 'uw', x: 780, y: 250 }, NUDGE_SHIFT_MM, 0);
    assert.ok(event?.type === 'cross');
    near(state.x, LT_EDGE + (780 + NUDGE_SHIFT_MM - UW_EDGE));
  });
});

describe('mouseTarget()', () => {
  test('over the gap the target is pinned to the active edge', () => {
    assert.deepEqual(mouseTarget(L, { screen: 'uw', x: 700, y: 250 }, { x: 805, y: 250 }), { x: UW_EDGE, y: 250 });
    assert.deepEqual(mouseTarget(L, { screen: 'lt', x: 900, y: 250 }, { x: 805, y: 250 }), { x: LT_EDGE, y: 250 });
  });
  test('after a crossing the bridged pointer sits exactly under the cursor', () => {
    const s: PointerState = { screen: 'uw', x: 790, y: 250 };
    const { state } = step(L, s, mouseTarget(L, s, { x: 850, y: 250 }));
    assert.equal(state.screen, 'lt');
    near(state.x, 850);
    const back = step(L, state, mouseTarget(L, state, { x: 700, y: 260 }));
    assert.equal(back.state.screen, 'uw');
    near(back.state.x, 700);
  });
});

describe('choreography', () => {
  test('Wi-Fi wakes within 40 mm of the ultrawide edge and on the laptop', () => {
    assert.equal(nearSeam(L, { screen: 'uw', x: UW_EDGE - 41, y: 250 }), false);
    assert.equal(nearSeam(L, { screen: 'uw', x: UW_EDGE - 39, y: 250 }), true);
    assert.equal(nearSeam(L, centre(L, 'lt')), true);
  });

  test('marks are inside their screens and cross through the seam', () => {
    const m = marks(L);
    for (const s of Object.values(m)) inside(s);
    assert.ok(m.above.y < L.seam.y0, 'the probe point is above the seam');
    near(m.toMac.x, LT_EDGE + 40);
    assert.equal(sharedEdgeX(L, 'uw'), UW_EDGE);
  });

  test('along() skips the gap and keeps the endpoints', () => {
    const path: PointerState[] = [
      { screen: 'uw', x: 780, y: 250 }, { screen: 'uw', x: UW_EDGE, y: 250 },
      { screen: 'lt', x: LT_EDGE, y: 250 }, { screen: 'lt', x: LT_EDGE + 20, y: 250 },
    ];
    assert.deepEqual(along(path, 0), path[0]);
    assert.deepEqual(along(path, 1), path[3]);
    // 16.62 of the 36.62 mm lie on the ultrawide (p ≤ 0.454); the gap adds nothing.
    assert.equal(along(path, 0.4).screen, 'uw');
    const after = along(path, 0.5);
    assert.equal(after.screen, 'lt');
    near(after.x, LT_EDGE + 0.5 * 36.62 - 16.62);
  });

  test('the autoplay starts at the ultrawide centre, ends on the laptop and lasts at most 2.6 s', () => {
    const m = marks(L);
    assert.deepEqual(autoplayAt(L, 0), m.start);
    assert.ok(AUTOPLAY.drift <= 2600);
    const end = autoplayAt(L, AUTOPLAY.drift);
    assert.equal(end.screen, 'lt');
    near(end.x, m.toMac.x);
    assert.equal(autoplayAt(L, AUTOPLAY.glide).screen, 'uw');
    let previous = autoplayAt(L, 0);
    for (let t = 20; t <= AUTOPLAY.drift; t += 20) {
      const s = autoplayAt(L, t);
      inside(s);
      if (s.screen === previous.screen) assert.ok(s.x >= previous.x - 1e-9, `moves rightwards at ${t} ms`);
      previous = s;
    }
  });

  test('easeGlide is monotonic from 0 to 1', () => {
    assert.equal(easeGlide(0), 0);
    assert.equal(easeGlide(1), 1);
    near(easeGlide(0.5), 0.5);
    assert.ok(easeGlide(0.25) < easeGlide(0.75));
  });

  test('settle() repairs invalid states', () => {
    inside(settle(L, { screen: 'xx' as 'uw', x: Number.NaN, y: 5 }));
  });
});
