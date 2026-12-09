/**
 * Unit tests for scripts/lib/verify-stamp.mjs: the verdict verify.mjs writes into qa/verify.json and the stamp check
 * deploy.sh runs before it publishes (docs/DESIGN_SPEC.md §9.2, §9.3; docs/DEPLOY.md). Run with `npm test`.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { STEPS, checkStamp, verdict } from '../scripts/lib/verify-stamp.mjs';

type Result = { step: string; ok: boolean | null };

/** A full run's results with every step passing; `over` replaces the ok of the named steps. */
function run(over: Record<string, boolean | null> = {}, { content = true }: { content?: boolean } = {}): Result[] {
  const steps = ['clean-tree', 'content', 'build', 'build-left-tree-clean', 'test', 'preview', 'qa', 'contrast', 'lighthouse'];
  return steps.map((step) => ({ step, ok: step in over ? over[step] : step === 'content' ? content : true }));
}

const HEAD = 'a'.repeat(40);
const HASH = 'b'.repeat(64);
const ITEMS = [{ file: 'src/data/case-studies/mousebridge.ts', why: 'reviewed: false; draft copy in role' }];
const stamp = (over: Record<string, unknown> = {}) => ({
  sha: HEAD, dirty: false, unreviewed: false, distHash: HASH, passed: true, passedExceptReview: false, unreviewedItems: [], ...over,
});
const unreviewedStamp = (over: Record<string, unknown> = {}) =>
  stamp({ unreviewed: true, passed: false, passedExceptReview: true, unreviewedItems: ITEMS, ...over });

describe('verdict()', () => {
  test('a clean, reviewed run with every step passing passes', () => {
    assert.deepEqual(verdict({ dirty: false, unreviewed: false, allowUnreviewed: false, results: run() }), { passed: true, passedExceptReview: false });
  });
  test('--allow-unreviewed with the content gate the only failure: passed false, passedExceptReview true', () => {
    assert.deepEqual(
      verdict({ dirty: false, unreviewed: true, allowUnreviewed: true, results: run({}, { content: false }) }),
      { passed: false, passedExceptReview: true },
    );
  });
  test('never passedExceptReview without --allow-unreviewed', () => {
    assert.equal(verdict({ dirty: false, unreviewed: true, allowUnreviewed: false, results: run({}, { content: false }) }).passedExceptReview, false);
  });
  test('never passedExceptReview when another step failed', () => {
    for (const step of ['build', 'build-left-tree-clean', 'test', 'preview', 'qa', 'contrast', 'lighthouse']) {
      const v = verdict({ dirty: false, unreviewed: true, allowUnreviewed: true, results: run({ [step]: false }, { content: false }) });
      assert.deepEqual(v, { passed: false, passedExceptReview: false }, step);
    }
  });
  test('never passedExceptReview when a step was skipped or never ran', () => {
    for (const step of STEPS) {
      const skipped = verdict({ dirty: false, unreviewed: true, allowUnreviewed: true, results: run({ [step]: null }, { content: false }) });
      assert.equal(skipped.passedExceptReview, false, `${step} skipped`);
      const missing = verdict({ dirty: false, unreviewed: true, allowUnreviewed: true, results: run({}, { content: false }).filter((r) => r.step !== step) });
      assert.equal(missing.passedExceptReview, false, `${step} missing`);
    }
  });
  test('never passedExceptReview on a dirty tree, or with the content gate unchecked', () => {
    assert.equal(verdict({ dirty: true, unreviewed: true, allowUnreviewed: true, results: run({ 'clean-tree': false }, { content: false }) }).passedExceptReview, false);
    assert.equal(verdict({ dirty: false, unreviewed: null, allowUnreviewed: true, results: run({}, { content: false }) }).passedExceptReview, false);
  });
  test('a skipped step never passes', () => {
    assert.equal(verdict({ dirty: false, unreviewed: false, allowUnreviewed: false, results: run({ lighthouse: null }) }).passed, false);
  });
});

describe('checkStamp()', () => {
  const expected = { head: HEAD, distHash: HASH, allowUnreviewed: false };
  const allow = { ...expected, allowUnreviewed: true };

  test('a passing stamp for this commit and dist/ is accepted', () => {
    assert.deepEqual(checkStamp(stamp(), expected), { ok: true, mode: 'passed', items: [], why: [] });
    assert.equal(checkStamp(stamp(), allow).mode, 'passed');
  });
  test('a passedExceptReview stamp is refused without ALLOW_UNREVIEWED, naming the items and the variable', () => {
    const r = checkStamp(unreviewedStamp(), expected);
    assert.equal(r.ok, false);
    assert.equal(r.why.length, 1);
    assert.match(r.why[0], /ALLOW_UNREVIEWED=1/);
    assert.match(r.why[0], /mousebridge\.ts/);
  });
  test('a passedExceptReview stamp is accepted with ALLOW_UNREVIEWED, returning the items', () => {
    assert.deepEqual(checkStamp(unreviewedStamp(), allow), { ok: true, mode: 'unreviewed', items: ITEMS, why: [] });
  });
  test('ALLOW_UNREVIEWED still requires dirty false, sha == HEAD and a matching distHash', () => {
    assert.equal(checkStamp(unreviewedStamp({ dirty: true }), allow).ok, false);
    assert.equal(checkStamp(unreviewedStamp({ sha: 'c'.repeat(40) }), allow).ok, false);
    assert.equal(checkStamp(unreviewedStamp({ distHash: 'd'.repeat(64) }), allow).ok, false);
  });
  test('ALLOW_UNREVIEWED accepts nothing but passedExceptReview: a failed or older stamp is refused', () => {
    assert.equal(checkStamp(stamp({ passed: false, passedExceptReview: false }), allow).ok, false);
    assert.equal(checkStamp(stamp({ passed: false, passedExceptReview: undefined, unreviewed: true, unreviewedItems: undefined }), allow).ok, false);
    assert.equal(checkStamp(unreviewedStamp({ unreviewedItems: [] }), allow).ok, false);
    assert.equal(checkStamp(unreviewedStamp({ unreviewed: false }), allow).ok, false);
    assert.equal(checkStamp(null, allow).ok, false);
  });
  test('a content gate that could not run is never accepted as unreviewed content', () => {
    const broken = unreviewedStamp({ unreviewedItems: [{ file: 'src/data/case-studies/index.ts', why: 'could not be loaded: x', error: true }] });
    const r = checkStamp(broken, allow);
    assert.equal(r.ok, false);
    assert.match(r.why[0], /could not run/);
  });
  test('every mismatch is listed', () => {
    const r = checkStamp(stamp({ passed: false, dirty: true, sha: 'x', distHash: 'y' }), expected);
    assert.equal(r.why.length, 4);
  });
});

describe('verify-stamp.mjs as a command (deploy.sh step 1)', () => {
  const cli = fileURLToPath(new URL('../scripts/lib/verify-stamp.mjs', import.meta.url));
  const withStamp = (value: unknown, allowArg: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'verify-stamp-'));
    try {
      const file = join(dir, 'verify.json');
      writeFileSync(file, JSON.stringify(value));
      return spawnSync(process.execPath, [cli, file, HEAD, HASH, allowArg], { encoding: 'utf8' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  test('prints "passed" and exits 0 for a passing stamp', () => {
    const r = withStamp(stamp(), '0');
    assert.equal(r.status, 0);
    assert.equal(r.stdout.trim(), 'passed');
  });
  test('prints "unreviewed" and the items with ALLOW_UNREVIEWED=1', () => {
    const r = withStamp(unreviewedStamp(), '1');
    assert.equal(r.status, 0);
    assert.deepEqual(r.stdout.trim().split('\n'), ['unreviewed', 'src/data/case-studies/mousebridge.ts (reviewed: false; draft copy in role)']);
  });
  test('exits 1 with the reasons on stderr otherwise', () => {
    const r = withStamp(unreviewedStamp(), '0');
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /ALLOW_UNREVIEWED=1/);
  });
});
