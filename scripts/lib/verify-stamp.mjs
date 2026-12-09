/**
 * scripts/lib/verify-stamp.mjs: the verdict that scripts/verify.mjs writes into qa/verify.json, and the check
 * scripts/deploy.sh runs on that stamp before it publishes (docs/DESIGN_SPEC.md §9.2, §9.3; docs/DEPLOY.md).
 * Pure functions, unit-tested in tests/verify-stamp.test.ts.
 *
 * As a command (deploy.sh step 1):
 *   node scripts/lib/verify-stamp.mjs <qa/verify.json> <HEAD sha> <fresh distHash> [<ALLOW_UNREVIEWED>]
 * Exit 0 when the stamp covers this build: stdout's first line is `passed`, or `unreviewed` (accepted only because
 * the fourth argument is exactly "1"), followed by one line per unreviewed item. Exit 1 otherwise, with one
 * "  - reason" line per problem on stderr.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The steps verify must run and pass (a skipped step never passes the gate). */
export const STEPS = Object.freeze(['build', 'test', 'qa', 'contrast', 'lighthouse']);

/**
 * passed: a clean tree, every case study reviewed, every result ok and every step in `steps` run and passed.
 * passedExceptReview: the content gate is the only failure. The run used --allow-unreviewed on a clean tree, the
 * content result is the one result that is not ok, and every step still ran and passed. Never true with passed.
 *
 * @param {{ dirty: boolean, unreviewed: boolean | null, allowUnreviewed: boolean,
 *   results: ReadonlyArray<{ step: string, ok: boolean | null }>, steps?: readonly string[] }} run
 * @returns {{ passed: boolean, passedExceptReview: boolean }}
 */
export function verdict({ dirty, unreviewed, allowUnreviewed, results, steps = STEPS }) {
  const stepsPassed = results.length > 0 && steps.every((s) => results.some((r) => r.step === s && r.ok === true));
  const passed = dirty === false && unreviewed === false && stepsPassed && results.every((r) => r.ok === true);
  const passedExceptReview = !passed && allowUnreviewed === true && dirty === false && unreviewed === true
    && stepsPassed
    && results.some((r) => r.step === 'content' && r.ok === false)
    && results.every((r) => r.step === 'content' || r.ok === true);
  return { passed, passedExceptReview };
}

/** One unreviewed item as a line: "src/data/case-studies/x.ts (reviewed: false)". */
export const itemLine = (item) => (item && typeof item === 'object'
  ? `${item.file ?? '?'}${item.why ? ` (${item.why})` : ''}`
  : String(item));

/**
 * Whether a parsed qa/verify.json covers the build about to ship. Every stamp must say dirty: false, name HEAD and
 * hash to the fresh dist/. Then either passed: true, or passedExceptReview: true with a non-empty unreviewedItems
 * list, which is accepted only when allowUnreviewed is true (deploy.sh: ALLOW_UNREVIEWED=1).
 *
 * @param {any} stamp
 * @param {{ head: string, distHash: string, allowUnreviewed: boolean }} expected
 * @returns {{ ok: boolean, mode: 'passed' | 'unreviewed' | null, items: unknown[], why: string[] }}
 */
export function checkStamp(stamp, { head, distHash, allowUnreviewed }) {
  const v = stamp && typeof stamp === 'object' ? stamp : {};
  const items = Array.isArray(v.unreviewedItems) ? v.unreviewedItems : [];
  const why = [];
  let mode = 'passed';
  if (v.passed !== true) {
    mode = 'unreviewed';
    if (v.passedExceptReview !== true) {
      why.push('passed is not true (npm run verify failed or skipped steps)');
    } else if (v.unreviewed !== true || items.length === 0) {
      why.push('passedExceptReview is true but the stamp names no unreviewed item (inconsistent stamp: run npm run verify again)');
    } else if (items.some((i) => i?.error === true)) {
      why.push(`the content gate could not run (${items.filter((i) => i?.error === true).map(itemLine).join('; ')}): that is an error, never unreviewed content`);
    } else if (!allowUnreviewed) {
      why.push(`passed is false: every step passed except the content review, and ${items.length} item(s) are unreviewed: ${items.map(itemLine).join('; ')}. The owner should review them; to publish them unreviewed on purpose, set ALLOW_UNREVIEWED=1 (docs/DEPLOY.md)`);
    }
  }
  if (v.dirty !== false) why.push('dirty is not false (verify ran on uncommitted changes)');
  if (v.sha !== head) why.push(`sha ${String(v.sha).slice(0, 7)} is not HEAD ${String(head).slice(0, 7)} (verify an older commit?)`);
  if (v.distHash !== distHash) why.push('distHash does not match dist/ (rebuilt or edited since verify)');
  const ok = why.length === 0;
  return { ok, mode: ok ? mode : null, items: ok && mode === 'unreviewed' ? items : [], why };
}

// ---------- command ----------
const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === self.toLowerCase()) {
  const [file, head, hash, allow] = process.argv.slice(2);
  if (!file || !head || !hash) {
    console.error('usage: node scripts/lib/verify-stamp.mjs <qa/verify.json> <HEAD sha> <distHash> [ALLOW_UNREVIEWED]');
    process.exit(2);
  }
  let stamp;
  try {
    stamp = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    console.error(`  - unreadable ${file}: ${e.message}`);
    process.exit(1);
  }
  const r = checkStamp(stamp, { head, distHash: hash, allowUnreviewed: allow === '1' });
  if (!r.ok) {
    console.error(r.why.map((w) => `  - ${w}`).join('\n'));
    process.exit(1);
  }
  console.log([r.mode, ...r.items.map(itemLine)].join('\n'));
}
