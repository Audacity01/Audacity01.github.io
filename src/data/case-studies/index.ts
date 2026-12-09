import type { CaseStudy } from '../types.ts';
import { mousebridge } from './mousebridge.ts';

/**
 * Every case study, keyed by slug. A project links to one with `caseStudy: '<slug>'` (src/data/projects.ts), and
 * src/pages/work/[slug].astro builds /work/<slug>/ for each. To add one: write `<slug>.ts` next to this file
 * (same shape as mousebridge.ts), register it here, and set `caseStudy: '<slug>'` on the project.
 */
export const caseStudies: Record<string, CaseStudy> = {
  mousebridge,
};

