/**
 * Cross-document view transitions, outgoing side (docs/DESIGN_SPEC.md §4.9). The home flagship title and the case
 * study's h1 share a view-transition name (FittedLine.astro renders it inline and as data-vt), so a navigation
 * between them morphs one into the other. The morph is only right when both titles are on screen: from a title
 * scrolled 1000 px away the group would sweep in from off-screen, and an off-screen counterpart would carry the
 * title off-screen and leave it over the page as a ghost while it fades.
 * - Outgoing (here, on `pageswap`, just before the old state is captured): each named element keeps its name
 *   (data-vt) only while it is on screen, else 'none'. A history traversal (Back / Forward) names none: the other
 *   page's restored scroll position is unknown.
 * - Incoming (HeadScript.astro's early pagereveal handler, before the new state is captured): a named element that
 *   is off screen loses its name.
 * So a name survives only when the title is on screen on both sides and the morph plays; a title left on its own is
 * an exit-only or entry-only group, which FittedLine.astro fades within the 250 ms root cross-fade.
 * The names are rewritten from data-vt on every pageswap, so a page restored from the back/forward cache, or one
 * whose title was unnamed on arrival, can morph again later. Browsers without the events (Firefox, WebKit without
 * cross-document view transitions) never run any of this.
 */

/** Elements with a morph name (FittedLine's vtName). */
const NAMED = '[data-vt]';

export function initViewTransitions(): void {
  if (!('onpageswap' in window)) return;
  addEventListener('pageswap', (event) => {
    if (!event.viewTransition) return;
    const traverse = event.activation?.navigationType === 'traverse';
    for (const el of document.querySelectorAll<HTMLElement>(NAMED)) {
      const rect = traverse ? null : el.getBoundingClientRect();
      const onScreen = rect !== null && rect.bottom > 0 && rect.top < innerHeight;
      el.style.viewTransitionName = onScreen && el.dataset.vt ? el.dataset.vt : 'none';
    }
  });
}
