/**
 * Scheduling policy of the deferred-block release (core/deferred.ts, docs/DESIGN_SPEC.md §8), kept free of the DOM
 * so it is unit-tested (tests/deferred.test.ts). deferred.ts reads the page and the clock and hands them in here.
 */

/** ms: once the masthead has settled, the longest a block waits for an idle period (progress on a busy page). */
export const IDLE_TIMEOUT = 300;
/** ms: without requestIdleCallback, how often a release waiting on the compile re-checks. */
export const COMPILE_POLL = 100;
/** ms: the longest the release defers to the masthead compile, like main.ts' MAST_WAIT_MS. Past it the compile
 *  counts as over even if html.mast-done never comes (hero.ts failed, or a page whose classes never settle). */
export const COMPILE_WAIT_MAX = 3000;

/** What deferred.ts reads from the page. */
export interface MastState {
  /** The page has a masthead (`#top .ch`, `.mast-line`). Only the home page does; elsewhere nothing ever sets
   *  html.mast-done, so html.mast-compile alone must not hold the release back. */
  masthead: boolean;
  /** html.mast-compile: the head script chose the compile (it is set on every page whose fonts arrive in time). */
  compile: boolean;
  /** html.mast-done: hero.ts saw the compile end. */
  done: boolean;
}

/** The masthead compile is animating, and a release should leave its frames alone. `waited`: ms the release has
 *  been deferring to it so far; past COMPILE_WAIT_MAX the compile no longer counts. */
export function compiling(state: MastState, waited: number): boolean {
  return state.masthead && state.compile && !state.done && waited < COMPILE_WAIT_MAX;
}

/** How the next block waits:
 *  - `idle`: requestIdleCallback; `timeout` undefined means genuine idle time only (never a frame of the compile);
 *  - `poll`: no requestIdleCallback and the compile still runs: check again after `ms`;
 *  - `task`: no requestIdleCallback: release in the next macrotask. */
export type Wait =
  | { kind: 'idle'; timeout?: number }
  | { kind: 'poll'; ms: number }
  | { kind: 'task' };

export function nextWait(opts: { idleCallback: boolean; state: MastState; waited: number }): Wait {
  const busy = compiling(opts.state, opts.waited);
  if (opts.idleCallback) return busy ? { kind: 'idle' } : { kind: 'idle', timeout: IDLE_TIMEOUT };
  if (!busy) return { kind: 'task' };
  // Never poll past the cap: the last poll lands on it, and the next decision releases.
  return { kind: 'poll', ms: Math.max(1, Math.min(COMPILE_POLL, COMPILE_WAIT_MAX - opts.waited)) };
}
