#!/usr/bin/env node
/**
 * scripts/verify.mjs: the release gate, `npm run verify` (docs/DESIGN_SPEC.md §4.11, §9.2; docs/QA.md, docs/DEPLOY.md).
 *
 *   0. clean tree: `git status --porcelain` must be empty (qa/ and dist/ are gitignored), else fail with
 *      "commit or stash your changes first" and record dirty: true;
 *  0b. content gate: every case study in src/data/case-studies, and src/data/work-page.ts (the client case studies'
 *      depth page), must have reviewed: true and no draft Copy (an
 *      unconfirmed owner fact never ships, §2.7). Else fail, naming the file: the owner must review it and set
 *      reviewed: true. Records unreviewed: true. (`npm run content:check` only warns about these, so the site
 *      still builds while the owner reviews; this is the release gate.)
 *   1. `npm run build` (fonts, content:check, astro check, astro build), then `git status --porcelain` again: a
 *      build that changed a committed generated file (fonts, metrics, fallback CSS) fails with
 *      "commit the regenerated files";
 *   2. `npm test`;
 *   3. `astro preview --port 4321 --host 127.0.0.1` (refuses to start if the port is taken on 127.0.0.1 or ::1,
 *      and checks that the server answering is this preview, serving this dist/);
 *   4. `node scripts/qa.mjs` (the full §9.1 matrix, including the WebKit and Firefox font runs, print and the
 *      before-load transfer);
 *   5. `node scripts/contrast-sample.mjs`;
 *   6. `node scripts/lighthouse.mjs` (3 mobile + 1 desktop runs per page, medians, §8 budgets);
 *   7. stops the preview it started, by PID: its process tree, then any listener on the port that was this
 *      preview's when it came up; a process it didn't start is never killed;
 *   8. distHash: SHA-256 over the sorted relative paths of dist/** and the SHA-256 of each file;
 *   9. writes qa/verify.json { sha, dirty, unreviewed, distHash, passed, passedExceptReview, unreviewedItems,
 *      timestamp, results }; passed is false whenever the tree was dirty, a case study was unreviewed, or any step
 *      failed or was skipped. passedExceptReview is true only when the content gate is the one thing that failed:
 *      run with --allow-unreviewed on a clean tree, and every other step ran and passed. unreviewedItems lists the
 *      content gate's findings ({ file, why }; empty when it passed). deploy.sh accepts such a stamp only with
 *      ALLOW_UNREVIEWED=1 in its environment (docs/DEPLOY.md);
 *  10. exits 1 on any failure (also when passedExceptReview is true: passed is still false).
 *
 * Options:
 *   --allow-dirty            continue on a dirty tree (still recorded dirty: true, so passed: false)
 *   --allow-unreviewed       continue past the content gate (recorded unreviewed: true, so passed: false; with every
 *                            other step passing, passedExceptReview: true and the unreviewed items are recorded)
 *   --skip=build,test,qa,contrast,lighthouse   for iterating; a skipped step never passes the gate
 *   --port=4321              preview port (a full, clean run on another port is as valid as one on 4321)
 * Helper for deploy.sh: `node scripts/verify.mjs --print-dist-hash` prints the distHash of dist/ and exits.
 *
 * On Windows/Git Bash pass path-like arguments without a leading slash, or set MSYS_NO_PATHCONV=1.
 */
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { STEPS, verdict } from './lib/verify-stamp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);
const args = process.argv.slice(2);
const opt = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const WIN = process.platform === 'win32';

/** SHA-256 over "<relative posix path>\0<sha256 of the file>\n" for every file under dir, sorted by path. */
export function distHash(dir = 'dist') {
  const files = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else files.push(relative(dir, p).split(sep).join('/'));
    }
  };
  walk(dir);
  files.sort();
  const all = createHash('sha256');
  for (const f of files) all.update(`${f}\0${createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')}\n`);
  return { hash: all.digest('hex'), files: files.length };
}

if (args.includes('--print-dist-hash')) {
  if (!existsSync('dist/index.html')) { console.error('dist/ is missing: run npm run build'); process.exit(1); }
  console.log(distHash().hash);
  process.exit(0);
}
if (args.includes('--help') || args.includes('-h')) {
  console.log([
    'node scripts/verify.mjs [--allow-dirty] [--allow-unreviewed] [--skip=build,test,qa,contrast,lighthouse] [--port=4321] | --print-dist-hash',
    '',
    'Writes qa/verify.json { sha, dirty, unreviewed, distHash, passed, passedExceptReview, unreviewedItems, ... }.',
    '  passed              true only on a clean tree, every case study reviewed, every step run and passing',
    '  passedExceptReview  true only with --allow-unreviewed when the content gate is the sole failure',
    '                      (clean tree, nothing skipped, every other step passing); passed stays false',
    '  unreviewedItems     the content gate\'s findings, [{ file, why }]',
    'deploy.sh accepts passed: true, or passedExceptReview: true only with ALLOW_UNREVIEWED=1 (docs/DEPLOY.md).',
    'Exit code: 0 when passed, 1 otherwise, 2 on a setup error.',
  ].join('\n'));
  process.exit(0);
}

const ALLOW_DIRTY = args.includes('--allow-dirty');
const ALLOW_UNREVIEWED = args.includes('--allow-unreviewed');
const SKIP = new Set((opt('skip') ?? '').split(',').map((s) => s.trim()).filter(Boolean));
for (const s of SKIP) if (!STEPS.includes(s)) { console.error(`--skip: unknown step "${s}" (steps: ${STEPS.join(', ')})`); process.exit(2); }
const PORT = Number(opt('port') ?? 4321);
// An explicit IPv4 loopback: `localhost` can resolve to ::1, where another preview may already be listening.
const HOST = '127.0.0.1';
const BASE = `http://${HOST}:${PORT}/`;

const results = [];
let unreviewed = null;   // set by the content gate (step 0b); null = not checked
let unreviewedItems = [];   // the content gate's findings, { file, why }
const t0 = Date.now();
const banner = (s) => console.log(`\n========== verify: ${s} ==========`);
// trimEnd only: porcelain lines start with a meaningful space (" M file").
const git = (...a) => { try { return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd(); } catch { return null; } };
const porcelain = () => git('status', '--porcelain', '--untracked-files=all');
function record(step, ok, extra = {}) {
  const r = { step, ok, ...extra };
  results.push(r);
  console.log(`verify: ${step} ${ok === null ? 'SKIPPED' : ok ? 'ok' : 'FAILED'}${extra.detail ? ` (${extra.detail})` : ''}`);
  return r;
}
/** Runs a command with inherited output. On Windows the npm/npx .cmd shims need a shell (given one command line). */
function run(cmd, cmdArgs) {
  const s = Date.now();
  const res = WIN && /^(npm|npx)$/.test(cmd)
    ? spawnSync(`${cmd}.cmd ${cmdArgs.join(' ')}`, { stdio: 'inherit', shell: true, env: process.env })
    : spawnSync(cmd, cmdArgs, { stdio: 'inherit', env: process.env });
  return { code: res.status ?? 1, ms: Date.now() - s };
}
const readJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };

// ---------- 0. Clean tree ----------
banner('clean tree');
const sha = git('rev-parse', 'HEAD');
const before = porcelain();
if (sha === null || before === null) {
  console.error('verify: not a git repository (or no commit yet). Commit first: git init -b main && git add -A && git commit');
  process.exit(2);
}
const dirty = before.length > 0;
record('clean-tree', !dirty, dirty ? { detail: 'commit or stash your changes first', files: before.split('\n') } : {});
if (dirty) {
  console.error('verify: commit or stash your changes first.\n' + before);
  if (!ALLOW_DIRTY) finish();
  console.error('verify: --allow-dirty: continuing; the stamp will say passed: false');
}

// ---------- 0b. Content gate: every case study reviewed by the owner ----------
banner('content gate');
const contentProblems = await contentGate();
unreviewed = contentProblems.length > 0;
unreviewedItems = contentProblems;
record('content', !unreviewed, unreviewed ? {
  detail: `${contentProblems.map((p) => p.file).join(', ')}: the owner must review it and set reviewed: true`,
  files: contentProblems.map((p) => `${p.file}: ${p.why}`),
} : {});
if (unreviewed) {
  for (const p of contentProblems) console.error(`verify: ${p.file} is not reviewed (${p.why}): the owner must review it, confirm or replace each draft, and set reviewed: true.`);
  if (!ALLOW_UNREVIEWED) {
    console.error('verify: (to iterate before the review, pass --allow-unreviewed: the stamp will say passed: false)');
    finish();
  }
  console.error('verify: --allow-unreviewed: continuing; the stamp will say passed: false (and passedExceptReview: true if every other step passes)');
}

// ---------- 1. Build ----------
let built = existsSync('dist/index.html');
if (SKIP.has('build')) {
  record('build', null, { detail: built ? 'skipped; using the existing dist/' : 'skipped and dist/ is missing' });
} else {
  banner('build');
  const b = run('npm', ['run', 'build']);
  built = b.code === 0 && existsSync('dist/index.html');
  record('build', built, { ms: b.ms, exitCode: b.code });
  const after = porcelain() ?? '';
  const changed = after.split('\n').filter((l) => l && !before.split('\n').includes(l));
  record('build-left-tree-clean', changed.length === 0, changed.length ? { detail: 'commit the regenerated files', files: changed } : {});
  if (changed.length) console.error(`verify: the build changed committed files; commit the regenerated files:\n${changed.join('\n')}`);
}
if (!built) { console.error('verify: no dist/ to test.'); finish(); }

// ---------- 2. Unit tests ----------
if (SKIP.has('test')) record('test', null);
else {
  banner('npm test');
  const r = run('npm', ['test']);
  record('test', r.code === 0, { ms: r.ms, exitCode: r.code });
}

// ---------- 3-7. Preview + browser gates ----------
const browserSteps = [
  ['qa', ['scripts/qa.mjs', BASE], 'qa/report.json', (j) => `${j?.failures?.length ?? '?'} failure(s)`],
  ['contrast', ['scripts/contrast-sample.mjs', BASE], 'qa/contrast.json', (j) => `${j?.failures?.length ?? '?'} failure(s) in ${j?.runs?.reduce((s, r) => s + r.samples.length, 0) ?? '?'} samples`],
  ['lighthouse', ['scripts/lighthouse.mjs', BASE], 'qa/lighthouse.json', (j) => `${j?.failures?.length ?? '?'} failure(s)`],
];
if (browserSteps.every(([name]) => SKIP.has(name))) {
  for (const [name] of browserSteps) record(name, null);
} else {
  banner(`preview on :${PORT}`);
  const preview = await startPreview();
  try {
    for (const [name, scriptArgs, file, summary] of browserSteps) {
      if (SKIP.has(name)) { record(name, null); continue; }
      banner(name);
      const r = run(process.execPath, scriptArgs);
      const json = readJson(file);
      record(name, r.code === 0, { ms: r.ms, exitCode: r.code, detail: summary(json), report: file });
    }
  } finally {
    await stopPreview(preview);
  }
}

finish();

// ---------- helpers ----------
function finish() {
  const hash = existsSync('dist/index.html') ? distHash() : { hash: null, files: 0 };
  const skipped = results.filter((r) => r.ok === null).map((r) => r.step);
  // `unreviewed` is still null when finish() runs before the content gate (a dirty tree without --allow-dirty).
  // passedExceptReview: --allow-unreviewed, a clean tree, and the content gate the only failure (lib/verify-stamp.mjs);
  // never when the gate itself could not load the case studies (that is an error, not unreviewed content).
  const gateError = unreviewedItems.some((p) => p.error === true);
  const { passed, passedExceptReview } = verdict({ dirty, unreviewed, allowUnreviewed: ALLOW_UNREVIEWED && !gateError, results, steps: STEPS });
  const stamp = {
    sha, dirty, unreviewed, distHash: hash.hash, passed, passedExceptReview, unreviewedItems,
    timestamp: new Date().toISOString(),
    results, skipped, distFiles: hash.files, node: process.version, durationMs: Date.now() - t0,
  };
  mkdirSync('qa', { recursive: true });
  writeFileSync('qa/verify.json', JSON.stringify(stamp, null, 2));
  console.log('\n========== verify: summary ==========');
  for (const r of results) console.log(`  ${r.ok === null ? 'skip' : r.ok ? 'ok  ' : 'FAIL'}  ${r.step}${r.detail ? `  ${r.detail}` : ''}`);
  console.log(`\n${passed ? 'PASSED' : passedExceptReview ? 'PASSED EXCEPT REVIEW' : 'FAILED'}: qa/verify.json { sha: ${sha?.slice(0, 7)}, dirty: ${dirty}, unreviewed: ${unreviewed ?? 'not checked'}, distHash: ${hash.hash?.slice(0, 12)}..., passed: ${passed}, passedExceptReview: ${passedExceptReview} }`);
  if (passedExceptReview) {
    console.log(`Every step passed except the content review. Unreviewed (${unreviewedItems.length}):`);
    for (const p of unreviewedItems) console.log(`  - ${p.file} (${p.why})`);
    console.log('passed stays false: deploy.sh refuses this stamp unless ALLOW_UNREVIEWED=1 is set (docs/DEPLOY.md). The owner should review these first.');
  }
  if (!passed && skipped.length) console.log(`(skipped steps never pass the gate: ${skipped.join(', ')})`);
  process.exit(passed ? 0 : 1);
}

/**
 * The content gate (§9.2 step 0b): one { file, why } per case study (and for work-page.ts) that has reviewed: false
 * or any draft Copy ({ text, status: 'draft' }) anywhere in it. The data loads through Node's type stripping, as in
 * scripts/check-content.mjs.
 */
async function contentGate() {
  let caseStudies;
  try {
    ({ caseStudies } = await import(pathToFileURL(join(ROOT, 'src', 'data', 'case-studies', 'index.ts')).href));
  } catch (e) {
    // error: the gate could not run at all, which --allow-unreviewed never turns into passedExceptReview.
    return [{ file: 'src/data/case-studies/index.ts', why: `could not be loaded: ${String(e?.message ?? e).split('\n')[0]}`, error: true }];
  }
  // The client case studies' depth page (/work/platform/) passes the same gate.
  let workPage;
  try {
    ({ workPage } = await import(pathToFileURL(join(ROOT, 'src', 'data', 'work-page.ts')).href));
  } catch (e) {
    return [{ file: 'src/data/work-page.ts', why: `could not be loaded: ${String(e?.message ?? e).split('\n')[0]}`, error: true }];
  }
  const problems = [];
  const pages = [
    ...Object.entries(caseStudies).map(([slug, cs]) => [`src/data/case-studies/${slug}.ts`, cs]),
    ['src/data/work-page.ts', workPage],
  ];
  for (const [file, cs] of pages) {
    const drafts = [];
    const walk = (value, path) => {
      if (value === null || typeof value !== 'object') return;
      if (value.status === 'draft' && typeof value.text === 'string') { drafts.push(path); return; }
      for (const [k, v] of Object.entries(value)) walk(v, Array.isArray(value) ? `${path}[${k}]` : path ? `${path}.${k}` : k);
    };
    walk(cs, '');
    const why = [
      ...(cs.reviewed === true ? [] : ['reviewed: false']),
      ...(drafts.length ? [`draft copy in ${drafts.join(', ')}`] : []),
    ];
    if (why.length) problems.push({ file, why: why.join('; ') });
  }
  return problems;
}

/** True when something accepts connections on the port, on the given loopback address(es). */
async function portOpen(port, hosts = ['127.0.0.1', '::1']) {
  const probe = (host) => new Promise((resolve) => {
    const s = createConnection({ port, host });
    s.once('connect', () => { s.destroy(); resolve(true); });
    s.once('error', () => resolve(false));
    s.setTimeout(1000, () => { s.destroy(); resolve(false); });
  });
  for (const host of hosts) if (await probe(host)) return true;
  return false;
}

/** PIDs listening on the port (netstat on Windows, lsof elsewhere). */
function pidsOnPort(port) {
  try {
    if (WIN) {
      // Every protocol, IPv4 and IPv6 rows: "TCP  <local address>:<port>  <remote>  LISTENING  <pid>".
      const out = execFileSync('netstat', ['-ano'], { encoding: 'utf8' });
      return [...new Set(out.split(/\r?\n/).map((l) => l.trim().split(/\s+/))
        .filter((c) => /^TCP/i.test(c[0] ?? '') && /^LISTENING$/i.test(c[3] ?? '') && (c[1] ?? '').endsWith(`:${port}`))
        .map((c) => Number(c[4])).filter((n) => n > 0))];
    }
    const out = execFileSync('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' });
    return out.split('\n').map(Number).filter((n) => n > 0);
  } catch {
    return [];
  }
}

async function startPreview() {
  if (await portOpen(PORT)) {
    record('preview', false, { detail: `port ${PORT} is already in use (PID ${pidsOnPort(PORT).join(', ') || '?'}); stop that server first` });
    finish();
  }
  // The CLI entry from astro's own package.json (bin/astro.mjs in Astro 7), run by node directly.
  const pkg = readJson(join('node_modules', 'astro', 'package.json'));
  const bin = typeof pkg?.bin === 'string' ? pkg.bin : pkg?.bin?.astro;
  if (!bin) { record('preview', false, { detail: 'astro is not installed (npm ci)' }); finish(); }
  const astro = join('node_modules', 'astro', bin);
  // A direct node child (no npx shim), so its PID is the server's. --ignore-lock: other previews may be running.
  const child = spawn(process.execPath, [astro, 'preview', '--port', String(PORT), '--host', HOST, '--ignore-lock'], { stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  // The page served must be this dist/ (astro preview quietly moves to the next port when one is busy).
  const expected = readFileSync(join('dist', 'index.html'), 'utf8');
  let foreign = false;
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) break;
    try {
      const r = await fetch(BASE);
      if (r.status === 200) {
        if ((await r.text()) === expected) {
          child.ownPids = pidsOnPort(PORT);   // the port was free before the spawn: whatever listens now is this preview
          record('preview', true, { detail: `${BASE} (pid ${child.pid})` });
          return child;
        }
        foreign = true;
      }
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  record('preview', false, { detail: foreign ? `${BASE} serves a different site than dist/ (another server on the port?)` : `astro preview did not answer on ${BASE}: ${log.trim().split('\n').slice(-3).join(' | ')}` });
  await stopPreview(child);
  finish();
}

async function stopPreview(child) {
  const kill = (pid) => {
    try {
      if (WIN) execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
      else process.kill(pid, 'SIGTERM');
    } catch { /* already gone */ }
  };
  if (child.exitCode === null) kill(child.pid);
  for (let i = 0; i < 20 && (await portOpen(PORT, [HOST])); i++) await new Promise((r) => setTimeout(r, 250));
  // Still listening: stop the listeners that were this preview's when it came up, and nothing else.
  if (await portOpen(PORT, [HOST])) for (const pid of pidsOnPort(PORT)) if (child.ownPids?.includes(pid)) kill(pid);
  const left = (await portOpen(PORT, [HOST])) ? pidsOnPort(PORT) : [];
  console.log(left.length ? `verify: port ${PORT} is still held by PID ${left.join(', ')}, which verify did not start (left running)` : `verify: preview on :${PORT} stopped`);
}
