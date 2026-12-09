/**
 * About motion (docs/DESIGN_SPEC.md §6.3, §4.8). Full profile only; below the fold only; one-shot via
 * kit.onEnter (no ScrollTrigger). Reduced motion, no JS and failed JS all show the static sheet.
 *
 * The paragraphs (data-reveal="lift") and the plate (data-reveal="develop") use the generic declarative hooks.
 * This file adds the SpecSheet choreography: each row's hairline draws left to right (the row's ::before, and the
 * last row's closing ::after, scaleX 0 -> 1 from their left edge), then the row's label and value fade-lift.
 *
 * Every row is its own one-shot, so a tall sheet (mobile) plays row by row as it scrolls in instead of finishing
 * off screen. Rows that enter together (a fast scroll, a jump) are staggered 60 ms apart by the shared observer
 * (--stagger-item, max 6 steps).
 *
 * Cost (§8): every rect is read first; every from-state is a held Web Animation (kit.hold, kit.lift), the hairlines
 * animated on their pseudo-elements directly, so arming reads no style and writes no inline style, and the whole
 * choreography runs on the compositor. (spec-sheet.css still reads --draw, so the static and print states keep
 * their contract.) The run's revert cancels the animations: a Motion toggle, a breakpoint flip or print leaves the
 * untouched markup.
 */
import type { SectionMotion } from '../registry';

const DRAW = 0.9;          // s, --dur-reveal
const TEXT_LAG = 0.3;      // the text follows once the rule is mostly drawn
const LIFT = 0.5;          // s, the fade-lift
const LINE = [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }];

const about: SectionMotion = (root, kit) => {
  const { ease } = kit;
  // ---- Read: every rect first ----
  const sheet = root.querySelector<HTMLElement>('[data-spec-sheet]');
  const all = sheet ? [...sheet.querySelectorAll<HTMLElement>('[data-spec-row]')] : [];
  const rows = all.filter((row) => kit.isBelowFold(row));
  const last = all[all.length - 1];

  // ---- Write: held from-states only ----
  for (const row of rows) {
    const lines = [kit.hold([row], LINE, { duration: DRAW, ease: ease.settle, pseudoElement: '::before' })];
    if (row === last) lines.push(kit.hold([row], LINE, { duration: DRAW, ease: ease.settle, pseudoElement: '::after' }));
    const lift = kit.lift([...row.children], { duration: LIFT, ease: ease.snap });
    kit.onEnter(row, (delay) => {
      for (const line of lines) void line(delay);
      void lift(delay + TEXT_LAG);
    });
  }
};

export default about;
