/**
 * In-page anchors (docs/DESIGN_SPEC.md §4.7.5, §7.2).
 * Handles `#id` and `/#id` links that point at the current page (skip link included):
 * preventDefault, update history, reveal the header, scroll (Lenis when registered, else native smooth/instant per
 * the profile) and move focus to the target's heading. The scroll offset comes only from
 * html { scroll-padding-top }: Lenis and native scrolling both subtract it, so targets get no scroll-margin.
 * Listens in the bubble phase, so a module that handles a link first (e.g. the mobile index closing its dialog)
 * runs before the jump, and a module that calls preventDefault() opts the link out.
 *
 * History comes before the scroll: the browser keeps the scroll position of the entry being left, so Back returns
 * to where the visitor was (and Forward to the section) only if that entry was written before the page moved.
 * On Back / Forward (popstate) the browser restores the entry's position; a Lenis jump still playing would
 * overwrite it on its next frame, so popstate stops it where it is (lenis.reset()) and Lenis follows the restore.
 * Like a jump, a traversal reveals the header.
 *
 * The header (modules/header.ts) stays shown from 'header:reveal' until the jump really ends: 'header:settled' is
 * dispatched by Lenis' onComplete, or by the native 'scrollend' of a native scroll (only for the latest jump).
 *
 * isAnchorFocus() is true only while focusTarget() moves focus: a jump focuses its target before the scroll gets
 * there, and motion/smooth-scroll.ts' focus backstop must leave that (still off-screen) focus alone.
 */
import type { ProfileStore } from './profile';
import { releaseNow } from './deferred';
import { getLenis, refreshScroll } from './scroll';

let store: ProfileStore | null = null;
let anchorFocus = false;

export function initAnchors(profile: ProfileStore): void {
  store = profile;
  document.addEventListener('click', onClick);
  addEventListener('popstate', () => {
    getLenis()?.reset();
    document.dispatchEvent(new CustomEvent('header:reveal'));   // a traversal between sections is a jump too
  });
  if (location.hash && !isRestoredNavigation()) alignInitialHash();
}

/** True only inside focusTarget()'s focus() call (focus and focusin events fire synchronously within it). */
export function isAnchorFocus(): boolean {
  return anchorFocus;
}

/** Counts jumps, so only the latest one reports its end ('header:settled'). */
let jumps = 0;

/**
 * Scrolls to the element with `id` and focuses it (see focusTarget). Returns false when no such element exists.
 * `history`: 'push' (link activation), 'replace', or 'none'; written before the scroll (see the file comment).
 * Focus moves at once (preventScroll), not when the scroll completes: Lenis' lerp tail would delay it by ~2 s,
 * and a wheel input during the jump would cancel its completion and strand focus on the link.
 */
export function jumpTo(id: string, history: 'push' | 'replace' | 'none' = 'push'): boolean {
  const target = document.getElementById(id);
  if (!target) return false;
  releaseNow();   // deferred blocks above the target must have their real heights before the scroll is computed (§8)
  const hash = `#${encodeURIComponent(id)}`;
  if (history === 'push' && location.hash !== hash) window.history.pushState(null, '', hash);
  else if (history !== 'none') window.history.replaceState(window.history.state, '', hash);
  document.dispatchEvent(new CustomEvent('header:reveal'));
  const jump = ++jumps;
  const settled = () => { if (jump === jumps) document.dispatchEvent(new CustomEvent('header:settled')); };
  const lenis = getLenis();
  if (lenis) {
    // Lenis computes the destination once, at the start. A height that changes while it scrolls (a deferred block
    // laid out, a reveal or a module mounting above the target) leaves it short, so the landing is measured again:
    // more than 8 px off the scroll-padding line, one instant correction finishes the jump.
    const land = () => {
      if (jump === jumps && Math.abs(offsetFromLanding(target)) > 8) lenis.scrollTo(target, { immediate: true, force: true });
      settled();
    };
    lenis.scrollTo(target, { force: true, onComplete: land });
  } else {
    // Without scrollend (older WebKit) the header's fallback timer ends the hold.
    if ('onscrollend' in window) addEventListener('scrollend', settled, { once: true, passive: true });
    // 'instant', not 'auto': 'auto' would defer to the computed scroll-behavior (smooth under full motion).
    target.scrollIntoView({ behavior: store?.get() === 'full' ? 'smooth' : 'instant', block: 'start' });
  }
  focusTarget(target);
  return true;
}

function onClick(event: MouseEvent): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (!(link instanceof HTMLAnchorElement) || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
  const url = new URL(link.href, location.href);
  if (!url.hash || url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search) return;
  const id = idFromHash(url.hash);
  if (!id || !document.getElementById(id)) return;   // unknown target: leave it to the browser
  event.preventDefault();
  jumpTo(id);
}

/** How far the target's top is from where a jump lands it: html's scroll-padding-top below the viewport's top. */
function offsetFromLanding(target: HTMLElement): number {
  const pad = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  return target.getBoundingClientRect().top - pad;
}

/** '#a%20b' -> 'a b'; null for an empty or malformed fragment. */
function idFromHash(hash: string): string | null {
  try { return decodeURIComponent(hash.slice(1)) || null; } catch { return null; }
}

/**
 * Focus target (§4.7.5): the heading named by the target's data-focus (an unnamed block such as #work, a generic
 * element ARIA may not name) or aria-labelledby (#about -> #about-title), else the target itself (#main). A visually
 * hidden heading (#top's sr-only #hero-title) would hold focus in an invisible 1 px box, so its section takes focus
 * instead (#top), which shows the indicator (§7.2).
 * Non-focusable elements get tabindex="-1". Returns the element that took focus.
 */
function focusTarget(target: HTMLElement): HTMLElement {
  const labelId = (target.dataset.focus ?? target.getAttribute('aria-labelledby'))?.trim().split(/\s+/)[0];
  const heading = labelId ? document.getElementById(labelId) : null;
  const el = heading && !isVisuallyHidden(heading) ? heading : target;
  if (!el.hasAttribute('tabindex') && el.tabIndex < 0) el.setAttribute('tabindex', '-1');
  anchorFocus = true;
  try { el.focus({ preventScroll: true }); } finally { anchorFocus = false; }
  return el;
}

/** The .visually-hidden utility, or any box of 1 px or less (another sr-only pattern). */
function isVisuallyHidden(el: HTMLElement): boolean {
  if (el.classList.contains('visually-hidden')) return true;
  const r = el.getBoundingClientRect();
  return r.width <= 1 || r.height <= 1;
}

/**
 * True for a reload or a history traversal that re-ran the page (no bfcache): the browser restores the visitor's
 * previous scroll position there, which must not be replaced by the hash target.
 */
function isRestoredNavigation(): boolean {
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === 'reload' || nav?.type === 'back_forward';
}

/** Visitor input that ends the landing's automatic scroll and focus handling. */
const INPUTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

/**
 * Landing with a hash (first navigations only, see isRestoredNavigation): the browser jumped before fonts and
 * late layout settled. Once fonts are ready, refresh scroll measurements and re-align instantly, unless the
 * visitor has started scrolling in the meantime; then focus the target and keep it there (holdInitialFocus).
 */
function alignInitialHash(): void {
  let moved = false;
  const stop = () => { moved = true; };
  for (const type of INPUTS) addEventListener(type, stop, { once: true, passive: true, capture: true });
  void document.fonts.ready.then(() => {
    for (const type of INPUTS) removeEventListener(type, stop, { capture: true });
    if (moved) return;
    const id = idFromHash(location.hash);
    const target = id ? document.getElementById(id) : null;
    if (!target) return;
    releaseNow();
    refreshScroll();
    target.scrollIntoView({ behavior: 'instant', block: 'start' });
    // The re-align (and the browser's own fragment scroll before it) is a jump too: show the header and hold it
    // through the layout that settles after it (header.ts also holds from its mount when the URL has a hash).
    document.dispatchEvent(new CustomEvent('header:reveal'));
    holdInitialFocus(target, focusTarget(target));
  });
}

/** How long after the load event the landing focus is guarded. */
const HOLD_MS = 1000;

/**
 * Chromium runs the fragment's own focus step (ElementFragmentAnchor::ApplyFocusIfNeeded) at a rendering update
 * once render-blocking resources have loaded, and that can come after alignInitialHash() focused the heading: the
 * hash target is a section without tabindex, so the step clears focus to <body> (a focusout with no relatedTarget
 * and no script on the stack). So check on every frame, through the load event and until HOLD_MS after it: while
 * focus sits on <body> and the visitor has neither scrolled nor moved focus, put it back on `el` (no scrolling).
 */
function holdInitialFocus(target: HTMLElement, el: HTMLElement): void {
  let held = true;
  let until = Infinity;
  for (const type of INPUTS) addEventListener(type, () => { held = false; }, { once: true, passive: true, capture: true });
  const start = () => { until = performance.now() + HOLD_MS; };
  if (document.readyState === 'complete') start();
  else addEventListener('load', start, { once: true });
  const tick = (now: number) => {
    const active = document.activeElement;
    if (!held || now > until || (active && active !== document.body && active !== el)) return;   // focus moved on: theirs wins
    if (active !== el && el.isConnected) focusTarget(target);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
