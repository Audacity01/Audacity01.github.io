/**
 * Motion runtime, tier 2 (docs/DESIGN_SPEC.md §4.8). Loaded by main.ts after load + idle, only under the full
 * profile, capability not low, and not on the 404 page.
 *
 * One gsap.matchMedia run holds everything: generic declarative motion, section motion files, the shared reveal
 * observer, Lenis (fine pointer) and the scroll accessor registration. The `all` key keeps the callback active on
 * every device (a coarse-pointer phone below 1024 px matches neither `fine` nor `lg`); `fine` and `lg` changes
 * revert and re-run it. Work is queued one task per unit with yields in between; every deferred callback goes
 * through `safe` (contextSafe + alive flag) so the run's revert removes all of it.
 *
 * Start-up cost (§8, no init task over 50 ms on a 4x-throttled phone): this chunk holds the runtime only. The GSAP
 * core is a chunk of its own (loadGsap: evaluating it with the runtime made one task of about 60 ms at 4x, apart
 * about 40 and 15), and so is ScrollTrigger; both are fetched together while the deferred blocks are released, then
 * evaluated and registered in tasks of their own. Lenis (smooth-scroll.ts) loads after them, on a fine pointer only;
 * SplitText loads only when a [data-split] element needs it (generic/split.ts).
 * Reveal from-states are held Web Animations (kit.hold, kit.lift): arming writes no inline style and reads none, so
 * no init task interleaves style writes and reads (GSAP's transform parse alone forces a style recalc per element),
 * and the reveals of opacity, transform and clip-path run on the compositor while the page scrolls. They are armed
 * lazily: a target gets its paused animation only when it comes within one viewport height below the fold (one
 * shared pre-arm IntersectionObserver per run), so the start of motion makes no animation, layer or paint for the
 * rest of the page (a paused transform or opacity animation is a composited layer each).
 *
 * Visibility law: CSS never pre-hides content. From-states are applied only to below-fold, never-revealed
 * elements. Failsafe: any exception inside the runtime reverts every run (all from-states removed), adds
 * html.motion-failed and stops motion for the page view.
 *
 * Lifecycle: a run exists only while the profile is 'full'. The profile is checked on entry and watched from the
 * start, so a Motion toggle press while this chunk downloads is honoured. Printing reverts the run (beforeprint)
 * and resumes it afterwards; motion.css also neutralises inline from-states under @media print.
 */
import type { gsap as Gsap } from 'gsap';
import type { ScrollTrigger as ScrollTriggerClass } from 'gsap/ScrollTrigger';
import { devWarn, FINE_POINTER, type Capability } from '../core/env';
import { releaseDeferred } from '../core/deferred';
import { yieldToMain } from '../core/idle';
import type { ProfileStore } from '../core/profile';
import { registerScroller } from '../core/scroll';
import { initParallax } from './generic/parallax';
import { initReveals } from './generic/reveal';
import { initRules } from './generic/rules';
import { initSplits } from './generic/split';
import { initTitles } from './generic/titles';
import { createObserver, isBelowFold, type RevealObserver } from './observer';
import { initSections, motionSections, type HoldTiming, type MotionKit, type Safe } from './registry';

declare global {
  interface Window {
    /** QA hook (?qa=1 only, §4.8). */
    __qa?: { scrollTriggers: () => number; liveRuns: () => number };
  }
}

/** §3.4 easing tokens, as GSAP eases. */
const EASE = { settle: 'expo.out', snap: 'quart.out', glide: 'power2.inOut', exit: 'power3.in' } as const;
/** Every stagger group is capped at 500 ms in total (§3.4). */
const STAGGER_CAP = 0.5;
/** Elements whose inline motion state must never outlive a run, and the properties the generic runtime writes. */
const GENERIC_HOOKS = '[data-reveal], [data-reveal-item], [data-develop-art], [data-parallax], [data-locked-title] .locked__box';
const MOTION_PROPS = ['opacity', 'transform', 'translate', 'rotate', 'scale', 'clip-path', '--squeeze'];
/** The fade-lift distance (§3.4), px. */
const LIFT_Y = 12;
/** Samples per GSAP ease in its CSS linear() form: close enough that a Web Animation moves on the GSAP curve. */
const EASE_SAMPLES = 48;
/** Where CSS linear() is missing (Safari before 17.2), the eases' cubic-bezier tokens (tokens.css --ease-*). */
const EASE_BEZIER: Record<string, string> = {
  [EASE.settle]: 'cubic-bezier(0.16, 1, 0.3, 1)',
  [EASE.snap]: 'cubic-bezier(0.25, 1, 0.5, 1)',
  [EASE.glide]: 'cubic-bezier(0.65, 0, 0.35, 1)',
  [EASE.exit]: 'cubic-bezier(0.5, 0, 0.75, 0)',
};
const cssEasings = new Map<string, string>();
/** A GSAP ease as a CSS easing, sampled once per page view. */
function cssEasing(ease: string): string {
  let css = cssEasings.get(ease);
  if (css === undefined) {
    const fn = gsap.parseEase(ease);
    const linear = typeof CSS !== 'undefined' && CSS.supports('animation-timing-function', 'linear(0, 1)');
    css = linear && fn
      ? `linear(${Array.from({ length: EASE_SAMPLES + 1 }, (_, i) => Number(fn(i / EASE_SAMPLES).toFixed(4))).join(', ')})`
      : EASE_BEZIER[ease] ?? 'ease-out';
    cssEasings.set(ease, css);
  }
  return css;
}

/** The GSAP core, set by loadGsap() before any run starts (every use below follows `await loadScrollTrigger()`). */
let gsap: typeof Gsap;
let gsapLoad: Promise<typeof Gsap> | null = null;
/** The GSAP core, loaded once per page view: a dynamic import, so its chunk evaluates in a task of its own, and the
 *  code that uses it continues after a yield. smooth-scroll.ts is handed it (no import there: see smoothScroll()). */
function loadGsap(): Promise<typeof Gsap> {
  gsapLoad ??= import('gsap').then(async (m) => {
    gsap = m.gsap;
    await yieldToMain();
    return m.gsap;
  });
  return gsapLoad;
}

type ScrollTriggerType = typeof ScrollTriggerClass;
let scrollTriggerLoad: Promise<ScrollTriggerType> | null = null;
/** ScrollTrigger, loaded and registered once per page view: the import is its own chunk and module task, fetched
 *  with the GSAP core's, and the registration (which measures the viewport) runs in a task of its own after a yield. */
function loadScrollTrigger(): Promise<ScrollTriggerType> {
  scrollTriggerLoad ??= Promise.all([import('gsap/ScrollTrigger'), loadGsap()]).then(async ([{ ScrollTrigger }]) => {
    await yieldToMain();
    gsap.registerPlugin(ScrollTrigger);
    ScrollTrigger.config({ ignoreMobileResize: true });
    return ScrollTrigger;
  });
  return scrollTriggerLoad;
}

export async function startMotion(o: { profile: ProfileStore; capability: Capability }): Promise<void> {
  const html = document.documentElement;
  const scrollTriggerReady = loadScrollTrigger();          // fetched while the deferred blocks are released
  scrollTriggerReady.catch(() => { /* a failed load fails the run that awaits it */ });
  let ScrollTrigger: ScrollTriggerType | null = null;
  let gen = 0;                                             // generation counter: a superseded run() stops after any await
  let mm: gsap.MatchMedia | null = null;
  /** The live run's own teardown (its cleanups: Lenis, observers, held reveals). Its revert runs it; stop() runs it
   *  too if that revert throws, so a broken revert never leaves smooth scrolling on under 'reduce'. Idempotent. */
  let teardown: (() => void) | null = null;
  let failed = false;
  const tasks = createQueue((error) => fail(error));

  const stop = () => {
    gen++;
    try {
      mm?.revert();
    } catch (error) {
      // The run's GSAP state is not trustworthy any more: tear it down by hand and stop motion for this page view.
      failed = true;
      html.classList.add('motion-failed');
      devWarn('[motion] revert failed; reverting to static content:', error);
    }
    teardown?.();
    teardown = null;
    mm = null;
    tasks.clear();
    clearInlineStates();
    html.classList.remove('motion-ready');
  };
  const fail = (error: unknown) => {
    if (failed) return;
    failed = true;
    devWarn('[motion] runtime error; reverting to static content:', error);
    queueMicrotask(() => {                                 // never revert from inside the throwing context call
      stop();
      html.classList.add('motion-failed');
    });
  };

  if (new URLSearchParams(location.search).get('qa') === '1') {
    window.__qa = { scrollTriggers: () => ScrollTrigger?.getAll().length ?? 0, liveRuns: () => (mm ? 1 : 0) };
  }

  const run = async () => {
    const my = ++gen;
    let sectionsReady: Promise<unknown> = Promise.resolve();
    let splitsReady: Promise<unknown> = Promise.resolve();
    try {
      await yieldToMain();                                 // keep setup out of the chunk-evaluation task
      if (my !== gen) return;
      await releaseDeferred();                             // every deferred block laid out before anything is measured
      if (my !== gen) return;
      const scroller = await scrollTriggerReady;
      ScrollTrigger = scroller;
      await yieldToMain();                                 // the awaits above resolve inside other tasks: start afresh
      if (my !== gen) return;
      mm = gsap.matchMedia();
      mm.add({ all: 'all', fine: FINE_POINTER, lg: '(min-width: 1024px)' }, (ctx, contextSafe) => {
        let alive = true;                                  // false once this context reverts (profile, condition flip)
        const safe: Safe = <A extends unknown[], R>(fn: (...args: A) => R) =>
          contextSafe!((...args: A): R | undefined => {
            if (!alive) return undefined;
            try { return fn(...args); } catch (error) { fail(error); return undefined; }
          }) as (...args: A) => R | undefined;
        const roots = motionSections();                    // read before this run writes anything
        const observer = createObserver(safe);            // ONE shared IntersectionObserver for every one-shot reveal
        const conditions = { fine: ctx.conditions?.fine === true, lg: ctx.conditions?.lg === true };
        const held = new Set<Animation>();                 // kit.hold one-shots not yet finished: a revert cancels them
        const arming = createArming(held, safe);           // ONE shared pre-arm IntersectionObserver for every hold
        const kit = makeKit(scroller, conditions, o, safe, observer, held, arming, (task) => { void tasks.add(safe(task)); });
        const cleanups: Array<() => void> = [
          observer.disconnect,
          arming.disconnect,
          registerScroller({ refresh: () => scroller.refresh() }),
          () => {
            unpaused = unpaused.filter((animation) => !held.has(animation));   // never paused after the revert
            for (const animation of [...held]) {
              animation.cancel();
              anchorable(animation);
            }
            held.clear();
          },
        ];
        if (conditions.fine && o.capability !== 'low') cleanups.push(smoothScroll());   // disposable before its import resolves
        // DOM order, one task per unit of work; each is recorded in THIS context and dies with its revert. The cleanup
        // an init returns (rules, titles, reveals, the parallax ticker) joins this run's cleanups.
        for (const init of [initRules, initTitles, initReveals, initParallax]) {
          tasks.add(safe(() => {
            const cleanup = init(kit);
            if (cleanup) cleanups.push(cleanup);
          }));
        }
        tasks.add(safe(() => { splitsReady = initSplits(kit); }));
        tasks.add(safe(() => { sectionsReady = initSections(kit, tasks.add, roots); }));
        let down = false;
        const tear = () => {
          if (down) return;
          down = true;
          alive = false;
          // Each cleanup on its own: one that throws must not keep the others (Lenis among them) from running.
          for (const cleanup of cleanups) {
            try { cleanup(); } catch (error) { devWarn('[motion] cleanup failed:', error); }
          }
        };
        teardown = tear;
        return () => {
          tear();
          if (teardown === tear) teardown = null;
        };
      });
      await tasks.drain();
      await Promise.all([sectionsReady, splitsReady]);
      await tasks.drain();                                 // tasks the splits queued once SplitText arrived
      if (my !== gen) return;
      await document.fonts.ready;
      if (my !== gen) return;
      scroller.refresh();                                  // exactly one refresh after fonts
      html.classList.add('motion-ready');
    } catch (error) {
      fail(error);
    }
  };

  /** Starts a run unless motion failed, the profile is not full, or a run is live (never two overlapping runs). */
  const resume = () => {
    if (!failed && o.profile.get() === 'full' && !mm) void run();
  };

  // Subscribed BEFORE the first run (deviation from the §4.8 literal, which subscribes after `await run()`): a
  // 'reduce' that lands while this chunk was loading or during the first run's awaits must still stop it. stop()
  // bumps the generation, so an in-flight run bails after its next await.
  o.profile.subscribe((profile) => {
    if (failed) return;
    if (profile === 'reduce') stop();
    else resume();
  });
  // Print shows every final state: revert all runs (section motion included) for the print, then resume.
  addEventListener('beforeprint', () => { if (!failed) stop(); });
  addEventListener('afterprint', resume);

  if (o.profile.get() === 'full') await run();
}

function makeKit(
  ScrollTrigger: ScrollTriggerType,
  conditions: MotionKit['conditions'],
  o: { profile: ProfileStore; capability: Capability },
  safe: Safe,
  observer: RevealObserver,
  held: Set<Animation>,
  arming: Arming,
  defer: (task: () => void) => void,
): MotionKit {
  return {
    gsap,
    ScrollTrigger,
    env: { profile: o.profile, capability: o.capability, finePointer: conditions.fine },
    conditions,
    // Fine pointer only (deviation from §4.7.6 / §6.2.6, which also scrub on a coarse pointer with capability
    // 'high'): every --scrub step re-lays out the masthead, and during a touch scroll that left about 8% of frames
    // over 50 ms on a 4x-throttled phone; the one-step toggle keeps them under 5%.
    scrubMode: conditions.fine ? 'scrub' : 'step',
    parallax: conditions.fine && conditions.lg && o.capability !== 'low',
    ease: EASE,
    isBelowFold,
    onEnter: (el, fn) => observer.onEnter(el, fn),
    stagger: (each, count) => (each * count > STAGGER_CAP ? { amount: STAGGER_CAP } : each),
    hold: (targets, keyframes, timing) => hold(held, arming, targets, keyframes, timing),
    lift: (targets, { y = LIFT_Y, ...timing }) => hold(held, arming, targets, [
      { opacity: 0, transform: `translateY(${y}px)` },
      { opacity: 1, transform: 'none' },
    ], timing),
    defer,
    safe,
  };
}

/**
 * Lenis (fine pointer), lazily, in its own chunk once ScrollTrigger has loaded: it is handed the GSAP core and
 * ScrollTrigger instead of importing them, so the chunk has no dependency to preload. The returned cleanup works before either load resolves
 * (Motion toggle pressed meanwhile: no instance is ever created).
 */
function smoothScroll(): () => void {
  let disposed = false;
  let stop: (() => void) | null = null;
  void loadScrollTrigger().then(async (scrollTrigger) => {
    const { startSmoothScroll } = await import('./smooth-scroll');
    if (!disposed) stop = startSmoothScroll(gsap, scrollTrigger);
  }).catch((error: unknown) => devWarn('[motion] smooth scrolling failed to load:', error));
  return () => {
    disposed = true;
    stop?.();
    stop = null;
  };
}

/** Task queue: yields to the main thread before each task (§8: no long tasks from animation init). */
function createQueue(onError: (error: unknown) => void) {
  const pending: Array<{ task: () => void; done: () => void }> = [];
  let pumping: Promise<void> | null = null;
  const pump = async () => {
    while (pending.length > 0) {
      await yieldToMain();
      const next = pending.shift();
      if (!next) continue;
      try { next.task(); } catch (error) { onError(error); } finally { next.done(); }
    }
    pumping = null;
  };
  return {
    /** Queues a task; resolves once it has run, or been dropped by clear(). */
    add: (task: () => void): Promise<void> => new Promise((done) => {
      pending.push({ task, done });
      pumping ??= pump();
    }),
    /** Resolves when the queue is empty. */
    drain: (): Promise<void> => pumping ?? Promise.resolve(),
    clear: () => { for (const dropped of pending.splice(0)) dropped.done(); },
  };
}

/** kit.hold templates, one per keyframes + timing: parsed once per page view, copied per target. */
const templates = new Map<string, KeyframeEffect>();
/** Animations armed in this task, paused (their from-state applied) together at its end. */
let unpaused: Animation[] = [];

/** One target of a kit.hold: `animation` is made when it is armed; `done` once it may never be armed (final). */
interface Held { el: Element; template: KeyframeEffect; animation: Animation | null; done: boolean }

/**
 * The pre-arm band: the viewport plus one viewport height below it. A hold's target is armed when it enters the band
 * while still wholly below the viewport, so its from-state is in place before it can scroll into view, and only the
 * next screenful of targets ever holds a paused animation (a composited layer each), not the whole page.
 */
const BAND = '0px 0px 100% 0px';

/** kit.hold's lazy arming: ONE IntersectionObserver per run for every hold target (motion/index.ts mm.add). */
interface Arming {
  /** Arms `target` when it enters the band wholly below the viewport; one already on screen there stays final. */
  add(target: Held): void;
  /** `target` played before it was armed (a jump, a fast scroll, focus): it is final and is never armed later. */
  drop(target: Held): void;
  disconnect: () => void;
}

function createArming(held: Set<Animation>, safe: Safe): Arming {
  const waiting = new Map<Element, Held[]>();
  // Reads only the entries (no layout): the band's root bounds are the viewport and one more viewport height
  // below it, so the viewport's bottom edge is halfway down them.
  const io = new IntersectionObserver(safe((entries: IntersectionObserverEntry[]) => {
    for (const entry of entries) {
      const targets = waiting.get(entry.target);
      if (!targets || !entry.isIntersecting) continue;
      waiting.delete(entry.target);
      io.unobserve(entry.target);
      const fold = entry.rootBounds ? entry.rootBounds.top + entry.rootBounds.height / 2 : innerHeight;
      const below = entry.boundingClientRect.top > fold;
      for (const target of targets) {
        if (below) arm(held, target);
        else target.done = true;                           // on screen already (a jump): it keeps its final state
      }
    }
  }), { rootMargin: BAND, threshold: 0 });
  return {
    add(target) {
      const targets = waiting.get(target.el);
      if (targets) targets.push(target);
      else {
        waiting.set(target.el, [target]);
        io.observe(target.el);
      }
    },
    drop(target) {
      target.done = true;
      const targets = waiting.get(target.el)?.filter((t) => t !== target);
      if (!targets) return;
      if (targets.length) waiting.set(target.el, targets);
      else {
        waiting.delete(target.el);
        io.unobserve(target.el);
      }
    },
    disconnect: () => {
      io.disconnect();
      waiting.clear();
    },
  };
}

/** Makes `target`'s animation from its template; it is paused (its from-state applied) at the end of this task. */
function arm(held: Set<Animation>, target: Held): void {
  if (target.done || target.animation) return;
  const effect = new KeyframeEffect(target.template);
  effect.target = target.el;
  const animation = new Animation(effect, document.timeline);
  held.add(animation);
  target.animation = animation;
  // Never the scroll anchor while it holds or plays its from-state: Firefox follows an animated anchor's transform
  // with tiny scroll adjustments (the page drifts by a few px and the console warns that anchoring was disabled).
  if (!effect.pseudoElement) inlineStyle(target.el)?.setProperty('overflow-anchor', 'none');
  if (unpaused.length === 0) queueMicrotask(pauseAll);
  unpaused.push(animation);
}

/**
 * kit.hold: paused Web Animations (fill backwards) hold the from-state; play() runs them, then cancels each.
 * Arming cost (§8): a target is armed lazily, through the run's pre-arm observer (createArming), unless the hold is
 * `eager` (targets made on entry). The keyframes and the timing (a long linear() easing) are parsed once into a
 * template effect that every target's effect copies (a fifth of an element.animate() on a throttled phone), and the
 * animations armed in one task are paused in one pass at its end (a microtask): pausing applies the from-state and
 * dirties style, and a pseudo-element target is resolved from up-to-date style, so pausing each animation as it is
 * made would force a style recalc per hold. play() on a target that was never armed resolves at once with no
 * animation: it never had a from-state, so it is already final (the visibility law), and it is never armed later.
 */
function hold(held: Set<Animation>, arming: Arming, targets: readonly Element[], keyframes: Keyframe[], timing: HoldTiming): (delay?: number) => Promise<void> {
  if (targets.length === 0) return () => Promise.resolve();
  const options: KeyframeEffectOptions = { duration: timing.duration * 1000, easing: cssEasing(timing.ease), fill: 'backwards' };
  if (timing.pseudoElement) options.pseudoElement = timing.pseudoElement;
  const key = JSON.stringify([keyframes, options]);
  let template = templates.get(key);
  if (!template) {
    template = new KeyframeEffect(null, keyframes, options);
    templates.set(key, template);
  }
  const holds = targets.map((el): Held => ({ el, template, animation: null, done: false }));
  for (const target of holds) {
    if (timing.eager) arm(held, target);
    else arming.add(target);
  }
  const offsets = staggerOffsets(timing.stagger, targets.length);
  return (delay = 0) => Promise.all(holds.map(async (target, i) => {
    const animation = target.animation;
    if (!animation) {                                      // never armed: already final
      arming.drop(target);
      return;
    }
    if (!held.has(animation)) return;                      // finished, or reverted meanwhile
    if (animation.playState === 'idle') pauseAll();        // played in the task that armed it
    animation.effect?.updateTiming({ delay: (delay + (offsets[i] ?? 0)) * 1000 });
    animation.play();
    try {
      await animation.finished;
      animation.cancel();                                  // finished: nothing stays applied
    } catch {
      // cancelled by a revert
    } finally {
      held.delete(animation);
      if (![...held].some((other) => sameTarget(other, animation))) anchorable(animation);
    }
  })).then(() => undefined);
}

/** Both animate the same element itself (not a pseudo-element of it). */
function sameTarget(a: Animation, b: Animation): boolean {
  const x = a.effect as KeyframeEffect | null, y = b.effect as KeyframeEffect | null;
  return !!x?.target && x.target === y?.target && !x.pseudoElement && !y?.pseudoElement;
}

/** Gives the target of a finished or cancelled hold back to scroll anchoring (see arm). */
function anchorable(animation: Animation): void {
  const effect = animation.effect as KeyframeEffect | null;
  if (effect && !effect.pseudoElement) inlineStyle(effect.target)?.removeProperty('overflow-anchor');
}

/** An HTML or SVG element's inline style. */
function inlineStyle(el: Element | null | undefined): CSSStyleDeclaration | null {
  return el instanceof HTMLElement || el instanceof SVGElement ? el.style : null;
}

/** Pauses (at their first keyframe) the animations kit.hold armed in this task; a revert may have cancelled some. */
function pauseAll(): void {
  const batch = unpaused;
  unpaused = [];
  for (const animation of batch) if (animation.playState === 'idle') animation.pause();
}

/** Each target's start offset (s) for kit.hold's stagger. */
function staggerOffsets(stagger: HoldTiming['stagger'], count: number): number[] {
  if (typeof stagger === 'function') return Array.from({ length: count }, (_, i) => stagger(i));
  const each = typeof stagger === 'number' ? stagger : stagger && count > 1 ? stagger.amount / (count - 1) : 0;
  return Array.from({ length: count }, (_, i) => i * each);
}

/** Belt and braces after a revert: no generic hook keeps an inline motion state. */
function clearInlineStates(): void {
  for (const el of document.querySelectorAll<HTMLElement>(GENERIC_HOOKS)) {
    for (const prop of MOTION_PROPS) el.style.removeProperty(prop);
  }
}
