/**
 * src/lib/build-info.ts: the static build stamp (docs/DESIGN_SPEC.md §6.9). Evaluated in Node at build time;
 * it feeds the colophon (`BUILD <sha> · <date>`), the © year, the hero MetaStrip year and derive.duration().
 * No relative times. A tree with uncommitted changes gets a `-dirty` sha that is never linked.
 */
import { execSync } from 'node:child_process';
import { profile } from '../data/profile.ts';
import { socials } from '../data/site.ts';

export interface BuildInfo {
  /** 7-character commit sha, `<sha>-dirty` for an uncommitted tree, or 'local' outside git / before the first commit. */
  sha: string;
  /** Build date (UTC), 'YYYY-MM-DD'. */
  date: string;
  /** Build year, e.g. 2026. */
  year: number;
  /** True when `git status --porcelain` reports changes. */
  dirty: boolean;
  /** Commit page on GitHub, only for a real, clean sha; null otherwise. */
  commitUrl: string | null;
}

/** Runs a git command; null when git is missing, this isn't a repository or there's no commit yet. */
function git(args: string): string | null {
  try {
    return execSync(`git ${args}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

const github = socials.find((s) => s.id === 'github')!.href;
const repoUrl = `${github}/${profile.handle}.github.io`;
const fullSha = process.env.GITHUB_SHA || git('rev-parse HEAD');
const dirty = (git('status --porcelain') ?? '').length > 0;
const shortSha = fullSha ? fullSha.slice(0, 7) : 'local';
const now = new Date();

export const buildInfo: BuildInfo = {
  sha: dirty ? `${shortSha}-dirty` : shortSha,
  date: now.toISOString().slice(0, 10),
  year: now.getUTCFullYear(),
  dirty,
  commitUrl: fullSha && !dirty ? `${repoUrl}/commit/${fullSha}` : null,
};
