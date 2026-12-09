/**
 * src/lib/metrics.ts: typed access to the build-time type metrics (docs/DESIGN_SPEC.md §3.2.3, §4.6).
 * The numbers come from src/data/generated/type-metrics.json, written by `npm run fonts` from
 * src/data/fitted-lines.ts. Components read them here and never hand-enter a metric.
 */
import generated from '../data/generated/type-metrics.json';
import type { NavItem } from '../data/types.ts';

/** Masthead and fitted-line width steps (font-stretch %), one per container-query band (§3.3). */
export type Step = 75 | 100 | 112.5 | 125;
/** Every key of src/data/fitted-lines.ts. */
export type FittedKey = 'mast-1' | 'mast-2' | 'flagship' | 'email' | '404' | 'logo' | `h2-${NavItem['id']}`;

/** Per-character metrics in em (chars mode): advance `a`, kerning to the next character `k`, fallback squeeze `fbx`. */
export interface CharMetrics { c: string; a: number; k: number; fbx: number }
/** Optical edges in em (chars mode): the first glyph's left side bearing `l` and the last glyph's right side bearing
 *  `r`, from the instance's outline bbox. `em - l - r` is the line's ink width. */
export interface InkEdges { l: number; r: number }
/** One width step: kerned line advance `em`, line-level fallback squeeze `fbx`, and `chars` and `ink` in chars mode. */
export interface StepMetrics { em: number; fbx: number; chars?: readonly CharMetrics[]; ink?: InkEdges }
/** Advance and fallback squeeze of a line at its decompiled axes (wdth 75, wght 300); keys marked `static`. */
export interface SpecMetrics { em: number; fbx: number }
export interface LineMetrics {
  text: string;
  wght: number;
  chars: boolean;
  /** Only the steps listed for the key in fitted-lines.ts exist (e.g. `logo` has 100 only). */
  steps: Partial<Record<Step, StepMetrics>>;
  /** Only for keys marked `static: true` in fitted-lines.ts (the 404 numerals). */
  spec?: SpecMetrics;
}
export interface AxisRange { min: number; max: number; default: number }
/** Mona Sans subset metrics in em (`descent` is negative, as in the font). */
export interface FontMetrics {
  unitsPerEm: number;
  ascent: number;
  descent: number;
  lineGap: number;
  capHeight: number;
  xHeight: number;
  axes: { wdth: AxisRange; wght: AxisRange };
}

const data = generated as { font: FontMetrics; lines: Record<string, LineMetrics> };

export const fontMetrics: FontMetrics = data.font;

/** Metrics for a fitted-lines.ts key. Throws (failing the build) when the key hasn't been measured. */
export function line(key: FittedKey): LineMetrics {
  const entry = data.lines[key];
  if (!entry) throw new Error(`metrics: no "${key}" in src/data/generated/type-metrics.json. Run \`npm run fonts\`.`);
  return entry;
}

/** Metrics for one step of a key. Throws when that step isn't listed for the key in fitted-lines.ts. */
export function lineStep(key: FittedKey, step: Step): StepMetrics {
  const metrics = line(key).steps[step];
  if (!metrics) throw new Error(`metrics: "${key}" has no wdth ${step} step (src/data/fitted-lines.ts). Run \`npm run fonts\`.`);
  return metrics;
}

/** The steps measured for a key, ascending. */
export function stepsOf(key: FittedKey): readonly Step[] {
  return (Object.keys(line(key).steps).map(Number) as Step[]).sort((a, b) => a - b);
}

/** Vertical metrics as unitless custom properties for line guides (§5.6): ascent, |descent| and cap height in em. */
export function verticalVars(): { '--asc': number; '--desc': number; '--cap': number } {
  return { '--asc': fontMetrics.ascent, '--desc': Math.abs(fontMetrics.descent), '--cap': fontMetrics.capHeight };
}
