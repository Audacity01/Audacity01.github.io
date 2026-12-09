/**
 * Contact panel motion (docs/DESIGN_SPEC.md §6.8 Motion). Full motion only: the runtime never loads this file
 * under reduced motion, without JS or on the 404 page, so those states keep the static panel.
 *
 * The panel "develops" once on entry: clip-path inset(100% 0 0 0) -> inset(0), 900 ms (--dur-reveal) on
 * --ease-settle, so the accent rises from the panel's foot to its rule. One-shot through the shared observer
 * (kit.onEnter), no ScrollTrigger. Only a panel that is wholly below the fold when the run starts gets the
 * from-state (kit.isBelowFold), so a panel already seen (reload, hash landing, re-run after a Motion toggle) is
 * never hidden again. The observed element is the section itself: IntersectionObserver ignores a target's own
 * clip-path, so the clipped panel still reports its entry.
 *
 * Everything else in the panel is the generic runtime's: the beam rule, the h2 unsqueeze and the headline's
 * [data-split] line rise. The e-mail's hover decompile is CSS (FittedLine).
 * The from-state is a held Web Animation (kit.hold): no inline style, no style read, and the develop runs on the
 * compositor. A revert (Motion toggle, a condition flip, beforeprint, a runtime failure) cancels it and leaves the
 * panel static.
 */
import type { SectionMotion } from '../registry';

const HIDDEN = 'inset(100% 0% 0% 0%)';
const OPEN = 'inset(0% 0% 0% 0%)';
/** --dur-reveal, in seconds. */
const DEVELOP = 0.9;

const contact: SectionMotion = (root, kit) => {
  if (!kit.isBelowFold(root)) return;
  const play = kit.hold([root], [{ clipPath: HIDDEN }, { clipPath: OPEN }], { duration: DEVELOP, ease: kit.ease.settle });
  kit.onEnter(root, (delay) => { void play(delay); });
};

export default contact;
