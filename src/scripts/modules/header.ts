/**
 * Header behaviour (docs/DESIGN_SPEC.md §6.1), mounted eagerly on <header data-module="header">.
 *
 * One passive scroll listener drives every scroll-driven write (read after layout, written in the next frame; below):
 * - html.at-top while scrollY < 24 (the head script adds it before paint; re-checked after the first layout for a
 *   restored scroll);
 * - the progress beam: only where CSS scroll() timelines are missing, as a transform on .hdr__progress itself
 *   (never an inherited property on <html>); plus the document 'progress' event (detail 0-1) for the hero readout;
 * - auto-hide: past 400 px a > 8 px scroll down hides the header, a > 8 px scroll up shows it. It is also shown on
 *   'header:reveal' (anchors, skip link, a deep-link landing), at the page end and while a fine pointer is in the
 *   top 24 px. :focus-within shows it in CSS. Under reduced motion too (a header that never hides takes a large
 *   share of a zoomed-in screen): motion.css cuts the transition to about 0 there, so it hides and shows at once.
 *   Below 360 px of height the header is absolute instead (Header.astro) and scrolls away with the page top.
 *   A reveal holds the header shown until its jump really ends: core/anchors.ts dispatches 'header:settled' from
 *   Lenis' onComplete or the native scrollend. Lenis' tail and a slow first frame leave gaps of a few hundred ms
 *   between scroll events, so a timer only backs that up (SETTLE without scroll events: a jump that never reports
 *   its end). A wheel or a touch also ends it: the visitor took over. The hold then ends with auto-hide
 *   re-anchored at the fresh scrollY, so only a later scroll down hides the header. A landing on a URL with a hash holds from mount too: the landing's
 *   own reveal (anchors.ts, after fonts are ready) may come before this module mounts.
 * Two IntersectionObservers:
 * - the logotype draft -> compiled handover on #top (home variant only; with no #top it compiles at once);
 * - the current section: rootMargin -45% 0 -50% over the targets of the same-page section links that exist,
 *   setting aria-current="true" on every matching link (header and index sheet) and sliding the 6 px marker.
 * Layout is read only in ResizeObserver callbacks, which run after the frame's layout, so nothing is forced (§8, read
 * before write). scrollY is such a read: anywhere else in a frame it would lay out whatever the frame wrote before it
 * (the GSAP ticker's --scrub and transforms) or style that is animating (the masthead compile, a --spec transition).
 * So the scroll and resize listeners only re-arm the page-size observer, whose callback reads scrollY and the page
 * height; the writes follow in a rAF (update), which pointer changes also use, with the cached values.
 * The logotype observer, which reads scroll-padding-top (layout-dependent in Chrome), and the current-section
 * fallback, which reads section rects, also run from ResizeObserver callbacks.
 */
import type { ModuleMount } from '../core/modules';

const TOP_ZONE = 24;        // px: html.at-top below this scrollY; also the pointer reveal zone
const HIDE_AFTER = 400;     // px scrolled before auto-hide may engage
const DELTA = 8;            // px of travel that counts as a direction change
const END_SLACK = 2;        // px: "at the page end"
const SETTLE = 1200;        // ms without scroll events that ends a reveal hold (fallback for 'header:settled')
const READING_LINE = .45;   // the spy band's top edge, as a fraction of the viewport (rootMargin -45%)
const DRAFT = 'logotype__txt--draft';
/** Where html's scroll-padding-top steps: --header-h (64 px, 72 from 1024 px wide, tokens.css), its gap (8 px on
 *  landscape phones, base.css) and an absolute header below 360 px of height (16 px, Header.astro / base.css). */
const ANCHOR_LINE_STEPS = ['(min-width: 1024px)', '(max-height: 480px)', '(max-height: 360px)'];

/** Applies a class change with transitions suppressed for a frame (first states must not animate). */
function instantly(el: HTMLElement, write: () => void): void {
  el.classList.add('is-instant');
  write();
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('is-instant')));
}

const mountHeader: ModuleMount = (root, env) => {
  const html = document.documentElement;
  const controller = new AbortController();
  const { signal } = controller;
  const cleanups: Array<() => void> = [() => controller.abort()];
  const listen = { passive: true, signal } as const;

  // ---------------------------------------------------------------- current section
  const links = [...root.querySelectorAll<HTMLAnchorElement>('a[data-nav]')];
  const barLinks = links.filter((a) => !a.closest('dialog'));
  const marker = root.querySelector<HTMLElement>('[data-hdr-marker]');
  const ids = new Set(links.filter((a) => a.getAttribute('href')?.startsWith('#')).map((a) => a.dataset.nav ?? ''));
  const sections = [...ids].map((id) => document.getElementById(id)).filter((el): el is HTMLElement => el !== null);
  const inBand = new Set<string>();
  let offsets = new Map<string, number>();
  let current: string | null = null;
  let atEnd = false;

  const placeMarker = (instant: boolean) => {
    if (!marker) return;
    const x = current === null ? undefined : offsets.get(current);
    if (x === undefined) { marker.classList.remove('is-on'); return; }
    const write = () => { marker.style.transform = `translateX(${x}px)`; };
    if (instant || !marker.classList.contains('is-on')) instantly(marker, write);   // first appearance: in place
    else write();
    marker.classList.add('is-on');
  };

  const setCurrent = (id: string | null) => {
    if (id === current) return;
    current = id;
    for (const a of links) {
      if (a.dataset.nav === id) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    }
    placeMarker(false);
  };

  /** resolve()'s answer, applied (written) by the next update(). */
  let wanted: string | null | undefined;
  /**
   * The section inside the band; at the page end the last section; otherwise (hero, footer, gaps, fast jumps
   * that crossed the band without stopping) the last section whose top has passed the reading line, or none.
   * Reads only: the answer is written by the next update() frame.
   */
  const resolve = () => {
    const last = sections[sections.length - 1];
    let next: string | null = null;
    if (atEnd && last && last.getBoundingClientRect().top < innerHeight) {
      next = last.id;
    } else {
      for (const el of sections) if (inBand.has(el.id)) next = el.id;
      if (next === null) {
        const line = innerHeight * READING_LINE;
        for (const el of sections) if (el.getBoundingClientRect().top <= line) next = el.id;
      }
    }
    wanted = next;
    schedule();
  };
  // resolve() reads section rects. An IntersectionObserver callback or a rAF runs outside the frame's layout, where
  // that read forces a style and layout update of whatever is animating (the masthead compile, the hero scrub), so
  // resolve() runs from a ResizeObserver callback, right after the next layout. unobserve() + observe() queues a
  // fresh observation (observe() alone is a no-op on an element already observed).
  const resolver = new ResizeObserver(() => resolve());
  const requestResolve = () => {
    resolver.unobserve(root);
    resolver.observe(root);
  };
  cleanups.push(() => resolver.disconnect());

  if (sections.length) {
    const spy = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) inBand.add(entry.target.id);
        else inBand.delete(entry.target.id);
      }
      requestResolve();
    }, { rootMargin: '-45% 0px -50% 0px' });
    for (const el of sections) spy.observe(el);
    cleanups.push(() => spy.disconnect());

    // Marker offsets: read after layout (fonts swapping in, resizes, the 1024 breakpoint). The list's box doesn't
    // follow its text (Header.astro), so the links are observed too: a font swap resizes them, not the list.
    const list = marker?.parentElement;
    if (list) {
      const linkObserver = new ResizeObserver(() => {
        const next = new Map<string, number>();
        for (const a of barLinks) if (a.offsetParent) next.set(a.dataset.nav ?? '', a.offsetLeft);
        offsets = next;
        placeMarker(true);
      });
      linkObserver.observe(list);
      for (const a of barLinks) linkObserver.observe(a);
      cleanups.push(() => linkObserver.disconnect());
    }
  }

  // ---------------------------------------------------------------- scroll state
  const beam = root.querySelector<HTMLElement>('[data-hdr-progress]');
  const nativeTimeline = typeof CSS !== 'undefined' && CSS.supports('animation-timeline: scroll()');
  let y = 0;                  // scrollY, read after layout (measure)
  let measured = false;
  let anchor = y;             // highest point while shown, lowest while hidden
  let hidden = false;
  let atTop = html.classList.contains('at-top');
  let progress = -1;
  let max = 0;                // scrollHeight - innerHeight, measured after layout
  let hold = false;           // a header:reveal jump is still scrolling
  let reanchor = false;       // a hold just ended: the next measure anchors auto-hide at the fresh scrollY
  let pointerTop = false;     // a fine pointer rests in the top zone
  let holdTimer = 0;
  let frame = 0;
  /** Work that needs fresh layout, run once from the first page-size callback (see measure). */
  const afterFirstLayout: Array<() => void> = [];

  const setHidden = (next: boolean) => {
    if (next === hidden) return;
    hidden = next;
    root.classList.toggle('is-hidden', next);
  };

  const autoHide = () => {
    // A reveal still scrolling, the page end or a pointer at the top: shown, measured from here.
    if (hold || atEnd || pointerTop) {
      setHidden(false);
      anchor = y;
    } else if (hidden) {
      if (y > anchor) anchor = y;
      else if (anchor - y > DELTA) { setHidden(false); anchor = y; }
    } else if (y < anchor) {
      anchor = y;
    } else if (y - anchor > DELTA && y > HIDE_AFTER) {
      setHidden(true);
      anchor = y;
    }
  };

  const update = () => {
    frame = 0;
    if (wanted !== undefined) {
      setCurrent(wanted);
      wanted = undefined;
    }
    const end = max > 0 && y >= max - END_SLACK;
    if (end !== atEnd) {
      atEnd = end;
      if (sections.length) requestResolve();
    }
    const top = y < TOP_ZONE;
    if (top !== atTop) {
      atTop = top;
      html.classList.toggle('at-top', top);
    }
    const p = max > 0 ? Math.round(Math.min(1, y / max) * 1000) / 1000 : 0;
    if (p !== progress) {
      progress = p;
      if (!nativeTimeline && beam) beam.style.transform = `scaleX(${p})`;
      document.dispatchEvent(new CustomEvent('progress', { detail: p }));
    }
    autoHide();
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };

  // Ends a hold. scrollY is read only after layout (measure), so the re-anchor waits for the next measure.
  const release = () => {
    clearTimeout(holdTimer);
    if (!hold) return;
    hold = false;
    reanchor = true;
    remeasure();
  };
  const extendHold = () => {
    clearTimeout(holdTimer);
    holdTimer = window.setTimeout(release, SETTLE);
  };

  // The page-size ResizeObserver callback, after the frame's layout: reads the page height and scrollY; the writes
  // follow in the next frame (update), so no later ResizeObserver callback of this frame (hero.ts) reads dirty
  // layout. Its first run is the initial measure (a restored or hash-jumped page is already scrolled).
  const measure = () => {
    max = Math.max(0, html.scrollHeight - innerHeight);
    y = Math.max(0, scrollY);
    if (!measured) {
      measured = true;
      anchor = y;
      for (const fn of afterFirstLayout.splice(0)) fn();
    }
    if (reanchor) {
      reanchor = false;
      anchor = y;
    }
    schedule();
  };
  const bodyObserver = new ResizeObserver(measure);
  bodyObserver.observe(document.body);
  /** Queues measure() for after this frame's layout: unobserve() + observe() makes a fresh observation, which reports
   *  at once (observe() alone is a no-op on an element already observed). Also covers innerHeight-only resizes. */
  const remeasure = () => {
    bodyObserver.unobserve(document.body);
    bodyObserver.observe(document.body);
  };
  addEventListener('scroll', () => {
    if (hold) extendHold();
    remeasure();
  }, listen);
  addEventListener('resize', remeasure, listen);
  cleanups.push(() => { bodyObserver.disconnect(); cancelAnimationFrame(frame); clearTimeout(holdTimer); });

  // Anchors and the skip link reveal the header and keep it shown until their scroll settles.
  const reveal = () => {
    hold = true;
    reanchor = false;
    setHidden(false);
    anchor = y;
    extendHold();
  };
  document.addEventListener('header:reveal', reveal, { signal });
  document.addEventListener('header:settled', release, { signal });
  // The visitor's own scrolling takes over from a jump: a wheel or a touch ends the hold at once.
  for (const type of ['wheel', 'touchstart'] as const) addEventListener(type, () => { if (hold) release(); }, listen);
  if (location.hash) reveal();   // a deep-link landing (see the file comment)

  if (env.finePointer) {
    document.addEventListener('pointermove', (event) => {
      const next = event.pointerType === 'mouse' && event.clientY <= TOP_ZONE;
      if (next === pointerTop) return;
      pointerTop = next;
      if (next) schedule();
    }, listen);
    html.addEventListener('mouseleave', () => { pointerTop = false; }, listen);
  }

  // ---------------------------------------------------------------- logotype handover (home only)
  const logo = root.querySelector<HTMLElement>('[data-logotype-draft]');
  if (logo) {
    const hero = document.getElementById('top');
    if (!hero) {
      logo.classList.remove(DRAFT);           // no hero on this page: compiled, never stuck in draft
    } else {
      // Out of view = above the anchor line (html scroll-padding-top: the header plus its 24 px gap), with 2 px of
      // slack: a jump to #about lands that section's top on the line, leaving only the empty gap of the hero
      // showing, and the logotype must compile there (About is current). Chrome lays the page out to answer
      // scroll-padding-top, so it is read after layout: in the first page-size callback (not in this mount task),
      // and again where it steps (ANCHOR_LINE_STEPS).
      let first = true;
      let io: IntersectionObserver | null = null;
      const observe = () => {
        io?.disconnect();
        const line = (parseFloat(getComputedStyle(html).scrollPaddingTop) || 0) + 2;
        io = new IntersectionObserver((entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          const write = () => logo.classList.toggle(DRAFT, entry.isIntersecting);
          if (first) { first = false; instantly(logo, write); } else write();
        }, { rootMargin: `-${line}px 0px 0px 0px` });
        io.observe(hero);
      };
      afterFirstLayout.push(observe);
      for (const query of ANCHOR_LINE_STEPS) matchMedia(query).addEventListener('change', observe, { signal });
      cleanups.push(() => io?.disconnect());
    }
  }

  return () => { for (const cleanup of cleanups.splice(0)) cleanup(); };
};

export default mountHeader;
