/**
 * [data-locked-title] section h2s (docs/DESIGN_SPEC.md §5.7), below the fold only.
 * Armed: the h2 gets .is-armed (box locked to its measured width) and .locked__box starts condensed
 * (--squeeze 1, registered inherits:false, so it is set on the box itself) and lowered inside its mask.
 * On enter: the mask rise (900 ms expo.out) and the unsqueeze (900 ms, 120 ms later); on complete the h2 trades
 * .is-armed for .is-settled. The observed element is the h2: the box is clipped by its mask until it rises.
 *
 * Cost (§8): the rects are read first; the box's from-states are held Web Animations (kit.hold), so arming reads
 * no style and writes no inline style, and the rise runs on the compositor (--squeeze, a registered number,
 * interpolates on the main thread: the axis change is the effect). The returned cleanup removes the classes; the
 * run's revert cancels the animations.
 */
import type { MotionKit } from '../registry';

const ARMED = 'is-armed';
const SETTLED = 'is-settled';
const RISE = { duration: 0.9, squeezeDelay: 0.12 };   // --dur-reveal

export function initTitles(kit: MotionKit): () => void {
  const { ease } = kit;
  const armed = [...document.querySelectorAll<HTMLElement>('[data-locked-title]')]
    .map((title) => ({ title, box: title.querySelector<HTMLElement>('.locked__box') }))
    .filter((pair): pair is { title: HTMLElement; box: HTMLElement } => pair.box !== null && kit.isBelowFold(pair.title));

  for (const { title, box } of armed) {
    title.classList.add(ARMED);
    const rise = kit.hold([box], [{ transform: 'translateY(105%)' }, { transform: 'none' }], { duration: RISE.duration, ease: ease.settle });
    const unsqueeze = kit.hold([box], [{ '--squeeze': 1 }, { '--squeeze': 0 }], { duration: RISE.duration, ease: ease.settle });
    kit.onEnter(title, (delay) => {
      void rise(delay);
      void unsqueeze(delay + RISE.squeezeDelay).then(() => {
        if (title.classList.contains(ARMED)) title.classList.replace(ARMED, SETTLED);
      });
    });
  }

  return () => {
    for (const { title } of armed) title.classList.remove(ARMED, SETTLED);
  };
}
