/**
 * The shared one-shot reveal observer (docs/DESIGN_SPEC.md §4.8): ONE IntersectionObserver per matchMedia run,
 * "top 85%" semantics, replacing ScrollTrigger.batch (which would create one trigger per target).
 *
 * - kit.onEnter(el, fn) registers a one-shot callback; it fires once, then the element is unobserved.
 * - Elements entering in the same observer callback are staggered by --stagger-item (60 ms), max 6 steps.
 * - The root margin extends far above the viewport, so an element that a fast jump (End key, anchor, scrollbar
 *   drag) carried from below the fold straight past the top still fires on the next callback.
 * - Content near the very end of the page may never reach the 85% line, so reaching the page end also fires
 *   every pending element that is on screen. Nothing hidden by a from-state can stay hidden.
 * - Focus never waits for scroll (§7.5, WCAG 2.4.7): keyboard focus scrolls its target only just into view, often
 *   into the bottom 15% where the observer never fires. A capture-phase focusin fires, at once, every pending
 *   target that contains the focused element, then the pending targets before it in its section (content the
 *   focus has passed). motion.css shows a focused from-state element even before this runs.
 */
import type { Safe } from './registry';

const MAX_STEPS = 6;
const DEFAULT_STAGGER = 0.06;
/** Bottom inset = "top 85%"; the top margin reaches any realistic page length above the viewport. */
const ROOT_MARGIN = '100000px 0px -15% 0px';
/** Tolerance for "the page is scrolled to its end". */
const END_SLACK = 2;
/** The focus sweep's scope: a section of the page (SectionShell renders <section data-motion-section>). */
const SECTION = 'section, [data-motion-section]';

export interface RevealObserver {
  onEnter(el: Element, fn: (delay: number) => void): void;
  disconnect: () => void;
}

/** Elements revealed (or seen in their final state) during this page view: never hidden again by a later run. */
const revealed = new WeakSet<Element>();

export function isBelowFold(el: Element): boolean {
  if (revealed.has(el)) return false;
  const below = el.getBoundingClientRect().top > innerHeight;
  if (!below) revealed.add(el);
  return below;
}

export function createObserver(safe: Safe): RevealObserver {
  const pending = new Map<Element, Array<(delay: number) => void>>();
  const step = readStagger();

  /** Fires `targets` in order: `stagger` steps them 60 ms apart (max 6 steps), otherwise all start at once. */
  const fire = (targets: Element[], stagger = true) => {
    targets.forEach((el, i) => {
      const fns = pending.get(el);
      if (!fns) return;
      pending.delete(el);
      io.unobserve(el);
      revealed.add(el);
      const delay = stagger ? Math.min(i, MAX_STEPS - 1) * step : 0;
      for (const fn of fns) fn(delay);
    });
  };

  const io = new IntersectionObserver(safe((entries: IntersectionObserverEntry[]) => {
    const entering = entries
      .filter((entry) => entry.isIntersecting && pending.has(entry.target))
      .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left)
      .map((entry) => entry.target);
    fire(entering);
  }), { rootMargin: ROOT_MARGIN, threshold: 0 });

  // The page-end sweep reads scrollY, the page height and rects. It runs from a ResizeObserver callback, after the
  // frame's layout, so it never forces one (an animation frame would read after the GSAP ticker's writes, §8 read
  // before write). Scroll and resize only re-arm the observer: unobserve() + observe() queues a fresh observation,
  // which reports after the next layout (observe() alone is a no-op on an element already observed). The reveals it
  // fires start in the next frame, so no later ResizeObserver callback of this frame reads layout they dirtied.
  const sweepEnd = safe(() => {
    const doc = document.documentElement;
    if (pending.size === 0 || scrollY + innerHeight < doc.scrollHeight - END_SLACK) return;
    const visible = [...pending.keys()]
      .map((el) => ({ el, rect: el.getBoundingClientRect() }))
      .filter(({ rect }) => rect.top < innerHeight && (rect.width > 0 || rect.height > 0))
      .sort((a, b) => a.rect.top - b.rect.top)
      .map(({ el }) => el);
    if (visible.length) requestAnimationFrame(safe(() => { fire(visible); }));   // writes in the next frame
  });
  const sweeper = new ResizeObserver(() => { sweepEnd(); });
  const onScroll = () => {
    if (pending.size === 0) return;
    sweeper.unobserve(document.body);
    sweeper.observe(document.body);
  };

  // Focus: tree reads only (contains, document order), no layout, so it is safe inside any event. The reveal that
  // holds the focused element starts with no delay; the section's earlier pending reveals follow, staggered.
  const onFocus = safe((event: FocusEvent) => {
    const target = event.target;
    if (pending.size === 0 || !(target instanceof Element)) return;
    const section = target.closest(SECTION);
    const own: Element[] = [];
    const before: Element[] = [];
    for (const el of pending.keys()) {
      if (el.contains(target)) own.push(el);
      else if (section?.contains(el) && el.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING) before.push(el);
    }
    if (own.length) fire(own, false);
    if (before.length) fire(before.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)));
  });

  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll, { passive: true });
  document.addEventListener('focusin', onFocus, { capture: true });

  return {
    onEnter(el, fn) {
      const fns = pending.get(el);
      if (fns) { fns.push(fn); return; }
      pending.set(el, [fn]);
      io.observe(el);
      onScroll();   // already at the page end (short page, or restored scroll position)
    },
    disconnect: () => {
      io.disconnect();
      pending.clear();
      sweeper.disconnect();
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onScroll);
      document.removeEventListener('focusin', onFocus, { capture: true });
    },
  };
}

/** --stagger-item in seconds (tokens.css), so the CSS token stays the single source. */
function readStagger(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--stagger-item').trim();
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) return DEFAULT_STAGGER;
  return raw.endsWith('ms') ? value / 1000 : value;
}
