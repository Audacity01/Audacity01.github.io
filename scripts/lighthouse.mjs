#!/usr/bin/env node
/**
 * scripts/lighthouse.mjs: Lighthouse budget gate (docs/DESIGN_SPEC.md §8, §9.1, §9.2 step 6; docs/QA.md).
 *
 * Usage (against a running server):
 *   node scripts/lighthouse.mjs [baseUrl] [--runs=3] [--pages=/,/work/mousebridge/,/work/platform/,/code/] [--no-desktop]
 *
 * Per page: `--runs` mobile runs (Lighthouse defaults: mobile emulation, simulated slow 4G) and one desktop run
 * (`--preset=desktop`), with `npx -y lighthouse@13.7.0` (pinned, not installed) and CHROME_PATH defaulting to the
 * local Chrome. Medians are taken per category and per metric over the mobile runs. Asserted (§8, recalibrated
 * 2026-12-10, Appendix G rf-13):
 *   mobile   (median of the runs) Performance >= 95, Accessibility / Best Practices / SEO = 100, LCP <= 2000 ms,
 *            CLS <= 0.05, TBT <= 200 ms (Lighthouse's own "good" TBT threshold; the earlier 100 ms spec budget
 *            proved unmeasurable on the reference machine, where one build ranged 0 to 160 ms across runs)
 *   desktop  (one run) Accessibility / Best Practices / SEO = 100; Performance 100 is the target, and 98 or 99
 *            passes with a printed note (single-run noise); below 98 fails. CLS <= 0.01 (unchanged).
 *   home     total-byte-weight (mobile median, numericValue) <= 195 KB: the "settled after idle" transfer, which
 *            includes the idle-loaded tier 2 because Lighthouse waits for network quiet. KB = 1000 bytes.
 * The case pages (the project's, /work/mousebridge/, and the client case studies', /work/platform/) and the public
 * repositories' page, /code/, are held to the same thresholds (§6.11, DESIGN_SPEC Appendix H rw-4, Appendix I);
 * their byte weight is reported, not asserted. Every run's raw
 * numbers are printed (and kept in qa/lighthouse.json), not only the medians.
 *
 * Host speed: Lighthouse's simulated throttling multiplies the host's own task times by a fixed 4x CPU slowdown,
 * calibrated for an ordinary desktop. Each run records Lighthouse's environment.benchmarkIndex; when the median is
 * at or above FAST_HOST_BENCHMARK the script prints a warning: on a fast host simulated TBT under-reports what a
 * mid-tier phone would see, so a TBT pass there carries less margin than it shows (compare the advisory 4x CPU
 * pass of qa.mjs budget). The warning never fails the run.
 *
 * Writes qa/lighthouse.json (scores, metrics, medians, the LCP element, failing audits) and the raw reports in
 * qa/lighthouse/. Exit code: 0 pass, 1 any budget missed, 2 Lighthouse could not run.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LIGHTHOUSE = 'lighthouse@13.7.0';
const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('node scripts/lighthouse.mjs [baseUrl] [--runs=3] [--pages=/,/work/mousebridge/,/work/platform/,/code/] [--no-desktop]');
  process.exit(0);
}
const opt = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const BASE = (args.find((a) => /^https?:\/\//.test(a)) ?? 'http://localhost:4321/').replace(/\/?$/, '/');
const RUNS = Math.max(1, Number(opt('runs') ?? 3) || 3);
// Git Bash rewrites arguments that start with '/' into Windows paths ("/" -> "C:/Program Files/Git/") unless
// MSYS_NO_PATHCONV=1 is set; undo that so `--pages=/,/work/mousebridge/` works either way.
const PAGES = (opt('pages') ?? '/,/work/mousebridge/,/work/platform/,/code/').split(',')
  .map((p) => p.trim().replace(/^[A-Za-z]:[\\/](?:Program Files[\\/])?Git(?=[\\/])/i, '').replace(/\\/g, '/'))
  .filter(Boolean)
  .map((p) => (p.startsWith('/') ? p : `/${p}`));
const DESKTOP = !args.includes('--no-desktop');
const CHROME_PATH = process.env.CHROME_PATH
  ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => existsSync(p));
if (!CHROME_PATH) { console.error('No Chrome found. Set CHROME_PATH.'); process.exit(2); }

/**
 * §8 (recalibrated 2026-12-10, Appendix G rf-13). mobile: floors for the medians. desktop: floors for its one run;
 * desktopTarget: below it (but at or above the floor) passes with a note. lcpMs, cls and tbtMs apply to the mobile
 * medians (each passes at the value itself); desktopCls to the desktop run.
 */
const BUDGET = {
  mobile: { performance: 95, accessibility: 100, 'best-practices': 100, seo: 100 },
  desktop: { performance: 98, accessibility: 100, 'best-practices': 100, seo: 100 },
  desktopTarget: { performance: 100, accessibility: 100, 'best-practices': 100, seo: 100 },
  lcpMs: 2000, cls: 0.05, tbtMs: 200, desktopCls: 0.01, totalBytes: 195_000,
};
const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];
/** Lighthouse benchmarkIndex from which simulated TBT is reported as under-stated (desktop class above mid-tier). */
const FAST_HOST_BENCHMARK = 1300;
const OUT = 'qa';
const RAW = join(OUT, 'lighthouse');
rmSync(RAW, { recursive: true, force: true });
mkdirSync(RAW, { recursive: true });

const urlOf = (path) => new URL(path.replace(/^\//, ''), BASE).href;
const slug = (path) => (path === '/' ? 'home' : path.replace(/^\/|\/$/g, '').replace(/[^a-z0-9]+/gi, '-'));
const median = (xs) => { const v = xs.filter((x) => typeof x === 'number').sort((a, b) => a - b); return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null; };
const failures = [];
const fail = (msg) => { failures.push(msg); console.log(`  FAIL ${msg}`); };

/** One Lighthouse run; returns a compact summary of the report. */
function lighthouse(url, formFactor, file) {
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const flags = [
    '-y', LIGHTHOUSE, url,
    '--quiet', '--output=json', `--output-path=${file}`,
    '--only-categories=performance,accessibility,best-practices,seo',
    // Full motion is the default profile: pin prefers-reduced-motion to no-preference so an OS that reduces
    // animations (common on VMs and CI) doesn't silently measure the reduced profile without tier 2.
    '--chrome-flags=--headless=new --no-first-run --no-default-browser-check --force-prefers-no-reduced-motion',
    '--max-wait-for-load=60000',
    ...(formFactor === 'desktop' ? ['--preset=desktop'] : []),
  ];
  const options = { env: { ...process.env, CHROME_PATH }, encoding: 'utf8', timeout: 300_000, maxBuffer: 64 * 1024 * 1024 };
  // The npx .cmd shim needs a shell on Windows: pass one quoted command line (an args array with shell is deprecated).
  const res = process.platform === 'win32'
    ? spawnSync([npx, ...flags.map((f) => (/[\s"&|<>^]/.test(f) ? `"${f.replace(/"/g, '\\"')}"` : f))].join(' '), { ...options, shell: true })
    : spawnSync(npx, flags, options);
  if (res.status !== 0 || !existsSync(file)) {
    throw new Error(`lighthouse exited ${res.status ?? res.signal}: ${(res.stderr || res.stdout || res.error?.message || '').trim().split('\n').slice(-4).join(' | ')}`);
  }
  const lhr = JSON.parse(readFileSync(file, 'utf8'));
  if (lhr.runtimeError) throw new Error(`lighthouse runtime error: ${lhr.runtimeError.code} ${lhr.runtimeError.message}`);
  const audit = (id) => lhr.audits?.[id];
  const scores = Object.fromEntries(CATEGORIES.map((c) => [c, lhr.categories?.[c]?.score == null ? null : Math.round(lhr.categories[c].score * 100)]));
  const failing = CATEGORIES.filter((c) => c !== 'performance').flatMap((c) => (lhr.categories?.[c]?.auditRefs ?? [])
    .filter((r) => r.weight > 0 && audit(r.id)?.score !== null && audit(r.id)?.score < 1)
    .map((r) => `${c}: ${r.id} (${audit(r.id)?.title ?? ''})`));
  return {
    url, formFactor, lighthouseVersion: lhr.lighthouseVersion, fetchTime: lhr.fetchTime, scores,
    lcpMs: audit('largest-contentful-paint')?.numericValue ?? null,
    fcpMs: audit('first-contentful-paint')?.numericValue ?? null,
    cls: audit('cumulative-layout-shift')?.numericValue ?? null,
    tbtMs: audit('total-blocking-time')?.numericValue ?? null,
    siMs: audit('speed-index')?.numericValue ?? null,
    totalBytes: audit('total-byte-weight')?.numericValue ?? null,
    benchmarkIndex: lhr.environment?.benchmarkIndex ?? null,
    // Lighthouse 13 reports the LCP node in the LCP breakdown insight; older versions in its own audit.
    lcpElement: findNode(audit('lcp-breakdown-insight')?.details) ?? findNode(audit('largest-contentful-paint-element')?.details),
    tier2: (audit('network-requests')?.details?.items ?? []).some((r) => /\/_astro\/(?:motion|gsap)[^/]*\.js/i.test(r.url ?? '')),
    failing,
    warnings: lhr.runWarnings ?? [],
  };
}

/** The first DOM node referenced in an audit's details (LCP element), as selector + snippet. */
function findNode(details) {
  const stack = [details];
  while (stack.length) {
    const v = stack.pop();
    if (!v || typeof v !== 'object') continue;
    if (v.type === 'node' && (v.selector || v.snippet)) return { selector: v.selector ?? null, snippet: v.snippet ?? null, label: v.nodeLabel ?? null };
    for (const x of Array.isArray(v) ? v : Object.values(v)) stack.push(x);
  }
  return null;
}

const report = { base: BASE, lighthouse: LIGHTHOUSE, chrome: CHROME_PATH, runsPerPage: RUNS, startedAt: new Date().toISOString(), budget: BUDGET, pages: {}, failures };
const cats = (b) => `perf ${b.performance}, a11y ${b.accessibility}, bp ${b['best-practices']}, seo ${b.seo}`;
console.log(`Lighthouse ${LIGHTHOUSE}, ${BASE}: ${RUNS} mobile run(s)${DESKTOP ? ' + 1 desktop run' : ''} per page.`);
console.log(`  mobile median >= ${cats(BUDGET.mobile)}; LCP <= ${BUDGET.lcpMs} ms, CLS <= ${BUDGET.cls}, TBT <= ${BUDGET.tbtMs} ms; home total-byte-weight <= ${BUDGET.totalBytes / 1000} KB`);
if (DESKTOP) console.log(`  desktop >= ${cats(BUDGET.desktop)} (target ${cats(BUDGET.desktopTarget)}); CLS <= ${BUDGET.desktopCls}`);
let setupError = null;
for (const path of PAGES) {
  const url = urlOf(path);
  const page = (report.pages[path] = { url, mobile: [], desktop: null, medians: null });
  console.log(`\n== ${path}`);
  for (let i = 1; i <= RUNS + (DESKTOP ? 1 : 0); i++) {
    const formFactor = i <= RUNS ? 'mobile' : 'desktop';
    const file = join(RAW, `${slug(path)}-${formFactor}${formFactor === 'mobile' ? `-${i}` : ''}.json`);
    try {
      const s = lighthouse(url, formFactor, file);
      if (formFactor === 'mobile') page.mobile.push(s); else page.desktop = s;
      console.log(`  ${formFactor}${formFactor === 'mobile' ? ` ${i}/${RUNS}` : ''}: perf ${s.scores.performance} a11y ${s.scores.accessibility} bp ${s.scores['best-practices']} seo ${s.scores.seo} | LCP ${Math.round(s.lcpMs)} ms, CLS ${s.cls?.toFixed(3)}, TBT ${Math.round(s.tbtMs)} ms, ${(s.totalBytes / 1000).toFixed(1)} KB | benchmarkIndex ${s.benchmarkIndex == null ? '?' : Math.round(s.benchmarkIndex)}`);
    } catch (e) {
      setupError ??= String(e.message ?? e);
      fail(`[${path} ${formFactor}] ${String(e.message ?? e).split('\n')[0]}`);
    }
  }
  if (page.mobile.length) {
    const m = page.mobile;
    page.medians = {
      scores: Object.fromEntries(CATEGORIES.map((c) => [c, median(m.map((s) => s.scores[c]))])),
      lcpMs: median(m.map((s) => s.lcpMs)), cls: median(m.map((s) => s.cls)), tbtMs: median(m.map((s) => s.tbtMs)),
      fcpMs: median(m.map((s) => s.fcpMs)), siMs: median(m.map((s) => s.siMs)), totalBytes: median(m.map((s) => s.totalBytes)),
      benchmarkIndex: median(m.map((s) => s.benchmarkIndex)),
    };
    // The LCP element of the median-LCP run.
    const byLcp = [...m].sort((a, b) => a.lcpMs - b.lcpMs);
    page.lcpElement = byLcp[Math.floor((byLcp.length - 1) / 2)].lcpElement;
    const md = page.medians;
    const at = `[${path} mobile median]`;
    for (const c of CATEGORIES) if (md.scores[c] == null || md.scores[c] < BUDGET.mobile[c]) fail(`${at} ${c} ${md.scores[c]} < ${BUDGET.mobile[c]}`);
    if (md.lcpMs == null || md.lcpMs > BUDGET.lcpMs) fail(`${at} LCP ${Math.round(md.lcpMs)} ms (budget <= ${BUDGET.lcpMs} ms)`);
    if (md.cls == null || md.cls > BUDGET.cls) fail(`${at} CLS ${md.cls} (budget <= ${BUDGET.cls})`);
    if (md.tbtMs == null || md.tbtMs > BUDGET.tbtMs) fail(`${at} TBT ${Math.round(md.tbtMs)} ms (budget <= ${BUDGET.tbtMs} ms)`);
    if (path === '/' && (md.totalBytes == null || md.totalBytes > BUDGET.totalBytes)) fail(`${at} total-byte-weight ${(md.totalBytes / 1000).toFixed(1)} KB (budget <= ${BUDGET.totalBytes / 1000} KB)`);
    for (const f of new Set(m.flatMap((s) => s.failing))) console.log(`  audit not passing (mobile): ${f}`);
    if (path === '/' && !m.some((s) => s.tier2)) {
      page.note = 'the idle-loaded motion bundle was not in any mobile trace: total-byte-weight excludes tier 2 (qa.mjs transfer measures settled bytes)';
      console.log(`  note: ${page.note}`);
    }
    console.log(`  median: perf ${md.scores.performance} a11y ${md.scores.accessibility} bp ${md.scores['best-practices']} seo ${md.scores.seo} | LCP ${Math.round(md.lcpMs)} ms, CLS ${md.cls?.toFixed(3)}, TBT ${Math.round(md.tbtMs)} ms, ${(md.totalBytes / 1000).toFixed(1)} KB; LCP element: ${page.lcpElement?.selector ?? 'unknown'}`);
  }
  if (page.desktop) {
    const d = page.desktop;
    const at = `[${path} desktop]`;
    for (const c of CATEGORIES) {
      if (d.scores[c] == null || d.scores[c] < BUDGET.desktop[c]) fail(`${at} ${c} ${d.scores[c]} < ${BUDGET.desktop[c]}`);
      else if (d.scores[c] < BUDGET.desktopTarget[c]) {
        const msg = `${at} ${c} ${d.scores[c]}: below the ${BUDGET.desktopTarget[c]} target, within the ${BUDGET.desktop[c]} floor for single-run noise (passes)`;
        (page.notes ??= []).push(msg);
        console.log(`  note ${msg}`);
      }
    }
    if (d.cls == null || d.cls > BUDGET.desktopCls) fail(`${at} CLS ${d.cls} (budget <= ${BUDGET.desktopCls})`);
    for (const f of d.failing) console.log(`  audit not passing (desktop): ${f}`);
  }
}

// Fast host: simulated TBT (task times x 4) under-reports what the emulated phone would see (header comment).
const benchmarks = Object.values(report.pages).flatMap((p) => p.mobile.map((s) => s.benchmarkIndex));
report.benchmarkIndex = median(benchmarks);
if (report.benchmarkIndex != null && report.benchmarkIndex >= FAST_HOST_BENCHMARK) {
  report.hostWarning = `benchmarkIndex ${Math.round(report.benchmarkIndex)} (median of the mobile runs) is at or above ${FAST_HOST_BENCHMARK}: this host is faster than the device Lighthouse's 4x CPU slowdown is calibrated for, so simulated TBT under-reports here. Read TBT passes as having less headroom than shown; compare the advisory 4x CPU pass of qa.mjs budget.`;
  console.log(`
WARNING ${report.hostWarning}`);
}

report.finishedAt = new Date().toISOString();
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'lighthouse.json'), JSON.stringify(report, null, 2));
const ran = Object.values(report.pages).some((p) => p.mobile.length || p.desktop);
console.log(`\n${failures.length ? 'FAIL' : 'PASS'} ${failures.length} failure(s). Report: qa/lighthouse.json, raw reports: qa/lighthouse/`);
process.exit(!ran && setupError ? 2 : failures.length ? 1 : 0);
