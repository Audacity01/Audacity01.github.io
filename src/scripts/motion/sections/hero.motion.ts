/**
 * Hero scroll decompile (docs/DESIGN_SPEC.md §6.2.6), tier 2. Starts once html.mast-done is set.
 *
 * scrub mode (kit.scrubMode, motion/index.ts): the hero's single ScrollTrigger, #top 'top top' to 'bottom 25%',
 * smoothed over 0.6 s (expo.out), as ScrollTrigger's own `scrub: 0.6` would. Every write happens in the GSAP ticker
 * (requestAnimationFrame), never in a scroll event, as experience.motion.ts and generic/parallax.ts do: the
 * ScrollTrigger only stores its progress (onUpdate, onRefresh), and one ticker callback glides the shown progress
 * toward it (gsap.quickTo, restarted from the ticker when the progress changed). A scrubbed animation renders inside
 * ScrollTrigger's synchronous scroll handler whenever no scroll normalizer drives it (a visitor scrolling before
 * Lenis has loaded), and Firefox reports that as a scroll-linked positioning effect. Per shown progress:
 *   - --scrub on .hero__grid (Hero.astro maps it to --spec), quantised to 0.05 (SCRUB_STEPS) and written only when
 *     it changes: every write restyles all masthead glyphs and, past Masthead's --k step, re-lays them out, so a
 *     write per scroll frame costs whole frames on a phone (§8). The line drift below stays continuous;
 *   - VAIBHAV moves x -min(4vw, margin - 4px) * p, JOSHI +the same (horizontal only, never over the deck);
 *   - the line readout (`wdth 125.0 · wght 800 · 255px` to `wdth 75.0 · wght 200 · 255px`) via textContent.
 * step mode: no ScrollTrigger. One IntersectionObserver toggles .mast-specced (--spec 1, eased by CSS) once
 *   VAIBHAV is half hidden under the header, and back.
 * Type specs (.is-spec, hero.ts) overrides --spec and the readout while pressed, and suspends the scrub (§6.2.7):
 * on its 'hero:spec' event the ScrollTrigger is disabled in place and the glide paused (lines and --scrub hold
 * still); on un-press the trigger is re-enabled and the scrub eases from where it stopped to the current scroll
 * position. In step mode .mast-specced is left alone while pressed and re-synced on un-press.
 * Everything is reverted with the motion run (Motion toggle, print, condition change): the trigger and the glide by
 * GSAP, the ticker callback, the lines' inline transforms and the rest by the returned cleanup.
 */
import { readLine, writeReadout, SPEC_EVENT, type LineMetrics } from '../../modules/hero';
import type { SectionMotion } from '../registry';

const SCRUB = { start: 'top top', end: 'bottom 25%', smooth: 0.6, ease: 'expo' };
/** --scrub resolution: 20 steps over the hero (Masthead quantises the axes it drives further). */
const SCRUB_STEPS = 20;
/** Horizontal drift: 4vw, capped at the page margin minus 4 px. */
const DRIFT_VW = 0.04;
const DRIFT_EDGE_PX = 4;
const STEP_RATIO = 0.5;

const heroMotion: SectionMotion = (root, kit) => {
  const html = document.documentElement;
  const grid = root.querySelector<HTMLElement>('.hero__grid');
  const first = root.querySelector<HTMLElement>('.mast-line--1');
  const second = root.querySelector<HTMLElement>('.mast-line--2');
  const readout = root.querySelector<HTMLElement>('[data-hero-readout]');
  if (!grid || !first || !second) return;

  const ac = new AbortController();
  const { signal } = ac;
  const specOn = () => grid.classList.contains('is-spec');
  let metrics: LineMetrics = { wfinal: 125, px: 0 };
  let observer: IntersectionObserver | null = null;
  let waiting: MutationObserver | null = null;
  const cleanups: Array<() => void> = [];

  const scrub = () => {
    const { gsap } = kit;
    const state = { p: 0 };                        // the progress the page shows (glides toward the trigger's)
    let written = -1;
    let travel = 0;                                // each line's drift at progress 1, px (measured on refresh)
    const write = () => {
      const p = Math.round(state.p * SCRUB_STEPS) / SCRUB_STEPS;
      if (p === written) return;
      written = p;
      grid.style.setProperty('--scrub', String(p));
      if (!specOn()) writeReadout(readout, p, metrics);
    };
    // Layout reads, on refresh only (the ticker below only writes).
    const measure = () => {
      metrics = readLine(grid);
      travel = Math.min(innerWidth * DRIFT_VW, Math.max(0, grid.getBoundingClientRect().left - DRIFT_EDGE_PX));
    };
    // Reads first: each quickSetter parses its line's transform once.
    const setFirst = gsap.quickSetter(first, 'x', 'px') as (value: number) => void;
    const setSecond = gsap.quickSetter(second, 'x', 'px') as (value: number) => void;
    // At rest (progress 0, the top of the page) the lines carry no transform at all: any transform on a .mast-line,
    // even translate(0, 0), makes the line and the glyphs painted over its scan composited layers of their own
    // (about 20, §8). So progress 0 removes the inline transform (no style read), and the next render that moves
    // the lines writes it again.
    const render = () => {
      write();
      if (state.p === 0) {
        for (const line of [first, second]) line.style.removeProperty('transform');
      } else {
        setFirst(-travel * state.p);
        setSecond(travel * state.p);
      }
    };
    // Called from the ticker only, so the glide's first render (resetTo renders at once) is in a frame too.
    const glide = gsap.quickTo(state, 'p', { duration: SCRUB.smooth, ease: SCRUB.ease, onUpdate: render });

    let target = 0;                                // the trigger's progress: stored by its callbacks, applied below
    let sent = Number.NaN;                         // the progress the glide heads for; NaN: nothing shown yet
    let measured = false;                          // a refresh re-measured: render again at the shown progress
    let suspended = false;
    const trigger = kit.ScrollTrigger.create({
      trigger: root,
      start: SCRUB.start,
      end: SCRUB.end,
      onUpdate: (self) => { target = self.progress; },
      // A refresh may keep the previous progress until the next update: take the scroll position's own.
      onRefresh: (self) => {
        measure();
        const span = self.end - self.start;
        target = span > 0 ? Math.min(1, Math.max(0, (self.scroll() - self.start) / span)) : self.progress;
        measured = true;
      },
    });
    const frame = () => {
      if (suspended) return;
      if (Number.isNaN(sent)) {                    // the first frame shows the scroll position at once, as a scrub
        sent = state.p = target;                   // does at startup (a page reloaded halfway down)
        measured = false;
        render();
        return;
      }
      if (measured) {                              // new metrics and drift at the progress already shown
        measured = false;
        written = -1;
        render();
      }
      if (target === sent) return;
      sent = target;
      glide(target, state.p);
    };
    // gsap.ticker.add() ticks at once, synchronously, when the ticker was asleep, and scrub() may run inside this
    // section's own context (start() below), where a kit.safe wrapper must never run (registry.ts). So the ticker
    // calls the plain function until it has been added (as experience.motion.ts).
    const safeFrame = kit.safe(frame);
    let added = false;
    const tick = () => { (added ? safeFrame : frame)(); };
    gsap.ticker.add(tick);                         // the first write lands in the next frame, before it paints
    added = true;
    cleanups.push(() => {
      gsap.ticker.remove(tick);
      // Inline styles only, as generic/parallax.ts: GSAP's cache keeps the last x, which the next run's first write
      // replaces.
      for (const line of [first, second]) for (const prop of ['transform', 'translate', 'rotate', 'scale']) line.style.removeProperty(prop);
    });

    // Type specs suspends the scrub: disable(false) keeps the trigger's state (no revert) and the glide pauses where
    // it is; enable(false) refreshes (onRefresh: the current scroll position), and the next frame glides on from the
    // progress shown.
    const suspend = () => {
      if (specOn()) {
        suspended = true;
        glide.tween.pause();
        trigger.disable(false);
      } else {
        suspended = false;
        if (!Number.isNaN(sent)) sent = state.p;   // glide on from here (unless nothing is shown yet)
        trigger.enable(false);
      }
    };
    if (specOn()) suspend();                       // pressed before the scrub started
    grid.addEventListener(SPEC_EVENT, kit.safe(suspend), { signal });
  };

  const step = () => {
    grid.classList.add('mast-step');
    const header = Number.parseFloat(getComputedStyle(html).getPropertyValue('--header-h')) || 64;
    let specced = false;
    // The readout's metrics (a style read), refreshed after layout whenever VAIBHAV's box changes, so the toggle
    // below only writes (an IntersectionObserver callback runs outside layout: a read there would force one).
    const sizes = new ResizeObserver(kit.safe(() => { metrics = readLine(grid); }));
    sizes.observe(first);
    cleanups.push(() => sizes.disconnect());
    const apply = () => {
      if (specOn()) return;                        // Type specs pressed: it owns --spec and the readout
      grid.classList.toggle('mast-specced', specced);
      if (!metrics.px) metrics = readLine(grid);   // not measured yet (only before the first layout)
      writeReadout(readout, specced ? 1 : 0, metrics);
    };
    observer = new IntersectionObserver(kit.safe((entries: IntersectionObserverEntry[]) => {
      for (const entry of entries) {
        const above = entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0);
        specced = above && entry.intersectionRatio < STEP_RATIO;
      }
      apply();
    }), { rootMargin: `-${header}px 0px 0px 0px`, threshold: [STEP_RATIO] });
    observer.observe(first);
    grid.addEventListener(SPEC_EVENT, kit.safe(apply), { signal });   // un-press: back to the scroll state
  };

  const start = () => {
    if (kit.scrubMode === 'scrub') scrub();
    else step();
  };

  // Called directly while this section's context function runs. Never call a kit.safe wrapper synchronously
  // here: GSAP would record the run's context inside this nested one (a cycle that overflows getTweens()).
  if (html.classList.contains('mast-done')) start();
  else {
    // The scrub, like the inspector and the baseline beam, waits for the masthead to settle (hero.ts).
    waiting = new MutationObserver(kit.safe(() => {
      if (!html.classList.contains('mast-done')) return;
      waiting?.disconnect();
      waiting = null;
      start();
    }));
    waiting.observe(html, { attributes: true, attributeFilter: ['class'] });
  }

  return () => {
    ac.abort();
    for (const cleanup of cleanups.splice(0)) cleanup();
    waiting?.disconnect();
    observer?.disconnect();
    grid.classList.remove('mast-step', 'mast-specced');
    grid.style.removeProperty('--scrub');
    if (readout && !specOn()) readout.textContent = '';
  };
};

export default heroMotion;
