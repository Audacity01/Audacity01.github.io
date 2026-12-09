/**
 * Scroll accessor (docs/DESIGN_SPEC.md §4.7.7): the ONLY bridge from tier-1/tier-3 code to the tier-2 Lenis instance
 * and ScrollTrigger.refresh. It never imports GSAP or Lenis at runtime.
 * - motion/smooth-scroll.ts registers { lenis } after creating it and unregisters in its cleanup.
 * - motion/index.ts registers { refresh } in each motion run and unregisters on revert.
 */
import type Lenis from 'lenis';

let lenis: Lenis | null = null;
let refresh: (() => void) | null = null;
let locks = 0;

/** Registers the live Lenis instance and/or the refresh function. Returns the matching unregister function. */
export function registerScroller(part: { lenis?: Lenis | null; refresh?: () => void }): () => void {
  if (part.lenis) {
    lenis = part.lenis;
    if (locks > 0) part.lenis.stop();   // a lock taken before Lenis arrived still holds
  }
  if (part.refresh) refresh = part.refresh;
  return () => {
    if (part.lenis && lenis === part.lenis) lenis = null;
    if (part.refresh && refresh === part.refresh) refresh = null;
  };
}

export function getLenis(): Lenis | null {
  return lenis;
}

/** Re-measures scroll-driven effects (ScrollTrigger.refresh). A no-op until the motion runtime registers. */
export function refreshScroll(): void {
  refresh?.();
}

/**
 * Stops page scrolling (dialogs, sheets). Reference-counted, so nested locks are safe: the page scrolls again
 * only after the matching number of unlockScroll() calls. html.is-scroll-locked is the native fallback (base.css).
 */
export function lockScroll(): void {
  if (locks++ > 0) return;
  lenis?.stop();
  document.documentElement.classList.add('is-scroll-locked');
}

export function unlockScroll(): void {
  if (locks === 0 || --locks > 0) return;
  lenis?.start();
  document.documentElement.classList.remove('is-scroll-locked');
}
