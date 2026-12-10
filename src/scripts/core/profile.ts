/**
 * Motion profile store (docs/DESIGN_SPEC.md §4.9).
 * The effective profile is 'reduce' when the OS prefers reduced motion OR the visitor pressed the Motion toggle
 * (localStorage.motion === 'reduce'); otherwise 'full'. It is mirrored on html[data-motion] (the head script sets
 * the first value before paint) and follows the OS media query live. The site never overrides an OS reduce.
 */
import { readPref, writePref } from './env';

export type MotionProfile = 'full' | 'reduce';

/** The OS preference. The head script repeats this literal (it can't import). */
export const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

export interface ProfileStore {
  /** The effective profile. */
  get(): MotionProfile;
  /** Called with the new effective profile on every change. Returns the unsubscribe function. */
  subscribe(fn: (profile: MotionProfile) => void): () => void;
  /** True while the OS reports prefers-reduced-motion: reduce (the Motion toggle is then aria-disabled). */
  isSystemReduce(): boolean;
  /** The visitor's persisted choice: true when they pressed "Reduce motion". */
  isUserReduce(): boolean;
  /** Persists (true) or clears (false) the visitor's choice. */
  setUserReduce(reduce: boolean): void;
  /**
   * Re-reads the stored choice and the OS query, notifying subscribers on a change. For preferences changed
   * elsewhere: another page before a back/forward-cache restore, or another tab (main.ts).
   */
  resync(): void;
}

export function initProfile(): ProfileStore {
  const html = document.documentElement;
  const os = matchMedia(REDUCE_QUERY);
  const listeners = new Set<(profile: MotionProfile) => void>();
  let user = readPref('motion') === 'reduce';
  const compute = (): MotionProfile => (os.matches || user ? 'reduce' : 'full');
  let current = compute();
  html.setAttribute('data-motion', current);

  const update = () => {
    const next = compute();
    if (next === current) return;
    current = next;
    html.setAttribute('data-motion', next);
    // Each subscriber on its own: one that throws (reported, not swallowed) must not keep the others from applying
    // the visitor's choice (motion/index.ts, the hero, the demo).
    for (const fn of [...listeners]) {
      try {
        fn(next);
      } catch (error) {
        if (typeof reportError === 'function') reportError(error);
        else setTimeout(() => { throw error; });
      }
    }
  };
  os.addEventListener('change', update);

  return {
    get: () => current,
    subscribe(fn) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    isSystemReduce: () => os.matches,
    isUserReduce: () => user,
    setUserReduce(reduce) {
      user = reduce;
      writePref('motion', reduce ? 'reduce' : null);   // un-pressing removes the key (§4.9)
      update();
    },
    resync() {
      user = readPref('motion') === 'reduce';
      update();                                         // compute() reads the OS query live
    },
  };
}
