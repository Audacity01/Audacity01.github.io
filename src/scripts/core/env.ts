/**
 * Environment probes shared by every runtime tier (docs/DESIGN_SPEC.md §4.7.6).
 * Tier-1 safe: no imports, no GSAP, no Lenis.
 */

/** Device capability. `unknown` is the middle path: never treated as `high` (§4.7.6). */
export type Capability = 'high' | 'low' | 'unknown';

/** The fine-pointer query used for Lenis, the inspector and plate parallax. */
export const FINE_POINTER = '(hover: hover) and (pointer: fine)';

export function capability(): Capability {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
  if (n.connection?.saveData === true || matchMedia('(prefers-reduced-data: reduce)').matches) return 'low';
  if (/(^|slow-)2g$/.test(n.connection?.effectiveType ?? '')) return 'low';
  const mem = n.deviceMemory, cores = n.hardwareConcurrency;
  if ((mem !== undefined && mem < 4) || (cores !== undefined && cores <= 2)) return 'low';
  if (mem !== undefined && mem >= 4 && cores !== undefined && cores > 4) return 'high';
  return 'unknown';   // e.g. iOS Safari / Firefox (no deviceMemory): middle path, never assumed high
}

export function finePointer(): boolean {
  return matchMedia(FINE_POINTER).matches;
}

/** Persisted visitor preferences. Storage can throw (privacy modes, sandboxed frames): every access is guarded. */
export type PrefKey = 'edition' | 'motion';

export function readPref(key: PrefKey): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

/** Stores `value`, or removes the key when `value` is null. */
export function writePref(key: PrefKey, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* storage unavailable: the choice lasts for this page view only */ }
}

/** Development diagnostics. Compiled out of production builds, which must log nothing (§9.1). */
export function devWarn(...args: unknown[]): void {
  if (import.meta.env.DEV) console.warn(...args);
}
