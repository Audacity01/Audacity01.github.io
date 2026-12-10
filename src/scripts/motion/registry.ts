/**
 * Section motion registry (docs/DESIGN_SPEC.md §4.8) and the kit contract section files code against.
 *
 * Every [data-motion-section="<name>"] loads ./sections/<name>.motion.ts (lazy chunk), whose default export is a
 * SectionMotion. Sections without a file are skipped (warned in dev only). A section that names what its motion
 * needs, data-motion-requires="<selector>" (inside the section), is skipped too while that element is missing or not
 * rendered (no client rects: display none at this width), so its chunk is never fetched for nothing (§8). Its
 * motion mounts on the next run whose conditions show it (a fine/lg flip re-runs every section). Each mount runs
 * inside its own gsap.context scoped to the section root and nested in the live matchMedia context, so everything
 * it creates synchronously, and any function it returns, is reverted with the run (Motion toggle, condition change).
 * Anything a section defers (timers, listeners, promise callbacks that create tweens) must go through kit.safe or
 * kit.onEnter.
 *
 * Never invoke a kit.safe wrapper synchronously from the section function itself: the wrapper is the matchMedia
 * run's contextSafe, so calling it inside the section's own gsap.context nests the run's context in the section's
 * (a cycle: getTweens() or revert() then overflows the stack). Call the plain function for the synchronous first run
 * and pass the kit.safe wrapper only to deferred callers (listeners, timers, observers). Some callers look deferred
 * but are not: gsap.ticker.add() ticks synchronously when the ticker was asleep (no tween for about two seconds), and
 * ScrollTrigger.create() may refresh and update at once. Give those a function that calls the plain one until the
 * section has added it, and the kit.safe wrapper after (experience.motion.ts, hero.motion.ts).
 */
import type { gsap as Gsap } from 'gsap';
import type { ScrollTrigger as ScrollTriggerClass } from 'gsap/ScrollTrigger';
import { devWarn, type Capability } from '../core/env';
import type { ProfileStore } from '../core/profile';

/** Wraps a deferred callback so whatever it creates is recorded in (and reverted with) the live run.
 *  The wrapped function does nothing once the run has reverted, and an exception in it fails motion safely.
 *  Deferred callers only: never call the wrapper synchronously inside a SectionMotion (see above). */
export type Safe = <A extends unknown[], R>(fn: (...args: A) => R) => (...args: A) => R | undefined;

export interface MotionKit {
  gsap: typeof Gsap;
  /** Registered. SplitText is not part of the kit: generic/split.ts loads it only when a [data-split] needs it. */
  ScrollTrigger: typeof ScrollTriggerClass;
  env: { profile: ProfileStore; capability: Capability; finePointer: boolean };
  /** gsap.matchMedia conditions of this run: fine = (hover: hover) and (pointer: fine), lg = (min-width: 1024px). */
  conditions: { fine: boolean; lg: boolean };
  /** Masthead scrub policy (§4.7.6): 'scrub' (ScrollTrigger) or 'step' (one IO toggle at 50%; coarse + unknown). */
  scrubMode: 'scrub' | 'step';
  /** Scroll-driven decoration (plate parallax) is allowed: fine pointer, >= 1024 px, capability not low. */
  parallax: boolean;
  /** §3.4 easing tokens as GSAP eases: settle expo.out, snap quart.out, glide power2.inOut, exit power3.in. */
  ease: { settle: string; snap: string; glide: string; exit: string };
  /**
   * True when `el` may receive a from-state: it lies wholly below the viewport (rect.top > innerHeight) and has
   * never been revealed. Elements that are not below the fold are recorded as revealed, so no later run hides
   * them. Read all rects first, then write (filter, then kit.hold).
   */
  isBelowFold(el: Element): boolean;
  /**
   * One-shot callback when `el`'s top passes 85% of the viewport (shared IntersectionObserver), when the page end
   * is reached with `el` on screen, or when keyboard focus lands inside `el` (delay 0) or later in its section.
   * `delay` (seconds) staggers elements entering together: 60 ms apart (--stagger-item), max 6 steps. Runs through
   * kit.safe. Observe an unclipped element: never one that a mask hides (observe the h2, not its translated box).
   * A from-state that can hide a focusable element needs motion.css's :focus-within backstop too.
   */
  onEnter(el: Element, fn: (delay: number) => void): void;
  /** Group stagger capped at 500 ms in total (§3.4): `each` seconds, or { amount: 0.5 } beyond the cap. */
  stagger(each: number, count: number): number | { amount: number };
  /**
   * A held one-shot: every target shows the first of `keyframes` (its from-state) from when it is armed, and plays to
   * the last when the returned function is called, `delay` seconds later, each target `stagger` later than the one
   * before (seconds, kit.stagger's { amount }, or a function of the index). It resolves when every target has
   * finished.
   *
   * One paused Web Animation per target, so arming writes no inline style and reads no style, and a playing reveal
   * of opacity, transform, translate/scale or clip-path runs on the compositor: no script, style or paint work per
   * frame (§8; GSAP tweens of the same properties repaint the page every frame on a phone). `ease` is a GSAP ease
   * name (kit.ease), sampled into a CSS linear() easing, so the motion is the GSAP curve. Nothing outlives the
   * one-shot: each animation is cancelled when it finishes, and the run's revert (Motion toggle, condition flip,
   * print, failure) cancels the rest. Below-fold, never-revealed elements only (kit.isBelowFold).
   *
   * Arming is lazy (§8): a target gets its animation, and its from-state, only once it comes within one viewport
   * height below the fold while still wholly below the viewport (the run's shared pre-arm observer). A target that a
   * jump or a fast scroll puts on screen first is never armed, and playing it resolves at once with no animation: it
   * is already in its final state. So a target must be observable where it rests (not display: none until its
   * reveal). Targets made at play time (an overlay drawn on entry) pass `eager: true`. While a target holds or plays
   * its from-state it is never the scroll anchor (inline overflow-anchor: none, removed with the animation).
   */
  hold(targets: readonly Element[], keyframes: Keyframe[], timing: HoldTiming): (delay?: number) => Promise<void>;
  /** kit.hold with the §3.4 fade-lift: opacity 0 -> 1 and `y` px (default 12) -> 0, on one ease. */
  lift(targets: readonly Element[], timing: HoldTiming & { y?: number }): (delay?: number) => Promise<void>;
  /** Runs `task` later as its own unit of work (after a yield to the main thread), through kit.safe. Use it to
   *  split heavy setup (many elements, text splitting) so no init task runs long (§8). */
  defer(task: () => void): void;
  safe: Safe;
}

/** kit.hold timing: duration in seconds, a GSAP ease name, and the per-target stagger (seconds by default). */
export interface HoldTiming {
  duration: number;
  ease: string;
  stagger?: number | { amount: number } | ((index: number) => number);
  /** Animate this pseudo-element of each target ('::before', '::after') instead of the target itself. */
  pseudoElement?: string;
  /** Arm every target at once, without the below-fold band: only for targets made and played on entry (an overlay
   *  drawn when its table enters, lines re-split after their rise began). */
  eager?: boolean;
}

/** Default export of src/scripts/motion/sections/<name>.motion.ts. Return a cleanup for anything not made by GSAP. */
export type SectionMotion = (root: HTMLElement, kit: MotionKit) => void | (() => void);

const sections = import.meta.glob<{ default: SectionMotion }>('./sections/*.motion.ts');

/**
 * The section roots whose motion should load in this run: every [data-motion-section] whose data-motion-requires
 * element (if any) exists and is rendered. One getClientRects() read per such section: call it before the run
 * writes anything (motion/index.ts reads it as the run starts, after the deferred blocks are laid out).
 */
export function motionSections(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-motion-section]')].filter((root) => {
    const requires = root.dataset.motionRequires;
    return !requires || (root.querySelector(requires)?.getClientRects().length ?? 0) > 0;
  });
}

/**
 * Loads the motion file of every root (motionSections()) and mounts it as one scheduled task per section, in DOM
 * order of arrival. Resolves when every section has mounted, failed to load, or been dropped by a revert.
 */
export async function initSections(kit: MotionKit, schedule: (task: () => void) => Promise<void>, roots: readonly HTMLElement[]): Promise<void> {
  const mount = async (root: HTMLElement) => {
    const name = root.dataset.motionSection ?? '';
    const load = sections[`./sections/${name}.motion.ts`];
    if (!load) {
      devWarn(`[motion] no src/scripts/motion/sections/${name}.motion.ts for`, root);
      return;
    }
    const mod = await load().catch((error: unknown) => {
      devWarn(`[motion] section "${name}" failed to load:`, error);
      return null;
    });
    if (mod) await schedule(kit.safe(() => { kit.gsap.context(() => mod.default(root, kit), root); }));
  };
  await Promise.all(roots.map(mount));
}
