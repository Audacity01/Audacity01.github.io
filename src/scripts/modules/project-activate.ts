/**
 * project-activate (tier 3, data-module-load "visible"; docs/DESIGN_SPEC.md §6.5.4): the touch counterpart of the
 * project cards' hover one-shot.
 *
 * Fine pointers get the one-shot from :hover and :focus-within in CSS, so this module does nothing there. On
 * touch screens an IntersectionObserver with a thin band at the viewport centre (rootMargin -45% top and bottom)
 * adds `.is-active` to each [data-card] once, the first time it crosses the centre. The CSS plays the same
 * one-shot, and the card rests in its final state. Under reduced motion the CSS shows that state without motion.
 * Nothing is hover-only: every card's text is visible with or without this module.
 *
 * A card whose plate is still developing (the motion runtime's [data-developing], generic/reveal.ts) waits for the
 * plate's 'motion:developed' event before it activates: on a phone the develop (a clip and a scale) and the
 * one-shot (SVG stroke animations) would otherwise repaint the same plate in the same frames (§8). A reverted
 * motion run ends every develop, so no card waits forever.
 */
import type { ModuleMount } from '../core/modules';

const ACTIVE = 'is-active';
const CENTRE_BAND = '-45% 0px -45% 0px';
const DEVELOPING = '[data-developing]';
const DEVELOPED = 'motion:developed';

const mount: ModuleMount = (root, env) => {
  if (env.finePointer || typeof IntersectionObserver === 'undefined') return;
  const cards = root.querySelectorAll<HTMLElement>('[data-card]');
  if (cards.length === 0) return;

  const activate = (card: Element) => {
    const plate = card.querySelector(DEVELOPING);
    if (!plate) {
      card.classList.add(ACTIVE);
      return;
    }
    plate.addEventListener(DEVELOPED, () => card.classList.add(ACTIVE), { once: true, signal: env.signal });
  };

  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      activate(entry.target);
      io.unobserve(entry.target);
    }
  }, { rootMargin: CENTRE_BAND, threshold: 0 });
  for (const card of cards) io.observe(card);

  const stop = () => io.disconnect();
  env.signal.addEventListener('abort', stop, { once: true });
  return stop;
};

export default mount;
