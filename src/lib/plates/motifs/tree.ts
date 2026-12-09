/**
 * tree (leetcode-csharp-python; docs/DESIGN_SPEC.md §6.5.5): a seeded binary tree of depth 5. Its filled and ring
 * nodes are texture only, a seeded mix that encodes nothing, so the plate has no legend: a legend would present
 * the random split as data (§2.5 bans invented numbers; plate legends may only describe real data). One leaf is
 * the plate's accent.
 * One-shot: a breadth-first visit lights each node in accent, 40 ms apart, then the tree rests.
 */
import { xy, type El, type Motif } from '../frame.ts';

interface Node { level: number; kind: 0 | 1; kids: Node[]; x: number; y: number }

const DEPTH = 5;
/** Chance that a node at each level has each child (the root always has both). */
const BRANCH = [1, 0.85, 0.66, 0.5];
/** Visit stagger 40 ms + 240 ms flash: 24 nodes keep the one-shot within 1.2 s. */
const NODES = { min: 14, max: 24 };

export const tree: Motif = ({ rng, safe, px }) => {
  const grow = (): { root: Node; all: Node[] } => {
    const all: Node[] = [];
    const spine = Array.from({ length: DEPTH - 1 }, () => rng.int(0, 1));   // one forced branch reaches depth 5
    const make = (level: number, onSpine: boolean): Node => {
      const node: Node = { level, kind: rng.chance(0.5) ? 1 : 0, kids: [], x: 0, y: 0 };   // decorative
      all.push(node);
      if (level < DEPTH - 1) {
        for (const side of [0, 1]) {
          const forced = onSpine && spine[level] === side;
          if (forced || rng.chance(BRANCH[level]!)) node.kids[side] = make(level + 1, forced);
        }
      }
      return node;
    };
    return { root: make(0, true), all };
  };
  let grown = grow();
  for (let tries = 0; tries < 40 && (grown.all.length < NODES.min || grown.all.length > NODES.max); tries++) grown = grow();
  const { root, all } = grown;
  if (all.length > NODES.max) throw new Error(`Plate tree: ${all.length} nodes (at most ${NODES.max}).`);

  // In-order x (no crossings), level y. Nodes on one level are at least two in-order steps apart.
  const r = Math.min(px(5.5), (safe.w / all.length) * 0.7);
  let k = 0;
  const place = (node: Node | undefined) => {
    if (!node) return;
    place(node.kids[0]);
    node.x = safe.x + ((k++ + 0.5) * safe.w) / all.length;
    node.y = safe.y + r + (node.level * (safe.h - 2 * r - px(6))) / (DEPTH - 1);   // clear of the stack label
    place(node.kids[1]);
  };
  place(root);

  let edges = '';
  for (const node of all) for (const kid of node.kids) if (kid) edges += `M${xy(node.x, node.y)}L${xy(kid.x, kid.y)}`;

  const bfs: Node[] = [];
  for (const queue: Node[] = [root]; queue.length > 0;) {
    const node = queue.shift()!;
    bfs.push(node);
    queue.push(...node.kids.filter(Boolean));
  }
  const leaves = all.filter((node) => node.level === DEPTH - 1);
  const target = rng.pick(leaves);

  const nodes: El[] = bfs.map((node, i) => ({
    tag: 'circle',
    cls: `${node.kind === 0 ? 'p-nodef' : 'p-noder'}${node === target ? (node.kind === 0 ? ' p-accf' : ' p-acc') : ''} m-a m-visit`,
    a: { cx: node.x, cy: node.y, r, 'stroke-width': node.kind === 1 ? px(1.5) : undefined },
    vars: { i },
  }));

  return { els: [{ tag: 'path', cls: 'p-ln', a: { d: edges } }, ...nodes] };
};
