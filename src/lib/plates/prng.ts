/**
 * src/lib/plates/prng.ts: the deterministic randomness behind the generative plates (docs/DESIGN_SPEC.md §6.5.5).
 *
 * Seed: mulberry32(fnv1a(project.cover.seed ?? project.slug)), so every build draws the same plate. Pure and
 * erasable TypeScript (no DOM, no Astro), like every other src/lib module reachable from Node.
 */

/** 32-bit FNV-1a hash of a string (UTF-16 code units). */
export function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** mulberry32: a small, fast, well-distributed 32-bit PRNG. Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Float in [min, max). */
  range(min: number, max: number): number;
  /** Integer in [min, max], both inclusive. */
  int(min: number, max: number): number;
  /** True with probability p. */
  chance(p: number): boolean;
  /** One element of a non-empty list. */
  pick<T>(items: readonly T[]): T;
  /** A shuffled copy (Fisher-Yates). */
  shuffle<T>(items: readonly T[]): T[];
  /** `count` weights in [min, max) that sum to `total`. */
  split(count: number, total: number, min?: number, max?: number): number[];
}

/** A seeded generator for one plate. */
export function createRng(seed: string): Rng {
  const next = mulberry32(fnv1a(seed));
  const range = (min: number, max: number) => min + (max - min) * next();
  const int = (min: number, max: number) => Math.floor(range(min, max + 1));
  return {
    next,
    range,
    int,
    chance: (p) => next() < p,
    pick: <T>(items: readonly T[]): T => {
      if (items.length === 0) throw new Error('plates/prng: pick() from an empty list.');
      return items[Math.min(items.length - 1, Math.floor(next() * items.length))]!;
    },
    shuffle: <T>(items: readonly T[]): T[] => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j]!, out[i]!];
      }
      return out;
    },
    split: (count, total, min = 0.5, max = 1.5) => {
      const weights = Array.from({ length: count }, () => range(min, max));
      const sum = weights.reduce((a, b) => a + b, 0);
      return weights.map((w) => (w / sum) * total);
    },
  };
}
