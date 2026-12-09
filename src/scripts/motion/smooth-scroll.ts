/**
 * Lenis smooth wheel scrolling (docs/DESIGN_SPEC.md §4.7.1 tier 2b, §4.8). Started by motion/index.ts only for a
 * fine pointer with capability not low, under full motion. Lenis scrolls the window, so ScrollTrigger needs no
 * scrollerProxy: Lenis is driven by the GSAP ticker and feeds ScrollTrigger.update.
 * Anchors are left to core/anchors.ts (anchors: false), which moves focus and honours scroll-padding-top.
 *
 * Keyboard scrolling always wins at once: while Lenis plays a smoothing tail (after a wheel gesture, about 1.5 s at
 * this lerp) it rewrites the scroll position every frame, which would swallow the browser's own Space, Page Up/Down,
 * Home, End and arrow-key scrolling. A scroll key that nothing else handled stops the tail where it is
 * (lenis.reset()) before the browser's default action runs; Lenis then follows that native scroll.
 *
 * Focus follows the same rule (§4.8, WCAG 2.4.7/2.4.11): Tab and Shift+Tab stop any Lenis scroll (a wheel tail or
 * an anchor jump) before the browser moves focus, so its scroll-into-view of the new focus isn't overwritten on the
 * next frame. A capture-phase focusin backstop covers focus moved any other way while Lenis animates (a widget
 * that handles Tab itself, a script): a focused element outside the visible band (under the fixed header, or
 * below the viewport) stops Lenis and is scrolled into view natively; one the browser has already scrolled in
 * (focus() without preventScroll scrolls before focusin fires) stops Lenis where the browser put the page.
 * core/anchors.ts' own jump focus is exempt (isAnchorFocus()): the jump focuses its heading before the scroll
 * arrives, by design.
 *
 * lenis/dist/lenis.css is loaded as a string (?inline) and mounted as a <style> only while Lenis runs: a plain
 * CSS import from this lazy chunk becomes a preloaded stylesheet that the build (inlineStylesheets: 'always')
 * never emits, so it would 404 and block Lenis.
 */
import type { gsap as Gsap } from 'gsap';
import type { ScrollTrigger } from 'gsap/ScrollTrigger';
import { isAnchorFocus } from '../core/anchors';
import { devWarn } from '../core/env';
import { registerScroller } from '../core/scroll';

/** Keys whose default action scrolls the page. */
const SCROLL_KEYS = new Set([' ', 'PageDown', 'PageUp', 'End', 'Home', 'ArrowDown', 'ArrowUp']);
const EDITABLE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** True when `el` sits in a fixed box or an open dialog (the header, the index sheet): page scrolling never
 *  moves it. (A sticky box does leave the viewport with its section, so it is not pinned.) */
function pinned(el: Element): boolean {
  for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) {
    if (node instanceof HTMLDialogElement && node.open) return true;
    if (getComputedStyle(node).position === 'fixed') return true;
  }
  return false;
}

/** True when `el` is outside the band between the fixed header's bottom edge and the viewport's bottom edge. */
function outOfView(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;   // display: contents or not rendered: nothing to bring in
  const header = document.querySelector('body > header');
  const top = Math.max(0, header ? header.getBoundingClientRect().bottom : 0);
  const bottom = innerHeight;
  if (r.bottom <= top || r.top >= bottom) return true;           // entirely off the band
  return r.height <= bottom - top && (r.top < top || r.bottom > bottom);   // a box that fits, cut by an edge
}

/** Starts Lenis and returns its cleanup synchronously. If the cleanup runs while the chunk is still loading
 *  (Motion toggle pressed meanwhile), no instance is ever created. The GSAP core and ScrollTrigger are passed in by
 *  motion/index.ts, which has already loaded both: a static import of either here would make Vite preload its chunk
 *  a second time with this one (WebKit then warns that the preload went unused, and fetches the chunk twice). */
export function startSmoothScroll(gsap: typeof Gsap, scrollTrigger: typeof ScrollTrigger): () => void {
  let disposed = false;
  let stop: (() => void) | null = null;

  void Promise.all([import('lenis'), import('lenis/dist/lenis.css?inline')]).then(
    ([{ default: Lenis }, { default: css }]) => {
      if (disposed) return;
      const style = document.createElement('style');
      style.textContent = css;
      document.head.append(style);
      const lenis = new Lenis({
        lerp: 0.085,
        wheelMultiplier: 0.9,
        smoothWheel: true,
        syncTouch: false,
        anchors: false,
        autoRaf: false,
        stopInertiaOnNavigate: true,
        prevent: (node) => node.closest?.('[data-lenis-prevent]') != null,
      });
      const tick = (time: number) => { lenis.raf(time * 1000); };
      const offScroll = lenis.on('scroll', scrollTrigger.update);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
      const unregister = registerScroller({ lenis });
      // Bubble phase: widgets that use these keys (the demo stage, the dialog) have already prevented them.
      const onKey = (event: KeyboardEvent) => {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
        // Tab, Shift+Tab: the browser is about to move focus and scroll it into view; nothing may overwrite that.
        if (event.key === 'Tab') { if (lenis.isScrolling) lenis.reset(); return; }
        if (!SCROLL_KEYS.has(event.key) || lenis.isScrolling !== 'smooth') return;
        if (event.target instanceof Element && event.target.closest(EDITABLE)) return;
        lenis.reset();
      };
      // Capture phase, so it runs before any handler that could move focus again.
      const onFocusIn = (event: FocusEvent) => {
        const el = event.target;
        if (!lenis.isScrolling || isAnchorFocus() || !(el instanceof Element) || el === document.body) return;
        if (pinned(el)) return;
        if (outOfView(el)) {
          lenis.reset();
          el.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'nearest' });
        } else if (Math.abs(lenis.actualScroll - lenis.animatedScroll) > 1) {
          // focus() without preventScroll: the browser has already scrolled the element in (before focusin); Lenis
          // would put its own position back on the next frame.
          lenis.reset();
        }
      };
      addEventListener('keydown', onKey);
      document.addEventListener('focusin', onFocusIn, true);
      stop = () => {
        removeEventListener('keydown', onKey);
        document.removeEventListener('focusin', onFocusIn, true);
        unregister();
        offScroll();
        gsap.ticker.remove(tick);
        gsap.ticker.lagSmoothing(500, 33);
        lenis.destroy();
        style.remove();
      };
    },
    (error: unknown) => devWarn('[motion] Lenis failed to load:', error),
  );

  return () => {
    disposed = true;
    stop?.();
    stop = null;
  };
}
