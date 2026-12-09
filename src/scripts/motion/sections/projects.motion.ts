/**
 * §03 Projects section motion (docs/DESIGN_SPEC.md §6.5, §4.8). One-shots only, through the shared observer:
 * this file creates no ScrollTriggers (plate parallax is the generic data-parallax hook, plates develop through
 * data-reveal="develop", spread text through data-reveal-group).
 *
 * - The flagship title compiles: MOUSEBRIDGE enters as its decompiled proof (--spec 1: wght 300, wdth 75) and
 *   settles to the final cut, inside its metric-locked box (no layout shift), echoing the masthead.
 * - The facts sheet and every briefs-ledger row draw their hairline left to right, then their text lifts.
 *
 * Below-fold elements only (kit.isBelowFold); nothing is hidden by CSS. Cost (§8): every rect is read before any
 * write, and every from-state is a held Web Animation (kit.hold, kit.lift): no style reads, no inline styles. The
 * hairlines are drawn on their pseudo-elements' transform directly (the row's ::before, the last row's closing
 * ::after; their CSS scaleX(var(--rule-draw, 1)) is the static state), so the draws and the text lifts run on the
 * compositor and never restyle or repaint the row or its plate; only the title's --spec (registered) is animated on
 * the main thread. A revert (Motion toggle, print, a failure) cancels the animations: the untouched markup is back.
 */
import type { SectionMotion } from '../registry';

const ITEM_STAGGER = 0.06;   // --stagger-item
const DRAW = 0.9;            // s, a hairline
const LINE = [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }];

const projects: SectionMotion = (root, kit) => {
  const { ease } = kit;

  // ---- Read: every rect before any write ----
  const title = root.querySelector<HTMLElement>('[data-compile] .fitted__txt');
  const facts = root.querySelector<HTMLElement>('[data-facts]');
  const compile = title !== null && kit.isBelowFold(title) ? title : null;
  const factsBelow = facts !== null && kit.isBelowFold(facts) ? facts : null;
  const rows = [...root.querySelectorAll<HTMLElement>('[data-brief]')].filter((row) => kit.isBelowFold(row));
  const factRows = factsBelow ? [...factsBelow.querySelectorAll<HTMLElement>('[data-fact]')] : [];
  const cells = factRows.flatMap((row) => [...row.children]);

  // ---- Flagship title: proof to final, 1.1 s settle. ----
  if (compile) {
    const play = kit.hold([compile], [{ '--spec': 1 }, { '--spec': 0 }], { duration: 1.1, ease: ease.settle });
    kit.onEnter(compile, (delay) => { void play(delay); });
  }

  // ---- Facts: rules draw with a 60 ms stagger, then the labels and values lift. ----
  if (factsBelow && factRows.length) {
    const stagger = kit.stagger(ITEM_STAGGER, factRows.length);
    const lines = [kit.hold(factRows, LINE, { duration: DRAW, ease: ease.glide, stagger, pseudoElement: '::before' })];
    const closing = factRows[factRows.length - 1];
    if (closing) {
      // The sheet's closing line draws with the last row's (the same stagger slot).
      const at = staggerAt(stagger, factRows.length - 1, factRows.length);
      const close = kit.hold([closing], LINE, { duration: DRAW, ease: ease.glide, pseudoElement: '::after' });
      lines.push((delay = 0) => close(delay + at));
    }
    const lift = kit.lift(cells, { duration: 0.5, ease: ease.snap, stagger: kit.stagger(ITEM_STAGGER, cells.length) });
    kit.onEnter(factsBelow, (delay) => {
      for (const line of lines) void line(delay);
      void lift(delay + 0.15);
    });
  }

  // ---- Briefs ledger: each row draws its hairline, then its index, name, what and chips lift. ----
  const lastRow = root.querySelector<HTMLElement>('[data-brief]:last-child');
  for (const row of rows) {
    const items = [...row.querySelectorAll<HTMLElement>('[data-brief-item]')];
    const lines = [kit.hold([row], LINE, { duration: DRAW, ease: ease.glide, pseudoElement: '::before' })];
    if (row === lastRow) lines.push(kit.hold([row], LINE, { duration: DRAW, ease: ease.glide, pseudoElement: '::after' }));
    const lift = kit.lift(items, { duration: 0.5, ease: ease.snap, stagger: kit.stagger(ITEM_STAGGER, items.length) });
    kit.onEnter(row, (delay) => {
      for (const line of lines) void line(delay);
      void lift(delay + 0.12);
    });
  }
};

/** The start offset (s) of target `i` of `count` under a kit.stagger value. */
function staggerAt(stagger: number | { amount: number }, i: number, count: number): number {
  return typeof stagger === 'number' ? i * stagger : count > 1 ? (i * stagger.amount) / (count - 1) : 0;
}

export default projects;
