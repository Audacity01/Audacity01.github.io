/**
 * Scheduling helpers for deferred work (docs/DESIGN_SPEC.md §4.7.1, §8).
 */

/** Fallback delay where requestIdleCallback is missing (Safari): long enough to clear the load task. */
const NO_IDLE_DELAY = 50;

/**
 * Runs `fn` once after the window `load` event, in the next idle period (at most `timeout` ms later).
 * Safe to call before or after `load`.
 */
export function afterLoadIdle(fn: () => void, timeout: number): void {
  const schedule = () => {
    if ('requestIdleCallback' in window) requestIdleCallback(() => fn(), { timeout });
    else setTimeout(fn, Math.min(NO_IDLE_DELAY, timeout));
  };
  if (document.readyState === 'complete') schedule();
  else addEventListener('load', schedule, { once: true });
}

type YieldingScheduler = { yield?: () => Promise<void> };

/** Gives the main thread back between units of work: scheduler.yield() where available, else a macrotask. */
export function yieldToMain(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: YieldingScheduler }).scheduler;
  if (scheduler?.yield) return scheduler.yield();
  return new Promise((resolve) => setTimeout(resolve, 0));
}
