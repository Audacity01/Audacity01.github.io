/**
 * Declarative one-shot reveals (docs/DESIGN_SPEC.md §4.8), below the fold only, through the shared observer:
 *   data-reveal="lift"                     opacity 0 -> 1, y 12 -> 0, 500 ms quart.out
 *   data-reveal="develop"                  clip-path inset(0 0 100% 0) -> inset(0), 1000 ms expo.out;
 *                                          inner [data-develop-art] scale 1.06 -> 1 over 1200 ms
 *   data-reveal-group + data-reveal-item   items lift with a 60 ms stagger, capped at 500 ms
 *
 * Every from-state is a held Web Animation (kit.hold, kit.lift, armed as the element nears the viewport): arming
 * reads no style and writes no inline style, the reveals run on the compositor (no per-frame script, style or paint
 * work, §8), and a revert cancels them, so the untouched markup is back. The art scales through the `scale`
 * property. It never shares an element with a plate's parallax: [data-develop-art] is the layer's content and
 * [data-parallax] the layer around it (Plate.astro), because GSAP owns the parallax element's inline transform and
 * would fold a held scale on that element into it for good (the art then rests at 1.06).
 *
 * A develop element carries [data-developing] from its from-state until its develop ends (or the run reverts),
 * then dispatches 'motion:developed' (bubbling). On touch, project-activate.ts holds a card's one-shot until then,
 * so the plate's develop and the card's one-shot never run in the same frames.
 */
import type { MotionKit } from '../registry';

const LIFT = 0.5;            // s, the fade-lift
const DEVELOP = { clip: 1, art: 1.2, scale: '1.06' };
const ITEM_STAGGER = 0.06;   // --stagger-item
const HIDDEN_CLIP = 'inset(0% 0% 100% 0%)';
const OPEN_CLIP = 'inset(0% 0% 0% 0%)';
const DEVELOPING = 'data-developing';
const DEVELOPED = 'motion:developed';

export function initReveals(kit: MotionKit): () => void {
  const { ease } = kit;
  // ---- Read: every rect first ----
  const lifts = [...document.querySelectorAll<HTMLElement>('[data-reveal="lift"]')].filter((el) => kit.isBelowFold(el));
  const develops = [...document.querySelectorAll<HTMLElement>('[data-reveal="develop"]')].filter((el) => kit.isBelowFold(el));
  const groups = [...document.querySelectorAll<HTMLElement>('[data-reveal-group]')].filter((el) => kit.isBelowFold(el));
  const developArt = develops.map((el) => [...el.querySelectorAll<HTMLElement>('[data-develop-art]')]);
  const groupItems = groups.map((group) => [...group.querySelectorAll<HTMLElement>('[data-reveal-item]')]);

  // ---- Write: the held from-states (no style reads) ----
  for (const el of lifts) {
    const play = kit.lift([el], { duration: LIFT, ease: ease.snap });
    kit.onEnter(el, (delay) => { void play(delay); });
  }

  develops.forEach((el, i) => {
    const art = developArt[i] ?? [];
    el.setAttribute(DEVELOPING, '');
    const clip = kit.hold([el], [{ clipPath: HIDDEN_CLIP }, { clipPath: OPEN_CLIP }], { duration: DEVELOP.clip, ease: ease.settle });
    const scale = art.length ? kit.hold(art, [{ scale: DEVELOP.scale }, { scale: '1' }], { duration: DEVELOP.art, ease: ease.settle }) : null;
    kit.onEnter(el, (delay) => {
      void Promise.all([clip(delay), scale?.(delay)]).then(() => developed(el));
    });
  });

  groups.forEach((group, i) => {
    const items = groupItems[i];
    if (!items?.length) return;
    const play = kit.lift(items, { duration: LIFT, ease: ease.snap, stagger: kit.stagger(ITEM_STAGGER, items.length) });
    kit.onEnter(group, (delay) => { void play(delay); });
  });

  // A revert (Motion toggle, condition flip, print, failure) ends every develop: the held animations are cancelled,
  // and any card waiting for its plate plays (reduced motion shows its final state).
  return () => {
    for (const el of develops) developed(el);
  };
}

/** Ends a develop once: drops [data-developing] and tells a waiting card (project-activate.ts). */
function developed(el: HTMLElement): void {
  if (!el.hasAttribute(DEVELOPING)) return;
  el.removeAttribute(DEVELOPING);
  el.dispatchEvent(new Event(DEVELOPED, { bubbles: true }));
}
