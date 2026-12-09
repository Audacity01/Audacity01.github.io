/**
 * Hero module, eager (docs/DESIGN_SPEC.md §6.2.4, §6.2.5, §6.2.7). Root: section#top.
 *
 * 1. html.mast-done: the masthead has settled (enables the scroll decompile, the inspector and the baseline beam).
 *    Set exactly once, on whichever comes first:
 *    - animationend of the character that finishes compiling last, whichever that is (the scan light reaches the
 *      characters at times that depend on the layout, Masthead.astro): the one that leaves no character compiling;
 *    - once, right after the first layout following mount (the first page-size ResizeObserver callback), when
 *      html.mast-compile is set: characters whose compile already ended (before this module listened) stop counting,
 *      and if that leaves none, the compile is over (where the animations can't be read: >= 1800 ms after
 *      navigation). Later <html> class changes never re-run this test, so they can't cut a late-starting compile
 *      short. It runs there, not in the mount task, because reading the animation state flushes style (and layout)
 *      while the compile is animating;
 *    - at mount under reduced motion (no compile, no failsafe: no animationend would ever fire);
 *    - html.mast-skip, at mount or later (the head script's 'mast:settled' event, or a MutationObserver on
 *      <html class> when the event fired before mount);
 *    - a profile change to 'reduce';
 *    - animationend of the CSS failsafe (2.5 s);
 *    - a last-resort timer at 2.6 s after navigation start.
 * 2. html.hurry when the visitor scrolls past 40 px before mast-done (CSS shortens the compile to 200 ms).
 * 3. The SCROLL nnn% readout (page scroll progress, only while the hero is on screen) and the scroll cue, retired
 *    once the page has scrolled 40 px. scrollY is read only in a ResizeObserver callback, after the frame's layout:
 *    the scroll and resize listeners re-arm it (anywhere else a read would force the layout of what the frame wrote
 *    or of the compile's animating style, §8).
 * 4. Type specs: aria-pressed and .is-spec on .hero__grid, plus the line readout. A tap on the masthead (touch or
 *    pen) presses it too. Activation is ignored while the button is still aria-disabled. Each change dispatches
 *    'hero:spec' on .hero__grid (SPEC_EVENT): hero.motion.ts suspends the scroll scrub while pressed (§6.2.7).
 * 5. The inspector (fine pointer): imported on the first mouse move over .hero__grid after mast-done, and mounted
 *    with the pointer's last position over the grid (tracked while the chunk loads too), so a pointer that came to
 *    rest on a letter gets its lens and chip at once, without another move.
 */
import { devWarn } from '../core/env';
import type { ModuleMount } from '../core/modules';

const html = document.documentElement;
const DONE = 'mast-done';
const HURRY = 'hurry';
/** On the section root once the page has scrolled 40 px: the scroll cue retires (CoverLines.astro). */
const SCROLLED = 'is-scrolled';
/** The compile is over by ~1800 ms after navigation: 600 ms font race + the last character's start (when the scan
 *  light reaches it, under 600 ms) + its 600 ms. */
const COMPILE_OVER_MS = 1800;
/** No character can have finished compiling before this, even if the compile started at navigation start: each
 *  one takes 600 ms. */
const COMPILE_MIN_MS = 600;
/** Last resort, just after the CSS failsafe (2.5 s). */
const LAST_RESORT_MS = 2600;
const HURRY_PX = 40;
/** The pointer's position over the grid, for the inspector's first frame. */
const POINTER = ['pointerover', 'pointermove'] as const;
/** --spec eases for --dur-base (400 ms) when Type specs is pressed; the class goes a little later. */
const SPEC_TWEEN_MS = 450;
/** Dispatched on .hero__grid after every Type specs change (.is-spec already updated). */
export const SPEC_EVENT = 'hero:spec';

/** Axes of the two masthead states (§3.2.6): compiled wght 800 / wdth = step; proof wght 200 / wdth 75. */
const WGHT_FINAL = 800;
const WGHT_PROOF = 200;
const WDTH_PROOF = 75;

export interface LineMetrics { wfinal: number; px: number }

/** The current width step and VAIBHAV's rendered size (a style read: call it outside write-heavy frames). */
export function readLine(grid: HTMLElement): LineMetrics {
  const line = grid.querySelector<HTMLElement>('.mast-line--1');
  const txt = line?.querySelector<HTMLElement>('.txt');
  if (!line || !txt) return { wfinal: 125, px: 0 };
  return {
    wfinal: Number.parseFloat(getComputedStyle(line).getPropertyValue('--wfinal')) || 125,
    px: Number.parseFloat(getComputedStyle(txt).fontSize) || 0,
  };
}

/** Writes the line readout (`wdth 98.4 · wght 482 · 255px`) for decompile amount k (0 compiled, 1 spec). */
export function writeReadout(el: HTMLElement | null, k: number, { wfinal, px }: LineMetrics): void {
  const template = el?.dataset.heroReadout;
  if (!el || !template) return;
  const text = template
    .replace('{wdth}', (wfinal - (wfinal - WDTH_PROOF) * k).toFixed(1))
    .replace('{wght}', String(Math.round(WGHT_FINAL - (WGHT_FINAL - WGHT_PROOF) * k)))
    .replace('{px}', String(Math.round(px)));
  if (el.textContent !== text) el.textContent = text;
}

const hero: ModuleMount = (root, env) => {
  const grid = root.querySelector<HTMLElement>('.hero__grid');
  if (!grid) return;
  const ac = new AbortController();
  const { signal } = ac;
  env.signal.addEventListener('abort', () => ac.abort(), { once: true });
  const passive = { signal, passive: true } as const;
  const cleanups: Array<() => void> = [];

  // ---- 1. html.mast-done -------------------------------------------------------------------------------
  const chars = [...grid.querySelectorAll<HTMLElement>('.ch')];
  /** Characters still compiling: each mast-compile animationend takes one out, and the last one out settles. */
  const compiling = new Set<EventTarget>(chars);
  let done = html.classList.contains(DONE);
  let observer: MutationObserver | null = null;
  let lastResort = 0;

  const settle = () => {
    if (done) return;
    done = true;
    html.classList.add(DONE);
    html.classList.remove(HURRY);
    observer?.disconnect();
    observer = null;
    clearTimeout(lastResort);
  };
  /** No compile will run (or end): reduced motion, or the head script chose the final state. */
  const check = () => {
    if (!done && (env.profile.get() === 'reduce' || html.classList.contains('mast-skip'))) settle();
  };
  /** Once, after the first layout following mount: which characters finished compiling before this module listened
   *  (their animationend fired before mount)? They stop counting, and none left means the compile has ended. The
   *  characters' own animations answer that exactly; the 1800 ms rule is the fallback when they can't be read. A
   *  compile that is still running (started late on a busy main thread) is left to finish: its last animationend,
   *  or the last-resort timer, settles it. */
  const compileOver = () => {
    // Before the first character could end, skip the read altogether.
    if (performance.now() < COMPILE_MIN_MS) return false;
    for (const ch of chars) {
      const run = ch.getAnimations().find((a) => (a as CSSAnimation).animationName === 'mast-compile');
      if (!run) return performance.now() >= COMPILE_OVER_MS;
      if (run.playState === 'finished') compiling.delete(ch);
    }
    return !compiling.size;
  };

  check();
  let compileChecked = false;   // the compileOver() test, run by the first page-size callback (section 3)
  const checkCompile = () => {
    if (compileChecked) return;
    compileChecked = true;
    if (!done && html.classList.contains('mast-compile') && compileOver()) settle();
  };
  if (!done) {
    document.addEventListener('mast:settled', check, { signal });
    observer = new MutationObserver(check);
    observer.observe(html, { attributes: true, attributeFilter: ['class'] });
    grid.addEventListener('animationend', (event) => {
      if (event.animationName === 'mast-failsafe' || (event.animationName === 'mast-compile' && compiling.delete(event.target!) && !compiling.size)) settle();
    }, { signal });
    lastResort = window.setTimeout(settle, Math.max(0, LAST_RESORT_MS - performance.now()));
  }
  const unsubscribe = env.profile.subscribe((profile) => { if (profile === 'reduce') settle(); });

  // ---- 2 + 3. Early scroll, SCROLL readout, scroll cue ---------------------------------------------------
  const scrollOut = root.querySelector<HTMLElement>('[data-hero-scroll]');
  let maxScroll = 0;            // 0 until the first ResizeObserver callback measures the page
  let lastPct = -1;
  let heroOnScreen = true;
  let y = -1;                   // scrollY, read after layout (pageSize); -1 until the first callback
  /** Writes only, from the cached scroll position. */
  const write = () => {
    if (y < 0) return;
    if (y > HURRY_PX) {
      if (!done) html.classList.add(HURRY);
      root.classList.add(SCROLLED);
    }
    if (!scrollOut || !heroOnScreen || maxScroll <= 0) return;
    const pct = Math.min(100, Math.max(0, Math.round((y / maxScroll) * 100)));
    if (pct === lastPct) return;
    lastPct = pct;
    scrollOut.textContent = String(pct).padStart(3, '0');
  };
  // After the frame's layout: page height and scroll position (the first run also covers a restored or hash-jumped
  // page, which is already scrolled), then the writes. Scroll and resize re-arm it: unobserve() + observe() makes a
  // fresh observation, which reports at once (observe() alone is a no-op on an element already observed).
  const pageSize = new ResizeObserver(() => {
    maxScroll = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    y = scrollY;
    checkCompile();
    write();
  });
  pageSize.observe(document.body);
  const remeasure = () => {
    pageSize.unobserve(document.body);
    pageSize.observe(document.body);
  };
  addEventListener('scroll', remeasure, passive);
  addEventListener('resize', remeasure, passive);
  const onScreen = new IntersectionObserver((entries) => {
    for (const entry of entries) heroOnScreen = entry.isIntersecting;
    if (heroOnScreen) write();
  });
  onScreen.observe(root);

  // ---- 4. Type specs ------------------------------------------------------------------------------------
  const toggle = root.querySelector<HTMLButtonElement>('[data-type-specs]');
  const lineReadout = root.querySelector<HTMLElement>('[data-hero-readout]');
  let tween = 0;
  const setSpec = (on: boolean) => {
    toggle?.setAttribute('aria-pressed', String(on));
    grid.classList.add('spec-tween');
    grid.classList.toggle('is-spec', on);
    grid.dispatchEvent(new Event(SPEC_EVENT));
    clearTimeout(tween);
    tween = window.setTimeout(() => grid.classList.remove('spec-tween'), SPEC_TWEEN_MS);
    const scrub = Number.parseFloat(grid.style.getPropertyValue('--scrub')) || 0;
    const k = on || grid.classList.contains('mast-specced') ? 1 : scrub;
    writeReadout(lineReadout, k, readLine(grid));
  };
  toggle?.addEventListener('click', () => {
    if (toggle.getAttribute('aria-disabled') === 'true') return;
    setSpec(toggle.getAttribute('aria-pressed') !== 'true');
  }, { signal });

  // Touch and pen: a tap on the masthead presses Type specs (the inspector is mouse-only).
  let pointerType = '';
  grid.addEventListener('pointerdown', (event) => { pointerType = event.pointerType; }, passive);
  for (const line of grid.querySelectorAll<HTMLElement>('.mast-line')) {
    line.addEventListener('click', () => {
      if (pointerType && pointerType !== 'mouse') toggle?.click();
    }, { signal });
  }

  // ---- 5. Inspector (fine pointer, after mast-done) -----------------------------------------------------
  if (env.finePointer) {
    let at: PointerEvent | undefined;     // the last mouse event over the grid: where the pointer is
    let loading = false;
    const track = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      at = event;
      if (!done || loading) return;
      loading = true;
      import('./inspector')
        .then((mod) => {
          for (const type of POINTER) grid.removeEventListener(type, track);
          if (signal.aborted) return;
          const cleanup = mod.default(grid, env, at);
          if (typeof cleanup === 'function') cleanups.push(cleanup);
        })
        .catch((error: unknown) => devWarn('[hero] inspector failed to load:', error));
    };
    for (const type of POINTER) grid.addEventListener(type, track, passive);
  }

  return () => {
    ac.abort();
    observer?.disconnect();
    clearTimeout(lastResort);
    clearTimeout(tween);
    pageSize.disconnect();
    onScreen.disconnect();
    unsubscribe();
    for (const cleanup of cleanups.splice(0)) cleanup();
  };
};

export default hero;
