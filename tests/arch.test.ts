/**
 * Unit tests for src/lib/figures/arch.ts, the architecture figures of /work/platform/ (docs/DESIGN_SPEC.md
 * Appendix H, "Figure system"). Run with `npm test` (node --test, native type stripping).
 * The figures under test are the real ones (src/data/work-page.ts); the failure cases use small made-up specs.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { workPage } from '../src/data/work-page.ts';
import type { ArchSpec } from '../src/data/types.ts';
import {
  buildArch, CELL, GRID_X, GRID_Y, GROUP_PAD, LABEL_CLEAR, layoutArch, MAX_EDGE_LABEL, maxChars, PAIR_OFFSET, SAFE, TYPE,
  textWidth, VIEW, X0, type Rect,
} from '../src/lib/figures/arch.ts';
import { MAX_ELEMENTS } from '../src/lib/plates/frame.ts';

const specs: readonly ArchSpec[] = workPage.details.map((d) => d.figure.spec);
const right = (r: Rect) => r.x + r.w;
const bottom = (r: Rect) => r.y + r.h;
const overlaps = (a: Rect, b: Rect) => a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);
const grow = (r: Rect, d: number): Rect => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });

/** A minimal valid spec: two boxes side by side and a labelled call between them. */
const tiny = (over: Partial<ArchSpec> = {}): ArchSpec => ({
  id: 'W-9',
  nodes: [
    { id: 'alpha', label: 'ALPHA', sub: 'FIRST BOX', col: 1, row: 1 },
    { id: 'beta', label: 'BETA', col: 2, row: 1, own: 'mine' },
  ],
  edges: [{ from: 'alpha', to: 'beta', kind: 'call', label: 'CALLS' }],
  accent: { node: 'beta' },
  accentLabel: 'Signal: beta',
  stackLabel: 'TEST',
  ...over,
});

describe('the work page figures', () => {
  test('there is one figure per case study, W-1 to W-3', () => {
    assert.deepEqual(specs.map((s) => s.id), ['W-1', 'W-2', 'W-3']);
  });

  for (const spec of specs) {
    describe(spec.id, () => {
      const figure = buildArch(spec);
      const { layout } = figure;
      const boxes = [...layout.nodes.values()];

      test('passes assertLimits: at most 150 elements, exactly one accent element', () => {
        const count = (els: typeof figure.els): number => els.reduce((n, e) => n + 1 + (e.kids ? count(e.kids) : 0), 0);
        assert.ok(count(figure.els) + 4 <= MAX_ELEMENTS);
        assert.equal(figure.markup.match(/class="p-acc[" ]/g)?.length, 1);
      });

      test('has no ids, no filters and no digits in any SVG text', () => {
        assert.doesNotMatch(figure.markup, /\sid=|filter/);
        const texts = [...figure.markup.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]!);
        assert.ok(texts.length > 0);
        for (const t of texts) assert.doesNotMatch(t, /\d/, t);
      });

      test('every box and frame lies on the drawn grid, inside the safe area', () => {
        for (const p of boxes) {
          const r = p.rect;
          for (const v of [r.x, right(r)]) assert.equal(((v - GRID_X) % 24 + 24) % 24, 0, `${p.node.id} x ${v}`);
          for (const v of [r.y, bottom(r)]) assert.equal(((v - GRID_Y) % 24 + 24) % 24, 0, `${p.node.id} y ${v}`);
          assert.ok(r.x >= SAFE.x0 && right(r) <= SAFE.x1, `${p.node.id} across`);
          assert.ok(p.outer.y >= SAFE.y0 && bottom(p.outer) <= SAFE.y1, `${p.node.id} down`);
        }
      });

      test('box labels follow the width rule (12 units clear each side)', () => {
        for (const p of boxes) {
          if (p.role === 'group') continue;
          assert.ok(p.node.label.length <= maxChars(p.rect.w, TYPE.label), p.node.label);
          if (p.node.sub) assert.ok(p.node.sub.length <= maxChars(p.rect.w, TYPE.sub), p.node.sub);
        }
      });

      test('every edge has a route from its from box to its to box, and its label a place', () => {
        assert.equal(layout.routes.length, spec.edges.length);
        for (const r of layout.routes) {
          assert.ok(r.points.length >= 2);
          if (r.edge.label) {
            assert.ok(r.label, `edge ${r.index} label`);
            assert.ok(r.edge.label.length <= MAX_EDGE_LABEL);
          }
        }
      });

      test('no edge label overlaps a box, a frame line or another label', () => {
        const labels = layout.routes.flatMap((r) => (r.label ? [r.label.box] : []));
        for (const box of labels) {
          for (const p of boxes) {
            if (p.role === 'group') {
              const f = p.rect;
              const lines: Rect[] = [{ x: f.x, y: f.y, w: f.w, h: 0.01 }, { x: f.x, y: bottom(f), w: f.w, h: 0.01 }, { x: f.x, y: f.y, w: 0.01, h: f.h }, { x: right(f), y: f.y, w: 0.01, h: f.h }];
              for (const l of lines) assert.ok(!overlaps(grow(box, LABEL_CLEAR - 1), l), `label vs frame ${p.node.id}`);
            } else {
              assert.ok(!overlaps(grow(box, LABEL_CLEAR - 1), p.outer), `label vs ${p.node.id}`);
            }
          }
        }
        for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) assert.ok(!overlaps(labels[i]!, labels[j]!));
      });

      test('two edges between the same two nodes run 24 either side of one centre line', () => {
        for (const r of layout.routes) {
          const twin = layout.routes.find((x) => x.edge.from === r.edge.to && x.edge.to === r.edge.from);
          if (!twin) continue;
          const [a0, a1] = [r.points[0]!, r.points[1]!];
          const b = [...twin.points].reverse();
          const [b0] = [b[0]!];
          const gap = a0[0] === a1[0] ? Math.abs(a0[0] - b0[0]) : Math.abs(a0[1] - b0[1]);
          assert.equal(gap, 2 * PAIR_OFFSET);
        }
      });

      test('the legend names only what the figure draws', () => {
        assert.deepEqual([...new Set(spec.edges.map((e) => e.kind))].sort(), [...figure.legend.kinds].sort());
        assert.equal(figure.legend.mine, spec.nodes.some((n) => n.own === 'mine'));
        assert.equal(figure.legend.contributed, spec.nodes.some((n) => n.own === 'contributed'));
        assert.equal(figure.legend.accent, 'node' in spec.accent ? 'node' : 'edge');
      });
    });
  }

  test('W-3 fits the safe area: three rows and two group frames in 648 of its 672 units', () => {
    const w3 = layoutArch(specs[2]!);
    const frames = [...w3.nodes.values()].filter((p) => p.role === 'group').map((p) => p.rect);
    const top = Math.min(...frames.map((f) => f.y));
    const end = Math.max(...frames.map(bottom));
    assert.equal(end - top, 3 * CELL.h + 2 * CELL.gapY + GROUP_PAD.top + GROUP_PAD.bottom);
    assert.ok(top >= SAFE.y0 && end <= SAFE.y1);
    assert.ok(w3.lane, 'the two unconnected groups get a lane between them');
  });

  test('the columns are centred on the drawn grid', () => {
    assert.equal(X0 - 0, VIEW.w - (X0 + 4 * CELL.w + 3 * CELL.gapX));
    assert.equal((X0 - GRID_X) % 24, 0);
  });
});

describe('the figure rules fail the build', () => {
  test('a tiny valid spec builds', () => {
    assert.doesNotThrow(() => buildArch(tiny()));
  });
  test('a digit in a label', () => {
    assert.throws(() => buildArch(tiny({ nodes: [{ id: 'alpha', label: 'ALPHA 2', col: 1, row: 1 }, { id: 'beta', label: 'BETA', col: 2, row: 1 }] })), /digit/);
    assert.throws(() => buildArch(tiny({ edges: [{ from: 'alpha', to: 'beta', kind: 'call', label: 'CALL 2' }] })), /digit/);
  });
  test('an unknown edge endpoint', () => {
    assert.throws(() => buildArch(tiny({ edges: [{ from: 'alpha', to: 'gamma', kind: 'call' }] })), /unknown node/);
  });
  test('an accent that names nothing (exactly one accent)', () => {
    assert.throws(() => buildArch(tiny({ accent: { node: 'gamma' } })), /accent/);
    assert.throws(() => buildArch(tiny({ accent: { edge: 3 } })), /accent/);
  });
  test('a node id that is not one lower-case word, or repeats', () => {
    assert.throws(() => buildArch(tiny({ nodes: [{ id: 'al-pha', label: 'ALPHA', col: 1, row: 1 }, { id: 'beta', label: 'BETA', col: 2, row: 1 }] })), /one lower-case word/);
    assert.throws(() => buildArch(tiny({ nodes: [{ id: 'beta', label: 'ALPHA', col: 1, row: 1 }, { id: 'beta', label: 'BETA', col: 2, row: 1 }] })), /duplicate/);
  });
  test('a label wider than its box (the width rule)', () => {
    const long = 'A'.repeat(maxChars(CELL.w, TYPE.label) + 1);
    assert.throws(() => buildArch(tiny({ nodes: [{ id: 'alpha', label: long, col: 1, row: 1 }, { id: 'beta', label: 'BETA', col: 2, row: 1 }] })), /characters/);
    assert.ok(textWidth('A'.repeat(maxChars(CELL.w, TYPE.label)), TYPE.label) <= CELL.w - 24);
  });
  test('an edge label longer than 12 characters, or with no room on its segment', () => {
    assert.throws(() => buildArch(tiny({ edges: [{ from: 'alpha', to: 'beta', kind: 'call', label: 'THIRTEEN CHAR' }] })), /longer than 12/);
  });
  test('overlapping boxes', () => {
    assert.throws(() => buildArch(tiny({ nodes: [{ id: 'alpha', label: 'ALPHA', col: 1, row: 1 }, { id: 'beta', label: 'BETA', col: 1, row: 1 }] })), /overlap/);
  });
  test('a group that includes column 1 or 4', () => {
    assert.throws(() => buildArch(tiny({ nodes: [
      { id: 'group', label: 'GROUP', col: 1, row: 1, colSpan: 2, group: true },
      { id: 'alpha', label: 'ALPHA', col: 1, row: 1 }, { id: 'beta', label: 'BETA', col: 2, row: 1 },
    ] })), /column 1 or 4/);
  });
  test('an edge with no clear route (it would cross a box)', () => {
    assert.throws(() => buildArch(tiny({
      nodes: [{ id: 'alpha', label: 'ALPHA', col: 1, row: 1 }, { id: 'mid', label: 'MID', col: 2, row: 1 }, { id: 'beta', label: 'BETA', col: 3, row: 1 },
        { id: 'under', label: 'UNDER', col: 2, row: 2 }, { id: 'over', label: 'OVER', col: 2, row: 3 }],
      edges: [{ from: 'alpha', to: 'beta', kind: 'call' }, { from: 'mid', to: 'under', kind: 'call' }, { from: 'under', to: 'over', kind: 'call' }],
      accent: { node: 'beta' },
    })), /no clear route/);
  });
});
