#!/usr/bin/env node
/**
 * scripts/qa.mjs: browser QA harness, the §9.1 acceptance matrix (docs/DESIGN_SPEC.md §8, §9.1; docs/QA.md).
 * Drives the locally installed Chrome through playwright-core (plus Playwright's WebKit and Firefox for the font run,
 * and Firefox for the firefox group).
 *
 * Usage (against a running server; `npm run build && npx astro preview` serves dist/ on :4321):
 *   node scripts/qa.mjs [baseUrl] [--external] [--only=375,1440] [--checks=a,b] [--skip=a,b] [--jobs=4]
 *
 *   baseUrl     default http://localhost:4321/; the live site works too (https://audacity01.github.io/)
 *   --external  also fetch external links (they must answer < 400). A network error, a timeout or a 5xx is retried
 *               twice (1 s, then 3 s later); LinkedIn's 999, any 429 and a timeout that persists count as unknown
 *               (a note, not a failure); 404, 410 and every other status of 400 or more fail
 *   --only      limit the width lists of viewports, figures, axe, overflow, keyboard, forced, nojs, reduced and budget to these widths
 *   --checks    run only these check groups; --skip leaves groups out
 *   --jobs      parallel browser contexts for the axe and overflow matrices (default 4)
 *
 * Check groups (all run by default, in this order):
 *   viewports  console/requests, clipped content, hidden-after-scroll and screenshots at 320-1920; full-page
 *              snapshots of every page in both editions at 375 and 1440 (qa/screenshots/, for human review);
 *              short landscape phones (568x320, 667x320, 812x330, 844x340, touch): at scroll 0 the hero's primary
 *              CTA is wholly visible below the fixed header; at 1366x768, 1920x1080 and 2560x1440 (whatever
 *              --only says) the centre of every cover line hits its own link (the masthead glyphs never cover it)
 *   figures    /work/platform/ at 375, 768, 1024 and 1440: one figure.arch per published case study in its
 *              section#<slug> (none for a held case), each with exactly one accent; from 1024 the drawing
 *              (aria-hidden, no id, no filter) and the legend show; below 1024 they don't; at every width the
 *              caption and the step list the figure names in aria-describedby show
 *   axe        axe-core (wcag2a/aa, 21a/aa, 22aa, best-practice) on every page x 8 widths x Ink/Paper x full/reduced
 *              motion, after a scroll-through and a 1.5 s settle; console, overflow and visibility on every run, and
 *              no compound's no-wrap span (scripts/lib/compounds.mjs) a flex or grid item beside bare text
 *   overflow   no horizontal overflow at 320-2560, at 200% (640 @ DPR 2) and 400% zoom (320 @ DPR 4), every page
 *   links      every internal anchor resolves on every page; internal URLs answer 200 with a trailing slash;
 *              same-tab links; no duplicate ids; external links with --external
 *   seo        title, description, canonical (absent on 404), og:image 1200x630, JSON-LD (on a project's case page
 *              SoftwareApplication with softwareVersion == releases[0]; on /work/platform/ a TechArticle whose
 *              headline is the h1 and whose description is the meta description, naming no held case study), one
 *              h1, heading levels, no positive tabindex, robots.txt, sitemap-index.xml listing every case page,
 *              /work/platform/ and /code/, noindex on 404; on /code/ a CollectionPage (name = the h1, description =
 *              the meta description, url = the canonical) whose ItemList holds one SoftwareSourceCode per repository
 *              in src/data codeProjects (codeRepository, license, programmingLanguage, url = /code/#<slug>), and an
 *              element #<slug> per repository (each repository's GitHub homepage points there)
 *   notfound   /does-not-exist/ and /a/b/c/ answer 404 with the 404 page, root-absolute assets, no motion bundle
 *   reduced    OS reduce and the Motion toggle: all content visible, no motion/Lenis chunk, no running animation,
 *              nothing moving on its own, scroll-behavior auto; on / (with clipboard permissions) the demo's static
 *              frame pastes: its Copy, then 'Cross to Mac', shows .xing__paste
 *   toggle     ?qa=1: the Motion toggle reverts everything mid-page (no GSAP inline state, no held Web Animation),
 *              top-then-scroll leaves no GSAP state, the setting persists, a press while Lenis loads leaves no
 *              html.lenis, rapid toggling keeps one run, and Reduce, Full, Reduce with pauses (GSAP's ticker asleep in
 *              between) throws nothing and leaves no Lenis or live run
 *   coarse     375x667 touch, full motion: a below-fold [data-reveal], scrolled to just below the viewport (where
 *              kit.hold arms it), has its from-state, and reveals once scrolled into view
 *   budget     ?qa=1: ScrollTrigger.getAll().length <= 8 after a full scroll at 1440 (fine) and 375 (touch);
 *              after that scroll no [data-develop-art] keeps a scale (inline or computed) and no element is both
 *              [data-develop-art] and [data-parallax]; data-split <= 4 per page; no long task > 50 ms from
 *              motion/module init (load to motion-ready);
 *              ADVISORY, never a failure: the same long-task pass on a phone-class CPU, 412x823 touch, DevTools
 *              CPU throttling 4x, every task's main-thread CPU time x 4, printed and recorded as advisories
 *              (skipped when --only names no width below 1024)
 *   nojs       content visible, masthead final, anchors work, JS-only controls hidden, solid header when
 *              scrolled, the Index link reaches #site-index below 1024; then data-cv is removed for the full-page
 *              review screenshot (content-visibility would leave the unvisited blocks blank in it)
 *   keyboard   Tab through every page at 375 and 1440: skip link first, a focus ring on every stop (on the
 *              element or its ::before/::after), none obscured by the header, nothing inside aria-hidden, no traps
 *   focusview  1440, full motion with Lenis: after a section-link jump, Back to top and a wheel flick, Tab x3 and
 *              Shift+Tab x3 each leave focus inside the viewport and clear of the header within 500 ms
 *   forced     forced colours (light and dark): every visible .btn--primary label (also hovered) and the focused
 *              skip link contrast with what is painted behind them (Chromium's Canvas backplate)
 *   fonts      Chromium, WebKit and Firefox: html.fonts-ready within 5 s, exactly 2 font files, Mona preloaded;
 *              the main.ts backstop still sets fonts-ready with the head script's detection stubbed out
 *   transfer   §8 budgets: before-load transfer <= 135 KB (375x667 mobile UA, cold cache; the margin left is printed
 *              and recorded), HTML and inline CSS gzip, head inline JS, tier-1 JS, JS after a full scroll, font
 *              sizes, first-load images; the HTML of /work/platform/ and of /code/ <= 30 KB gzip each
 *   print      emulateMedia('print') at 1440 and 375 in both editions plus page.pdf(A4): no accent colour,
 *              external URLs printed, data-print contract, skills table, the project list (every project in
 *              src/data with its URL; a project whose link is withheld, with no repo or releases URL, prints
 *              without one), the case-study list (one line per published case study, with the URL of its section
 *              on /work/platform/ without its scheme), <= 3 pages; /work/platform/ in both editions at 1440 and 375: drawings,
 *              legends, Fig. W-0 and running heads not printed, captions and step lists printed, <= 6 pages;
 *              /code/ in both editions at 1440 and 375: one printed entry per repository with its URL, <= 3 pages; every
 *              page's PDF names the owner, e-mail and URL (print colophon), has no overprinted text, no 'FIG.'
 *              caption split over two pages and no section head ([data-print="keep"]) at the foot of a page; on /
 *              the Skills caption (FIG. 03) shares its page with the table's first row (text lines read back from
 *              the PDF itself)
 *   firefox    Firefox, home at 1440, full motion, ?qa=1: after motion-ready, PageDown through the page, then End
 *              and Home; any console warning or error fails (a scroll-linked positioning effect, for one). Then
 *              cold loads at 1440 and 375 (a fresh context each) that scroll straight after `load`, before
 *              motion-ready and before Lenis, as a visitor who scrolls at once: the same rule
 *              (FF_COLD_RUNS=<n> per width, default 3)
 *
 * Sizes use KB = 1000 bytes (as scripts/build-fonts.mjs). Writes qa/report.json, qa/screenshots/*.png and
 * qa/print-{ink,paper}.pdf. Exit code: 0 pass, 1 any failure, 2 setup error (no server, bad arguments).
 * Advisories (printed as "advisory ...", listed in report.json "advisories") are measurements outside the gate:
 * they never change the exit code.
 */
import { chromium, firefox, webkit } from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { constants as zlibConstants, gzipSync, inflateSync } from 'node:zlib';

const GROUPS = ['viewports', 'figures', 'axe', 'overflow', 'links', 'seo', 'notfound', 'reduced', 'toggle', 'coarse', 'budget', 'nojs', 'keyboard', 'focusview', 'forced', 'fonts', 'transfer', 'print', 'firefox'];

// ---------- CLI ----------
const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('node scripts/qa.mjs [baseUrl] [--external] [--only=375,1440] [--checks=a,b] [--skip=a,b] [--jobs=4]');
  console.log(`groups: ${GROUPS.join(', ')}  (details: docs/QA.md)`);
  process.exit(0);
}
const opt = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const list = (v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : null);
const BASE = (args.find((a) => /^https?:\/\//.test(a)) ?? 'http://localhost:4321/').replace(/\/?$/, '/');
const CHECK_EXTERNAL = args.includes('--external');
const ONLY = list(opt('only'))?.map(Number).filter((n) => Number.isFinite(n) && n > 0) ?? null;
const JOBS = Math.max(1, Math.min(8, Number(opt('jobs') ?? 4) || 4));
const chosen = list(opt('checks')) ?? GROUPS;
const skipped = list(opt('skip')) ?? [];
const unknownGroups = [...chosen, ...skipped].filter((g) => !GROUPS.includes(g));
if (unknownGroups.length) {
  console.error(`Unknown check group(s): ${unknownGroups.join(', ')}. Groups: ${GROUPS.join(', ')}`);
  process.exit(2);
}
const RUN = new Set(chosen.filter((g) => !skipped.includes(g)));

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) {
  console.error('No Chrome/Edge found. Set CHROME_PATH.');
  process.exit(2);
}

// ---------- Matrix and budgets ----------
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const SHOT_WIDTHS = [320, 375, 768, 1024, 1440, 1920];
const AXE_WIDTHS = [320, 375, 768, 1024, 1280, 1440, 1920, 2560];
const OVERFLOW_WIDTHS = [320, 360, 375, 390, 768, 1024, 1366, 1440, 1920, 2560];
const ZOOMS = [{ name: '200%', width: 640, height: 400, dpr: 2 }, { name: '400%', width: 320, height: 200, dpr: 4 }];
const EDITIONS = ['ink', 'paper'];
/**
 * §8 budgets, KB = 1000 bytes. beforeLoad and html were recalibrated on 2026-12-10 for the real résumé content
 * (DESIGN_SPEC §8, Appendix G rf-13): the merged build measured 128,164 B before load and 33,994 B of HTML
 * (gzip -9); each budget is that plus about 5%, rounded (they were 125 KB and 34 KB). Nothing is excluded from
 * either measurement; the other budgets are unchanged.
 */
const BUDGET = {
  beforeLoad: 135_000, html: 36_000, inlineCss: 16_000, headJs: 1_500, tier1Js: 10_000, jsTotal: 90_000,
  mona: 64_000, mono: 16_000, grain: 3_000, fontFiles: 2, fontsReadyMs: 5_000, scrollTriggers: 8, splits: 4, printPages: 3, longTaskMs: 50,
  /** /work/platform/ (DESIGN_SPEC Appendix H rw-4): its document, gzip -9 (inline CSS and the figure drawings in it),
   *  and its printed pages. */
  workHtml: 30_000, workPrintPages: 6,
  /** /code/ (DESIGN_SPEC Appendix I): its document, gzip -9, and its printed pages (both editions, 1440 and 375). */
  codeHtml: 30_000, codePrintPages: 3,
};
/** The client case studies' depth page (seo.WORK_PAGE_PATH; loadData() reads it from src/lib/seo.ts). */
const WORK_PAGE = '/work/platform/';
/** The public repositories' page (seo.CODE_PAGE_PATH; loadData() reads it from src/lib/seo.ts). */
const CODE_PAGE = '/code/';
/** figures: widths for /work/platform/ (the drawings show from 1024). */
const FIGURE_WIDTHS = [375, 768, 1024, 1440];
/** Tier-2 chunks (Vite names them after their entry modules). Reduced motion and the 404 page must request neither. */
const MOTION_CHUNK = /\/_astro\/(?:(?:motion|gsap|ScrollTrigger|SplitText|smooth-scroll)[^/]*|[^/]*\.motion\.[^/]*)\.js(?:[?#]|$)/i;
const LENIS_CHUNK = /\/_astro\/[^/]*lenis[^/]*\.js(?:[?#]|$)/i;
const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
/** The production origin: absolute links to it are internal, and are checked against BASE. */
const SITE_ORIGIN = 'https://audacity01.github.io';
/** §6.10 acceptance: these answer 404 with the 404 page. */
const NOT_FOUND_PROBES = ['does-not-exist/', 'a/b/c/'];

/** Short landscape phones (touch): the hero's primary CTA must clear the fixed header at scroll 0. */
const LANDSCAPES = [[568, 320], [667, 320], [812, 330], [844, 340]];
/** links: one request's timeout, and the waits before the two retries of a network error, a timeout or a 5xx. */
const LINK_TIMEOUT_MS = 20_000;
const LINK_RETRY_MS = [1_000, 3_000];
/** The phone-class long-task pass: viewport, DPR and DevTools CPU throttling rate. */
const SLOW_PHONE = { width: 412, height: 823, dpr: 1.75, cpu: 4 };

const heightFor = (w) => (w <= 360 ? 640 : w < 640 ? 812 : w < 1024 ? 1024 : w < 1440 ? 800 : w < 1920 ? 900 : w < 2560 ? 1080 : 1440);
const pick = (widths) => (ONLY ? widths.filter((w) => ONLY.includes(w)) : widths);
const urlOf = (path, query = '') => new URL(path.replace(/^\//, '') + query, BASE).href;
const slugOf = (path) => (path === '/' ? 'home' : path.replace(/^\/|\/$/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/-html$/, ''));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const firstLine = (e) => String(e?.message ?? e).split('\n')[0];
const gz = (buf) => gzipSync(buf, { level: 9 }).length;
const kb = (n) => `${(n / 1000).toFixed(1)} KB`;

// ---------- Output and failure bookkeeping ----------
const OUT = 'qa';
const SHOTS = join(OUT, 'screenshots');
rmSync(SHOTS, { recursive: true, force: true });
mkdirSync(SHOTS, { recursive: true });

const report = { base: BASE, chrome: executablePath, startedAt: new Date().toISOString(), groups: {}, pages: [], repeats: {}, failures: [], advisories: [] };
let current = 'setup';
const groupData = () => (report.groups[current] ??= { failures: [] });
function fail(msg) {
  report.failures.push(msg);
  groupData().failures.push(msg);
  console.log(`  FAIL ${msg}`);
}
/** Same issue seen in many runs (e.g. a missing asset on every page): report it once, count the repeats. */
function failOnce(key, msg) {
  if (report.repeats[key]) { report.repeats[key].count++; return; }
  report.repeats[key] = { count: 1, first: msg };
  fail(msg);
}
const note = (msg) => { (groupData().notes ??= []).push(msg); console.log(`  note ${msg}`); };
/** A finding outside the gate (the phone-class long-task pass): printed and recorded, never a failure. */
function advisory(msg) {
  report.advisories.push(msg);
  (groupData().advisories ??= []).push(msg);
  console.log(`  advisory ${msg}`);
}

// ---------- Browser plumbing ----------
function wire(page, bucket) {
  Object.assign(bucket, { console: [], pageErrors: [], failedRequests: [], requests: [] });
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    bucket.console.push({ type: m.type(), text: m.text(), url: m.location()?.url ?? '' });
  });
  page.on('pageerror', (e) => bucket.pageErrors.push(String(e?.stack ?? e)));
  page.on('request', (r) => bucket.requests.push(r.url()));
  page.on('response', (r) => { if (r.status() >= 400) bucket.failedRequests.push({ status: r.status(), url: r.url() }); });
  page.on('requestfailed', (r) => {
    const why = r.failure()?.errorText ?? '';
    if (!/ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(why)) bucket.failedRequests.push({ status: 'FAILED', url: r.url(), why });
  });
}

/** Console errors/warnings, uncaught errors and failed requests are failures. `probe` = a deliberate 404 URL. */
function judge(bucket, label, { probe } = {}) {
  for (const e of bucket.pageErrors) failOnce(`pageerror ${e.split('\n')[0]}`, `${label} page error: ${e.split('\n')[0]}`);
  for (const c of bucket.console) {
    if (probe && c.url === probe && /\b404\b/.test(c.text)) continue;
    failOnce(`console ${c.type} ${c.text} ${c.url}`, `${label} console [${c.type}] ${c.text}${c.url ? ` (${c.url})` : ''}`);
  }
  for (const r of bucket.failedRequests) {
    if (probe && r.url === probe && r.status === 404) continue;
    failOnce(`request ${r.status} ${r.url}`, `${label} request ${r.status} ${r.url}${r.why ? ` ${r.why}` : ''}`);
  }
}

/**
 * A Chromium context + page. motion: 'full' (OS no-preference), 'reduce' (OS setting) or 'toggle' (the site's Motion
 * toggle, stored in localStorage). edition: 'ink' | 'paper' (localStorage before load, like a returning visitor).
 * forced: 'light' | 'dark' emulates forced colours (a high-contrast theme) with that colour scheme.
 */
async function open(browser, o = {}) {
  const { width = 1440, height = heightFor(width), dpr = 1, touch = width < 1024, edition = 'ink', motion = 'full', js = true, ua, forced } = o;
  const ctx = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: dpr, isMobile: touch, hasTouch: touch,
    reducedMotion: motion === 'reduce' ? 'reduce' : 'no-preference', javaScriptEnabled: js,
    ...(ua ? { userAgent: ua } : {}),
    ...(forced ? { forcedColors: 'active', colorScheme: forced } : {}),
  });
  const prefs = {};
  if (edition === 'paper') prefs.edition = 'paper';
  if (motion === 'toggle') prefs.motion = 'reduce';
  if (Object.keys(prefs).length) {
    await ctx.addInitScript((p) => { try { for (const [k, v] of Object.entries(p)) localStorage.setItem(k, v); } catch { /* storage blocked */ } }, prefs);
  }
  const page = await ctx.newPage();
  const bucket = {};
  wire(page, bucket);
  return { ctx, page, bucket };
}

/** Runs `worker` over `items` with at most `n` in flight. */
async function pool(items, n, worker) {
  let next = 0;
  const lanes = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      await worker(item);
    }
  });
  await Promise.all(lanes);
}

/** Waits until the motion runtime has settled (motion-ready), or it can't start (reduce, 404, failure). */
async function motionSettled(page, timeout = 8000) {
  await page.waitForFunction(() => {
    const h = document.documentElement;
    return h.classList.contains('motion-ready') || h.classList.contains('motion-failed') || h.dataset.motion !== 'full' || document.body?.dataset.page === '404' || !h.classList.contains('js');
  }, null, { timeout, polling: 100 }).catch(() => {});
}

/** Scrolls through the page in 80%-viewport steps (fires reveals and lazy modules), then back to the top. */
async function sweep(page, { pause = 120, back = true } = {}) {
  await page.evaluate(async ({ pause, back }) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const step = Math.max(160, Math.round(innerHeight * 0.8));
    for (let y = 0, i = 0; y < document.documentElement.scrollHeight - innerHeight && i < 250; y += step, i++) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await wait(pause);
    }
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    await wait(pause * 4);
    if (back) { window.scrollTo({ top: 0, behavior: 'instant' }); await wait(pause * 2); }
  }, { pause, back });
}

/** Resolves once scrollY has been stable for 3 frames (focus scrolling can be smooth). */
async function scrollSettled(page) {
  await page.evaluate(() => new Promise((resolve) => {
    let last = -1, stable = 0, frames = 0;
    const tick = () => {
      frames++;
      if (scrollY === last) stable++; else { stable = 0; last = scrollY; }
      if (stable >= 3 || frames > 90) resolve(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
}

/**
 * The edge-crossing demo's static frame (reduced motion) still tells its story: with clipboard permissions granted,
 * its Copy and then 'Cross to Mac' must show the paste on the Mac (.xing__paste visible).
 */
async function demoPastes(page, ctx, label) {
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin }).catch(() => {});
  const figure = page.locator('figure.xing').first();
  if (!(await figure.count())) { fail(`${label} no edge-crossing demo (figure.xing) on /`); return; }
  try {
    await figure.scrollIntoViewIfNeeded();
    const cross = figure.locator('[data-xing-action="cross"]').first();
    await page.waitForFunction((el) => el && el.getAttribute('aria-disabled') !== 'true' && !el.hasAttribute('data-await-module'), await cross.elementHandle(), { timeout: 8000, polling: 100 })
      .catch(() => { throw new Error('the demo controls never became active (its module did not mount)'); });
    await figure.locator('[data-copy]').first().click();
    await page.waitForTimeout(300);
    await cross.click();
    await page.waitForTimeout(1000);
    const paste = await figure.locator('.xing__paste').first().evaluate((el) => ({
      hidden: el.hidden,
      visible: el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 0,
    }));
    if (paste.hidden || !paste.visible) fail(`${label} demo: Copy, then 'Cross to Mac', does not show the paste (.xing__paste ${paste.hidden ? 'hidden' : 'not visible'})`);
    (groupData().demoPaste ??= []).push({ label, ...paste });
  } catch (e) {
    fail(`${label} demo paste check: ${firstLine(e)}`);
  }
}

/** Focuses the first visible Motion toggle and presses Enter (keyboard activation, header stays revealed). */
async function pressMotionToggle(page) {
  const btn = page.locator('[data-toggle="motion"]').filter({ visible: true }).first();
  await btn.focus({ timeout: 5000 });
  await page.keyboard.press('Enter');
}

// ---------- In-page probes (serialised into the page: each must be self-contained) ----------

/** Text-bearing elements in <main> that are invisible: opacity ~0, visibility hidden or fully clipped. */
function inPageHidden() {
  const out = [];
  for (const el of document.querySelectorAll('main :is(h1, h2, h3, h4, p, li, dt, dd, th, td, figcaption, a, button)')) {
    if (!el.textContent?.trim()) continue;
    if (el.closest('[aria-hidden="true"], [hidden], .visually-hidden, dialog:not([open]), details:not([open])')) continue;
    let node = el, hidden = false;
    while (node && node !== document.body) {
      const cs = getComputedStyle(node);
      if (cs.display === 'none') { hidden = false; break; }   // intentionally not rendered (responsive or print variant)
      if (parseFloat(cs.opacity) < 0.05 || cs.visibility === 'hidden' || /inset\([^)]*100%/.test(cs.clipPath)) { hidden = true; break; }
      node = node.parentElement;
    }
    if (hidden) out.push(`${el.tagName.toLowerCase()}: "${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 60)}"`);
    if (out.length > 20) break;
  }
  return out;
}

/**
 * A compound's no-wrap span (the build's, scripts/lib/compounds.mjs) whose parent is a flex or grid container and
 * also holds bare text: the parent then lays out each text run as an item of its own, so the line splits around the
 * compound. The component must wrap that text in one element.
 */
function inPageCompoundItems() {
  const d = (el) => `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/s+/).slice(0, 2).join('.')}` : ''}`;
  const out = [];
  for (const span of document.querySelectorAll('.nw')) {
    const parent = span.parentElement;
    if (!parent || !/flex|grid/.test(getComputedStyle(parent).display)) continue;
    if (![...parent.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim())) continue;
    out.push(`${d(parent)}: "${span.textContent}"`);
    if (out.length >= 8) break;
  }
  return out;
}

/**
 * Horizontal overflow. html/body use overflow-x: clip, so scrollWidth alone can't see content that is cut off at the
 * viewport edge: also report elements that straddle an edge (or sit past the right edge) without a clipping ancestor
 * that itself fits the viewport.
 */
function inPageOverflow() {
  const d = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
  const root = document.documentElement;
  const vw = root.clientWidth;
  const found = [];
  /** True when the nearest horizontally clipping ancestor (below body) exists and itself fits the viewport. */
  const clippedInside = (el) => {
    for (let a = el; a && a !== document.body && a !== root; a = a.parentElement) {
      const acs = getComputedStyle(a);
      if (acs.overflowX !== 'visible' || /paint|strict|content/.test(acs.contain)) {
        const ar = a.getBoundingClientRect();
        return ar.left >= -1 && ar.right <= vw + 1;
      }
    }
    return false;
  };
  const cut = (r) => (r.left < vw - 1 && r.right > vw + 1) || (r.left < -1 && r.right > 1);
  // Boxes that straddle an edge (or sit past the right edge).
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const pastRight = r.left >= vw + 1;
    if (!cut(r) && !pastRight) continue;
    if (found.some((f) => f.el.contains(el))) continue;
    if (el.closest('.visually-hidden, [hidden], [data-print="only"]')) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden') continue;
    if (pastRight && (cs.position === 'absolute' || cs.position === 'fixed')) continue;   // parked off-canvas
    if (el.parentElement && clippedInside(el.parentElement)) continue;
    found.push({ el, r });
    if (found.length >= 12) break;
  }
  // Text that runs out of its own box past an edge (nowrap, long words): box checks can't see it.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
  const range = document.createRange();
  for (let n = walker.nextNode(), budget = 4000; n && budget > 0 && found.length < 12; n = walker.nextNode(), budget--) {
    const el = n.parentElement;
    if (!el || found.some((f) => f.el.contains(el)) || el.closest('.visually-hidden, [hidden], [data-print="only"], script, style, noscript, template')) continue;
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (!r.width || !cut(r)) continue;
    if (getComputedStyle(el).visibility === 'hidden' || clippedInside(el)) continue;
    found.push({ el, r, text: true });
  }
  return {
    scrollWidth: root.scrollWidth,
    clientWidth: vw,
    offenders: found.map(({ el, r, text }) => `${d(el)}${text ? ' (text)' : ''} [${Math.round(r.left)}..${Math.round(r.right)}]`),
  };
}

/** The focused element: identity, visibility, focus indicator, and whether the fixed header covers it. */
function inPageFocus() {
  const d = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return { none: true };
  if (!el.hasAttribute('data-qa-focus')) el.setAttribute('data-qa-focus', String((window.__qaFocus = (window.__qaFocus ?? 0) + 1)));
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const hdr = document.querySelector('body > header, header.hdr');
  const inHeader = !!hdr?.contains(el);
  // Hit-test the centre and four inset corners: obscured = the header is on top at the centre, or nothing of the
  // element is on top wherever it is on screen (2.4.11 "entirely hidden"); partly = some points covered.
  let obscured = false, partly = false;
  if (hdr && !inHeader && r.width > 0 && r.height > 0) {
    const hcs = getComputedStyle(hdr);
    if (hcs.visibility !== 'hidden' && /fixed|sticky/.test(hcs.position) && hdr.getBoundingClientRect().bottom > 0) {
      const inset = Math.min(2, r.width / 4, r.height / 4);
      const points = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + inset, r.top + inset], [r.right - inset, r.top + inset], [r.left + inset, r.bottom - inset], [r.right - inset, r.bottom - inset]];
      let covered = 0, own = 0, centreCovered = false;
      points.forEach(([x, y], i) => {
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return;
        const top = document.elementFromPoint(x, y);
        if (!top) return;
        if (el === top || el.contains(top)) own++;
        else if (hdr.contains(top)) { covered++; if (i === 0) centreCovered = true; }
      });
      obscured = centreCovered || (covered > 0 && own === 0);
      partly = covered > 0 && !obscured;
    }
  }
  const alpha = (c) => { const m = c.match(/[\d.]+/g); return m && m.length === 4 ? Number(m[3]) : c === 'transparent' ? 0 : 1; };
  const ringOf = (s) => (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 && alpha(s.outlineColor) > 0) || (!!s.boxShadow && s.boxShadow !== 'none');
  // The ring may be drawn by the element or by its ::before/::after (a stretched card link outlines its overlay).
  let ringOn = ringOf(cs) ? 'self' : null;
  for (const pseudo of ['::after', '::before']) {
    if (ringOn) break;
    const ps = getComputedStyle(el, pseudo);
    if (ps.content !== 'none' && ps.content !== 'normal' && ps.display !== 'none' && ringOf(ps)) ringOn = pseudo;
  }
  return {
    id: el.getAttribute('data-qa-focus'),
    desc: d(el),
    text: (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40),
    skip: el.matches('a[href="#main"], .skip'),
    visible: r.width > 0 && r.height > 0,
    inViewport: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
    ring: !!ringOn,
    ringOn,
    outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
    inHidden: !!el.closest('[aria-hidden="true"]'),
    obscured,
    partly,
  };
}

/**
 * Waits `ms`, then reports where the focused element is: inside the band between the fixed header's bottom edge
 * and the viewport's bottom edge (a box taller than the band only has to reach into it), or in a fixed box or an
 * open dialog, which page scrolling never moves.
 */
async function inPageFocusLanded(ms) {
  await new Promise((r) => setTimeout(r, ms));
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return { ok: true, desc: 'body', text: '' };
  const desc = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
  const text = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30);
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if ((n instanceof HTMLDialogElement && n.open) || getComputedStyle(n).position === 'fixed') return { ok: true, pinned: true, desc, text };
  }
  const r = el.getBoundingClientRect();
  const hdr = document.querySelector('body > header, header.hdr');
  const top = Math.max(0, hdr ? hdr.getBoundingClientRect().bottom : 0);
  const vh = innerHeight;
  const ok = r.height <= vh - top ? r.top >= top - 1 && r.bottom <= vh + 1 : r.bottom > top && r.top < vh;
  return { ok, desc, text, top: Math.round(r.top), bottom: Math.round(r.bottom), header: Math.round(top), vh, y: Math.round(scrollY) };
}

/**
 * Forced colours: the label colour of each visible element matching `sel` against what is painted behind the label.
 * With forced-color-adjust: auto, Chromium paints a Canvas "backplate" behind every text run, whatever the box's
 * own background; with none, the label sits on the nearest opaque background. Returns WCAG ratios.
 */
function inPageForcedText(sel) {
  const d = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
  const rgb = (s) => (s.match(/[\d.]+/g) ?? []).map(Number);
  const lum = (c) => {
    const [r, g, b] = c.slice(0, 3).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const probe = document.createElement('span');
  probe.style.cssText = 'position: absolute; forced-color-adjust: none; color: Canvas';
  document.body.append(probe);
  const canvas = rgb(getComputedStyle(probe).color);
  probe.remove();
  const behind = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const c = rgb(getComputedStyle(n).backgroundColor);
      if (c.length === 3 || (c.length === 4 && c[3] >= 0.5)) return c;
    }
    return canvas;
  };
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const label = el.querySelector('.btn__label') ?? el;
    const cs = getComputedStyle(label);
    const fg = rgb(cs.color);
    const backplate = cs.forcedColorAdjust !== 'none';
    const bg = backplate ? canvas : behind(label);
    out.push({
      desc: d(el),
      text: (label.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30),
      color: cs.color,
      behind: `rgb(${bg.slice(0, 3).join(', ')})${backplate ? ' (backplate)' : ''}`,
      box: getComputedStyle(el).backgroundColor,
      ratio: Math.round(ratio(fg, bg) * 100) / 100,
    });
  }
  return out;
}

/**
 * Inline opacity/transform/clip-path left on elements (split into GSAP-touched and others). GSAP's revert keeps
 * `translate/rotate/scale: none` on elements it transformed (it neutralises the individual transform properties);
 * those move and hide nothing, so they are returned apart as `neutral`.
 */
function inPageInlineMotion() {
  const d = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
  const gsapLeft = [], other = [], neutral = [];
  for (const el of document.querySelectorAll('[style]')) {
    const props = ['opacity', 'transform', 'translate', 'scale', 'rotate', 'clip-path'].filter((p) => el.style.getPropertyValue(p));
    if (!props.length) continue;
    const line = `${d(el)} {${props.map((p) => `${p}: ${el.style.getPropertyValue(p)}`).join('; ')}}`;
    const inert = props.every((p) => ['translate', 'scale', 'rotate'].includes(p) && el.style.getPropertyValue(p).trim() === 'none');
    (inert ? neutral : '_gsap' in el ? gsapLeft : other).push(line);
  }
  return { gsapLeft, other, neutral };
}

/** [data-develop-art] elements whose scale is not 1 (computed scale, computed transform or an inline scale()), and
 *  elements that are both [data-develop-art] and [data-parallax]. */
function inPageDevelopArt() {
  const d = (el) => {
    const cls = typeof el.className === 'string' ? el.className : el.className?.baseVal ?? '';
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls.trim() ? `.${cls.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
  };
  const scaled = [];
  for (const el of document.querySelectorAll('[data-develop-art]')) {
    const cs = getComputedStyle(el);
    const m = cs.transform === 'none' ? null : new DOMMatrixReadOnly(cs.transform);
    const sx = m ? Math.hypot(m.a, m.b) : 1, sy = m ? Math.hypot(m.c, m.d) : 1;
    const scale = cs.scale === 'none' ? [1] : cs.scale.split(/\s+/).map(Number);
    const inline = el.getAttribute('style') ?? '';
    if (Math.abs(sx - 1) > 1e-3 || Math.abs(sy - 1) > 1e-3 || scale.some((v) => Math.abs(v - 1) > 1e-3) || /scale\(/.test(inline)) {
      scaled.push(`${d(el)} (scale ${cs.scale}, transform ${cs.transform}${inline ? `, style "${inline.slice(0, 80)}"` : ''})`);
    }
  }
  return { scaled, both: [...document.querySelectorAll('[data-develop-art][data-parallax]')].map(d) };
}

/** Web Animations made by script (not CSS animations or transitions) that still apply: paused, running or filling. */
function inPageScriptAnimations() {
  const d = (el) => (el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}` : '(none)');
  return document.getAnimations()
    .filter((a) => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition) && a.playState !== 'idle' && a.playState !== 'finished')
    .map((a) => `${d(a.effect?.target)}${a.effect?.pseudoElement ?? ''} (${a.playState})`);
}

/** CSS/Web animations still running on a time-based timeline (scroll-driven ones are user-driven state). */
function inPageRunning() {
  const d = (el) => (el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}` : '(none)');
  return document.getAnimations()
    .filter((a) => a.playState === 'running' && (!a.timeline || a.timeline instanceof DocumentTimeline))
    .map((a) => ({ a, t: a.effect?.getComputedTiming?.() ?? {} }))
    .filter(({ t }) => t.duration === Infinity || t.iterations === Infinity || Number(t.duration) > 0.01)
    .map(({ a, t }) => ({
      name: a.animationName || a.transitionProperty || a.id || a.constructor.name,
      target: d(a.effect?.target),
      duration: t.duration === Infinity ? 'infinite' : t.duration,
      iterations: t.iterations === Infinity ? 'infinite' : t.iterations,
    }));
}

/** Records DOM changes inside <main> for `ms` without user input (clock and live regions excluded). */
function inPageMutations(ms) {
  return new Promise((resolve) => {
    const d = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
    const hits = new Set();
    const mo = new MutationObserver((records) => {
      for (const m of records) {
        const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
        if (!el || el.closest('[data-clock], [aria-live], #announcer')) continue;
        // Module wiring (a lazy module mounting and enabling its controls) and the release of deferred rendering
        // (core/deferred.ts removes data-cv after load) are not motion.
        if (/^(data-qa|data-module-mounted|data-await-module|data-cv|aria-disabled|aria-label|aria-describedby|aria-roledescription|role|tabindex)/.test(m.attributeName ?? '')) continue;
        hits.add(`${d(el)} ${m.type}${m.attributeName ? `:${m.attributeName}` : ''}`);
      }
    });
    mo.observe(document.querySelector('main') ?? document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    setTimeout(() => { mo.disconnect(); resolve([...hits].slice(0, 15)); }, ms);
  });
}

/**
 * seo on /work/platform/: its TechArticle node (seo.techArticleLd()). headline = the h1's text (word joiners
 * dropped), description = the meta description = derive.workPageDescription() (it names no held case study), url =
 * the canonical, author = the owner, isPartOf = the WebSite node, `about` and `keywords` set, and no dates (client
 * work is dated by the year in the page's kicker only).
 */
function techArticle(label, d, nodes, data) {
  const plain = (t) => String(t ?? '').replace(/[\u2060\u00AD]/g, '').replace(/\s+/g, ' ').trim();
  const art = nodes.find((n) => [n['@type']].flat().includes('TechArticle'));
  if (!art) { fail(`${label} JSON-LD has no TechArticle node`); return; }
  if (nodes.some((n) => [n['@type']].flat().includes('SoftwareApplication'))) fail(`${label} JSON-LD has a SoftwareApplication node (this page is an article, not software)`);
  if (plain(art.headline) !== plain(d.h1[0])) fail(`${label} TechArticle.headline "${art.headline}" is not the h1 "${plain(d.h1[0])}"`);
  if (plain(art.description) !== plain(d.description)) fail(`${label} TechArticle.description is not the meta description`);
  if (data && plain(art.description) !== plain(data.work.description)) fail(`${label} TechArticle.description is not derive.workPageDescription()`);
  for (const held of data?.work.held ?? []) {
    for (const name of held.names) {
      for (const [what, text] of [['meta description', d.description], ['TechArticle.description', art.description]]) {
        if (plain(text).toLowerCase().includes(name.toLowerCase())) fail(`${label} the ${what} names the held case study "${name}"`);
      }
    }
  }
  const canonical = d.canonicals[0] ? new URL(d.canonicals[0], BASE).href : null;
  if (art.url !== `${SITE_ORIGIN}${data?.work.path ?? WORK_PAGE}` || (canonical && art.url !== canonical)) fail(`${label} TechArticle.url ${art.url} is not the canonical URL`);
  if (!art.author?.name || (data?.profile?.name && art.author.name !== data.profile.name)) fail(`${label} TechArticle.author does not name the owner (${JSON.stringify(art.author)})`);
  const websiteId = data?.work.websiteId ?? `${SITE_ORIGIN}/#website`;
  if (art.isPartOf?.['@id'] !== websiteId) fail(`${label} TechArticle.isPartOf is not the WebSite node ${websiteId}`);
  if (!Array.isArray(art.about) || !art.about.length || art.about.some((a) => !a?.name)) fail(`${label} TechArticle.about is not a list of named things`);
  if (typeof art.keywords !== 'string' || !art.keywords.trim()) fail(`${label} TechArticle.keywords is missing`);
  const dated = Object.keys(art).filter((k) => /^date|Date$|^temporal/i.test(k));
  if (dated.length) fail(`${label} TechArticle carries dates (${dated.join(', ')}): client work is dated by year only, in the kicker`);
}

/**
 * seo on /code/: its CollectionPage (seo.codePageLd()). name = the h1, description = the meta description, url = the
 * canonical, joined to the WebSite node, no dates; mainEntity an ItemList with one SoftwareSourceCode per repository
 * of src/data codeProjects, in order, each with its codeRepository, an SPDX licence URL, its languages and
 * url = /code/#<slug>, and a targetProduct (a SoftwareApplication whose downloadUrl is the package page) exactly when
 * its package is published; and the page has an element with each slug as its id (the GitHub homepage of each
 * repository) and, for a published package, a link to its page.
 */
function codeCollection(label, d, nodes, data) {
  const plain = (t) => String(t ?? '').replace(/[\u2060\u00AD]/g, '').replace(/\s+/g, ' ').trim();
  const page = nodes.find((n) => [n['@type']].flat().includes('CollectionPage'));
  if (!page) { fail(`${label} JSON-LD has no CollectionPage node`); return; }
  if (plain(page.name) !== plain(d.h1[0])) fail(`${label} CollectionPage.name "${page.name}" is not the h1 "${plain(d.h1[0])}"`);
  if (plain(page.description) !== plain(d.description)) fail(`${label} CollectionPage.description is not the meta description`);
  const canonical = d.canonicals[0] ? new URL(d.canonicals[0], BASE).href : null;
  const url = `${SITE_ORIGIN}${data?.code.path ?? CODE_PAGE}`;
  if (page.url !== url || (canonical && page.url !== canonical)) fail(`${label} CollectionPage.url ${page.url} is not the canonical URL`);
  if (page.isPartOf?.['@id'] !== `${SITE_ORIGIN}/#website`) fail(`${label} CollectionPage.isPartOf is not the WebSite node`);
  if (Object.keys(page).some((k) => /date/i.test(k))) fail(`${label} CollectionPage carries dates`);
  const list = page.mainEntity;
  if (list?.['@type'] !== 'ItemList' || !Array.isArray(list.itemListElement)) { fail(`${label} CollectionPage.mainEntity is not an ItemList`); return; }
  const items = list.itemListElement.map((e) => e?.item ?? {});
  if (list.numberOfItems !== items.length) fail(`${label} ItemList.numberOfItems ${list.numberOfItems} != its ${items.length} items`);
  const repos = data?.code.repos ?? null;
  if (repos && items.length !== repos.length) fail(`${label} ItemList has ${items.length} items for ${repos.length} repositories in src/data codeProjects`);
  items.forEach((item, i) => {
    const at = `${label} ItemList item ${i + 1}`;
    if (item['@type'] !== 'SoftwareSourceCode') fail(`${at} is a ${item['@type']}, not a SoftwareSourceCode`);
    if (!/^https:\/\/github\.com\/Audacity01\/[\w.-]+$/.test(String(item.codeRepository ?? ''))) fail(`${at} codeRepository "${item.codeRepository}" is not a repository of Audacity01`);
    if (!/^https:\/\/spdx\.org\/licenses\/[\w.-]+\.html$/.test(String(item.license ?? ''))) fail(`${at} license "${item.license}" is not an SPDX licence URL`);
    if (![item.programmingLanguage].flat().filter(Boolean).length) fail(`${at} has no programmingLanguage`);
    const repo = repos?.[i];
    if (repo) {
      if (item.codeRepository !== repo.repo) fail(`${at} codeRepository ${item.codeRepository} is not ${repo.repo}`);
      if (item.url !== `${url}#${repo.slug}`) fail(`${at} url ${item.url} is not ${url}#${repo.slug}`);
      if (!d.ids.includes(repo.slug)) fail(`${label} no element #${repo.slug} (the GitHub homepage of ${repo.repo} points there)`);
      const product = item.targetProduct;
      if (repo.package) {
        if (product?.['@type'] !== 'SoftwareApplication' || product.downloadUrl !== repo.package) fail(`${at} targetProduct is not a SoftwareApplication with downloadUrl ${repo.package}`);
        if (!d.links?.some((l) => l.href === repo.package)) fail(`${label} no link to the package page ${repo.package} of ${repo.slug}`);
      } else if (product) fail(`${at} has a targetProduct, but ${repo.slug} publishes no package`);
    }
  });
}

// ---------- Shared crawl (links, seo, notfound) ----------
let crawlCache = null;
async function crawlPages(browser, pages) {
  if (crawlCache) return crawlCache;
  crawlCache = new Map();
  const { ctx, page, bucket } = await open(browser, { width: 1440 });
  try {
    for (const path of pages) crawlCache.set(path, await crawlOne(page, path));
    judge(bucket, '[crawl]');
  } finally {
    await ctx.close();
  }
  return crawlCache;
}

async function crawlOne(page, path) {
  const res = await page.goto(urlOf(path), { waitUntil: 'networkidle' });
  const data = await page.evaluate(() => {
    const meta = (sel, attr = 'content') => document.querySelector(sel)?.getAttribute(attr) ?? null;
    const metas = (sel) => [...document.querySelectorAll(sel)].map((m) => m.getAttribute('content') ?? m.getAttribute('href'));
    return {
      lang: document.documentElement.lang,
      title: document.title,
      description: meta('meta[name="description"]'),
      canonicals: metas('link[rel="canonical"]'),
      robots: meta('meta[name="robots"]'),
      viewport: meta('meta[name="viewport"]'),
      ogUrl: meta('meta[property="og:url"]'),
      ogType: meta('meta[property="og:type"]'),
      ogImage: meta('meta[property="og:image"]'),
      ogW: meta('meta[property="og:image:width"]'),
      ogH: meta('meta[property="og:image:height"]'),
      jsonld: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent ?? ''),
      h1: [...document.querySelectorAll('h1')].map((h) => h.textContent.trim().replace(/\s+/g, ' ')),
      levels: [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((h) => Number(h.tagName[1])),
      positiveTabindex: [...document.querySelectorAll('[tabindex]')].filter((e) => e.tabIndex > 0).length,
      ids: [...document.querySelectorAll('[id]')].map((e) => e.id),
      page: document.body?.dataset.page ?? null,
      links: [...document.querySelectorAll('a[href]')].map((a) => ({
        href: a.getAttribute('href'), abs: a.href, target: a.target, rel: a.rel,
        text: (a.textContent || a.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40),
      })),
    };
  });
  return { ...data, status: res?.status() ?? 0 };
}

/**
 * src/data (erasable TS, imported through Node's type stripping), for the checks the spec states in data terms:
 * "every project" in print, softwareVersion == releases[0], the case pages in the sitemap, the owner's name and
 * e-mail in the print colophon. Null when unreadable
 * (the checks then fall back to what the page shows).
 */
async function loadData() {
  try {
    const [{ projects, codeProjects }, { caseStudies }, { profile }, { workCases }, derive, seo] = await Promise.all([
      import(new URL('../src/data/projects.ts', import.meta.url).href),
      import(new URL('../src/data/case-studies/index.ts', import.meta.url).href),
      import(new URL('../src/data/profile.ts', import.meta.url).href),
      import(new URL('../src/data/work.ts', import.meta.url).href),
      import(new URL('../src/lib/derive.ts', import.meta.url).href),
      import(new URL('../src/lib/seo.ts', import.meta.url).href),
    ]);
    const casePaths = projects.filter((p) => p.caseStudy && caseStudies[p.caseStudy]).map((p) => `/work/${caseStudies[p.caseStudy].slug}/`);
    // The client case studies (src/data/work.ts): a published one has a row on / and a section on the depth page;
    // a held one appears nowhere.
    const plain = (t) => String(t).replace(/[\u2060\u00AD]/g, '');
    const work = {
      path: seo.WORK_PAGE_PATH,
      description: derive.workPageDescription(),
      websiteId: seo.WEBSITE_ID,
      published: derive.publishedCases().map((c) => ({ slug: c.slug, index: c.index, title: plain(c.title.text) })),
      held: workCases.filter((c) => c.hold).map((c) => ({ slug: c.slug, names: [plain(c.name), plain(c.short)] })),
    };
    // The public repositories (projects.ts codeProjects) on /code/: one card, anchor and print entry each.
    const code = {
      path: seo.CODE_PAGE_PATH,
      repos: codeProjects.map((p) => ({ slug: p.slug, name: p.name, repo: p.links.repo, package: p.links.package ?? null, license: p.license, languages: [...p.languages] })),
    };
    return { projects, caseStudies, casePaths, profile, work, code };
  } catch (e) {
    note(`src/data could not be imported (${firstLine(e)}); data-based checks fall back to the page`);
    return null;
  }
}

/** Pages to test: '/', every sitemap URL (mapped onto BASE), and /404.html. */
async function discoverPages(browser) {
  const found = new Set(['/']);
  const ctx = await browser.newContext();
  try {
    const xml = async (url) => {
      const r = await ctx.request.get(url, { timeout: 15000, failOnStatusCode: false });
      return r.ok() ? r.text() : '';
    };
    const index = await xml(urlOf('/sitemap-index.xml'));
    const maps = [...index.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => urlOf(new URL(m[1]).pathname));
    for (const map of maps) {
      const body = await xml(map);
      for (const m of body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) found.add(new URL(m[1]).pathname);
    }
    report.sitemap = [...found].filter((p) => p !== '/');
  } catch (e) {
    note(`sitemap discovery failed (${firstLine(e)}); testing / and /404.html only`);
  } finally {
    await ctx.close();
  }
  return ['/', ...[...found].filter((p) => p !== '/' && p !== '/404.html').sort(), '/404.html'];
}

// =====================================================================================================
// Check groups
// =====================================================================================================
const CHECKS = {
  // ---------- Per-viewport screenshots, console, clipping, visibility (home, Ink, full motion) ----------
  async viewports({ browser, pages }) {
    for (const width of pick(SHOT_WIDTHS)) {
      const label = `[${width}]`;
      const { ctx, page, bucket } = await open(browser, { width });
      try {
        const t0 = Date.now();
        await page.goto(BASE, { waitUntil: 'networkidle' });
        const loadMs = Date.now() - t0;
        await page.waitForTimeout(1500);   // intro choreography
        await page.screenshot({ path: join(SHOTS, `${width}-hero.png`) });
        // Fold screenshots, scrolling in viewport-height steps so reveals fire.
        const total = await page.evaluate(() => document.documentElement.scrollHeight);
        const vh = page.viewportSize().height;
        const steps = Math.min(14, Math.ceil(total / vh) + 1);
        for (let i = 0; i < steps; i++) {
          const y = Math.round((i * (total - vh)) / Math.max(1, steps - 1));
          await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
          await page.waitForTimeout(650);
          await page.screenshot({ path: join(SHOTS, `${width}-fold${String(i).padStart(2, '0')}.png`) });
        }
        const overflow = await page.evaluate(inPageOverflow);
        const hidden = await page.evaluate(inPageHidden);
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(SHOTS, `${width}-full.png`), fullPage: true }).catch((e) => note(`${label} full-page screenshot: ${firstLine(e)}`));
        (groupData().runs ??= {})[width] = { loadMs, folds: steps, overflow, hidden };
        if (overflow.scrollWidth > overflow.clientWidth || overflow.offenders.length) fail(`${label} horizontal overflow (scrollWidth ${overflow.scrollWidth}/${overflow.clientWidth}): ${overflow.offenders.join(', ')}`);
        for (const h of hidden) fail(`${label} content still hidden after scroll: ${h}`);
        judge(bucket, label);
        console.log(`  ${width}: load ${loadMs} ms, ${steps} folds`);
      } finally {
        await ctx.close();
      }
    }
    // Short landscape phones: at scroll 0 the hero's primary CTA (the first link of #top .deck__ctas) is wholly
    // visible below the fixed header, all of its height (the hero must not push it under the fold or the header).
    for (const [width, height] of ONLY ? LANDSCAPES.filter(([w]) => ONLY.includes(w)) : LANDSCAPES) {
      const label = `[landscape ${width}x${height} touch]`;
      const { ctx, page, bucket } = await open(browser, { width, height, touch: true });
      try {
        await page.goto(BASE, { waitUntil: 'networkidle' });
        await motionSettled(page);
        await page.waitForTimeout(600);
        const r = await page.evaluate(() => {
          const cta = document.querySelector('#top .deck__ctas a');
          if (!cta) return null;
          const box = cta.getBoundingClientRect();
          const header = document.querySelector('body > header')?.getBoundingClientRect();
          return { top: box.top, bottom: box.bottom, headerBottom: header ? header.bottom : 0, vh: innerHeight, scrollY, text: cta.textContent?.trim().replace(/\s+/g, ' ').slice(0, 40) };
        });
        if (!r) fail(`${label} no hero CTA (#top .deck__ctas a)`);
        else if (r.scrollY !== 0) fail(`${label} the page did not open at scroll 0 (scrollY ${r.scrollY})`);
        else if (r.top < r.headerBottom - 0.5 || r.bottom > r.vh + 0.5) {
          fail(`${label} hero CTA "${r.text}" spans ${Math.round(r.top)}-${Math.round(r.bottom)} px; it must sit wholly between the header (bottom ${Math.round(r.headerBottom)} px) and the viewport's bottom edge (${r.vh} px)`);
        }
        (groupData().landscapes ??= []).push({ width, height, ...r });
        judge(bucket, label);
        if (r) console.log(`  ${width}x${height}: CTA ${Math.round(r.top)}-${Math.round(r.bottom)} px, header ${Math.round(r.headerBottom)} px`);
      } catch (e) {
        fail(`${label} ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
    }
    // The cover lines are links on top of the masthead's overflowing glyphs: at common desktop sizes (whatever
    // --only says) the centre of every cover line, scrolled into view, must hit that line's own link.
    for (const [width, height] of [[1366, 768], [1920, 1080], [2560, 1440]]) {
      const label = `[cover lines ${width}x${height}]`;
      const { ctx, page, bucket } = await open(browser, { width, height, touch: false });
      try {
        await page.goto(BASE, { waitUntil: 'networkidle' });
        await motionSettled(page);
        const missed = await page.evaluate(() => [...document.querySelectorAll('#top .cover__item > a')].flatMap((a) => {
          a.scrollIntoView({ block: 'center', behavior: 'instant' });
          const r = a.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return hit?.closest('a') === a ? [] : [`"${a.textContent?.trim().replace(/\s+/g, ' ').slice(0, 30)}" is covered by ${hit ? hit.tagName.toLowerCase() + (hit.className ? '.' + String(hit.className).split(' ')[0] : '') : 'nothing'}`];
        }));
        for (const m of missed) fail(`${label} cover line ${m}`);
        judge(bucket, label);
      } catch (e) {
        fail(`${label} ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
    }
    // Full-page snapshots of every page in both editions, for human review (§9.1 "Visual snapshots").
    for (const width of pick([375, 1440])) {
      for (const edition of EDITIONS) {
        for (const path of pages) {
          const { ctx, page, bucket } = await open(browser, { width, edition });
          try {
            await page.goto(urlOf(path), { waitUntil: 'networkidle' });
            await motionSettled(page);
            await sweep(page);
            await page.waitForTimeout(800);
            await page.screenshot({ path: join(SHOTS, `${slugOf(path)}-${edition}-${width}-full.png`), fullPage: true })
              .catch((e) => note(`[${width} ${edition} ${path}] full-page screenshot: ${firstLine(e)}`));
            judge(bucket, `[${width} ${edition} ${path}]`);
          } finally {
            await ctx.close();
          }
        }
      }
    }
  },


  // ---------- /work/platform/: the architecture figures (DESIGN_SPEC Appendix H rw-3) ----------
  async figures({ browser, pages, data }) {
    const path = data?.work.path ?? WORK_PAGE;
    if (!pages.includes(path)) { fail(`[figures] ${path} is not among the pages under test (is it in the sitemap?)`); return; }
    const published = data?.work.published.map((c) => c.slug) ?? null;
    const held = data?.work.held.map((c) => c.slug) ?? [];
    let checked = 0;
    for (const width of pick(FIGURE_WIDTHS)) {
      const label = `[figures ${width} ${path}]`;
      const { ctx, page, bucket } = await open(browser, { width });
      try {
        await page.goto(urlOf(path), { waitUntil: 'networkidle' });
        await motionSettled(page, 10000);
        const r = await page.evaluate(inPageFigures, { published, held });
        if (!r.figures.length) fail(`${label} no figure.arch on the page`);
        const ids = r.figures.map((f) => f.id);
        if (new Set(ids).size !== ids.length) fail(`${label} figure ids repeat: ${ids.join(', ')}`);
        for (const f of r.figures) {
          const at = `${label} Fig. ${f.id}`;
          if (width >= 1024) {
            if (!f.plate) fail(`${at}: the drawing is not shown at ${width} px`);
            if (!f.legend) fail(`${at}: the legend is not shown at ${width} px`);
          } else {
            if (f.plate) fail(`${at}: the drawing is shown below 1024 px`);
            if (f.legend) fail(`${at}: the legend is shown below 1024 px`);
          }
          if (!f.hidden) fail(`${at}: the drawing and legend are not aria-hidden (the caption and the step list are the text)`);
          if (!f.svg) fail(`${at}: no SVG drawing`);
          if (f.ids) fail(`${at}: ${f.ids} id attribute(s) in the drawing`);
          if (f.filters) fail(`${at}: ${f.filters} filter(s) in the drawing`);
          if (f.svg && f.accents !== 1) fail(`${at}: ${f.accents} accent elements (.p-acc) in the drawing (exactly one)`);
          if (!f.caption) fail(`${at}: its caption ('FIG. W-n — …') is not shown`);
          if (!f.flow) fail(`${at}: aria-describedby names no step list (ol.wp-flow)`);
          else if (!f.flowShown) fail(`${at}: its step list is not shown at ${width} px`);
          else if (!f.flowSame) fail(`${at}: its step list is outside its section`);
        }
        for (const slug of published ?? []) {
          const sec = r.sections[slug];
          if (!sec || sec.tag !== 'section') fail(`${label} the published case study "${slug}" has no section#${slug}`);
          else if (sec.figures !== 1) fail(`${label} section#${slug} holds ${sec.figures} figure.arch (exactly one)`);
        }
        for (const slug of held) if (r.sections[slug]) fail(`${label} the held case study "${slug}" renders (#${slug})`);
        if (published && r.figures.length !== published.length) fail(`${label} ${r.figures.length} figures for ${published.length} published case studies`);
        (groupData().runs ??= []).push({ width, figures: r.figures });
        checked++;
        judge(bucket, label);
      } catch (e) {
        fail(`${label} ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
    }
    console.log(`  ${path} at ${checked} width(s)`);
  },
  // ---------- axe matrix ----------
  async axe({ browser, pages }) {
    const runs = [];
    for (const path of pages) for (const width of pick(AXE_WIDTHS)) for (const edition of EDITIONS) for (const motion of ['full', 'reduce']) runs.push({ path, width, edition, motion });
    const summary = (groupData().runs = []);
    let done = 0;
    await pool(runs, JOBS, async ({ path, width, edition, motion }) => {
      const label = `[axe ${width} ${edition} ${motion === 'reduce' ? 'reduced' : 'full'} ${path}]`;
      const { ctx, page, bucket } = await open(browser, { width, edition, motion });
      try {
        await page.goto(urlOf(path), { waitUntil: 'networkidle' });
        await motionSettled(page);
        await sweep(page);
        await page.waitForTimeout(1500);
        const result = await new AxeBuilder({ page }).withTags(AXE_TAGS).options({ resultTypes: ['violations'] }).analyze();
        const violations = result.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => n.target.join(' ')) }));
        for (const v of violations) failOnce(`axe ${v.id} ${path} ${v.nodes.join('|')}`, `${label} axe ${v.impact} ${v.id}: ${v.help} -> ${v.nodes.join(' | ')}`);
        const overflow = await page.evaluate(inPageOverflow);
        if (overflow.scrollWidth > overflow.clientWidth || overflow.offenders.length) fail(`${label} horizontal overflow (scrollWidth ${overflow.scrollWidth}/${overflow.clientWidth}): ${overflow.offenders.join(', ')}`);
        for (const h of await page.evaluate(inPageHidden)) fail(`${label} content hidden after scroll + settle: ${h}`);
        for (const c of await page.evaluate(inPageCompoundItems)) failOnce(`compound item ${path} ${c}`, `${label} a compound is a flex or grid item beside bare text (wrap the text in one element): ${c}`);
        judge(bucket, label);
        summary.push({ path, width, edition, motion, violations: violations.length });
      } catch (e) {
        fail(`${label} run failed: ${firstLine(e)}`);
      } finally {
        await ctx.close();
        if (++done % 16 === 0 || done === runs.length) console.log(`  ${done}/${runs.length} runs`);
      }
    });
  },

  // ---------- Overflow at every width and zoom level ----------
  async overflow({ browser, pages }) {
    const runs = [];
    for (const path of pages) {
      for (const width of pick(OVERFLOW_WIDTHS)) runs.push({ path, width, height: heightFor(width), dpr: 1, name: String(width) });
      for (const z of ZOOMS) if (!ONLY || ONLY.includes(z.width)) runs.push({ path, ...z });
    }
    await pool(runs, JOBS, async ({ path, width, height, dpr, name }) => {
      const label = `[overflow ${name} ${path}]`;
      const { ctx, page, bucket } = await open(browser, { width, height, dpr });
      try {
        await page.goto(urlOf(path), { waitUntil: 'networkidle' });
        await motionSettled(page);
        await sweep(page, { pause: 80 });
        await page.waitForTimeout(600);
        const o = await page.evaluate(inPageOverflow);
        if (o.scrollWidth > o.clientWidth || o.offenders.length) fail(`${label} horizontal overflow (scrollWidth ${o.scrollWidth}/${o.clientWidth}): ${o.offenders.join(', ')}`);
        if (dpr > 1 || width <= 320) {
          await page.screenshot({ path: join(SHOTS, `overflow-${slugOf(path)}-${name.replace('%', 'pct')}.png`), fullPage: true }).catch(() => {});
        }
        judge(bucket, label);
      } catch (e) {
        fail(`${label} run failed: ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
    });
    console.log(`  ${runs.length} runs`);
  },

  // ---------- Links and anchors on every page ----------
  async links({ browser, pages }) {
    const crawl = await crawlPages(browser, pages);
    const ctx = await browser.newContext({ userAgent: DESKTOP_UA });
    const checked = (groupData().checked = []);
    const statusCache = new Map();
    /**
     * A URL's final status, fetched once per run (cached): a number, 'timeout' (still timing out after the retries)
     * or 'error <message>' (a network error that persisted). A network error, a timeout or a 5xx is retried twice,
     * LINK_RETRY_MS apart, so one transient failure of a healthy host never fails the gate.
     */
    const status = async (url) => {
      if (!statusCache.has(url)) {
        statusCache.set(url, (async () => {
          let result = 'error no attempt';
          for (const wait of [0, ...LINK_RETRY_MS]) {
            if (wait) await sleep(wait);
            try {
              const r = await ctx.request.fetch(url, { method: 'GET', maxRedirects: 5, timeout: LINK_TIMEOUT_MS, failOnStatusCode: false });
              result = r.status();
              if (result < 500) return result;
            } catch (e) {
              result = /timeout|timed out/i.test(String(e?.message ?? e)) ? 'timeout' : `error ${firstLine(e)}`;
            }
          }
          return result;
        })());
      }
      return statusCache.get(url);
    };
    const unknown = new Set();
    const idsOf = async (path) => {
      if (!crawl.has(path)) {
        const { ctx: c, page } = await open(browser, { width: 1440 });
        try { crawl.set(path, await crawlOne(page, path)); } finally { await c.close(); }
      }
      return crawl.get(path).ids;
    };
    try {
      for (const path of pages) {
        const data = crawl.get(path);
        const label = `[links ${path}]`;
        const dupes = [...new Set(data.ids.filter((id, i) => data.ids.indexOf(id) !== i))];
        if (dupes.length) fail(`${label} duplicate id(s): ${dupes.join(', ')}`);
        for (const l of data.links) {
          const href = l.href ?? '';
          if (href === '#' || href === '') { fail(`${label} placeholder link href="${href}" ("${l.text}")`); continue; }
          if (href.startsWith('#')) {
            if (!data.ids.includes(decodeURIComponent(href.slice(1)))) fail(`${label} broken in-page anchor ${href} ("${l.text}")`);
            continue;
          }
          if (/^mailto:/i.test(href)) {
            if (!/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/i.test(href.split('?')[0])) fail(`${label} malformed mailto: ${href}`);
            continue;
          }
          if (/^(tel|sms):/i.test(href)) continue;
          if (l.target === '_blank') fail(`${label} target=_blank (external links open in the same tab): ${l.abs}`);
          const url = new URL(l.abs);
          const internal = url.origin === new URL(BASE).origin || url.origin === SITE_ORIGIN;
          if (internal) {
            const local = new URL(url.pathname.replace(/^\//, '') + url.search, BASE);
            if (!/\/$/.test(url.pathname) && !/\.[a-z0-9]+$/i.test(url.pathname)) fail(`${label} internal URL without a trailing slash: ${href} ("${l.text}")`);
            if (url.hash) {
              const ids = await idsOf(url.pathname);
              if (!ids.includes(decodeURIComponent(url.hash.slice(1)))) fail(`${label} anchor ${href} does not resolve on ${url.pathname} ("${l.text}")`);
            }
            const s = await status(local.href);
            checked.push({ from: path, url: local.href, status: s });
            if (s !== 200) fail(`${label} internal link ${s}: ${href} ("${l.text}")`);
            continue;
          }
          if (!CHECK_EXTERNAL) continue;
          const s = await status(url.href.split('#')[0]);
          checked.push({ from: path, url: url.href, status: s });
          // Unknown, not broken: LinkedIn answers 999 to bots, rate limits answer 429, and a host that still times
          // out after the retries says nothing about the link. Reported once as a note.
          if (s === 999 || s === 429 || s === 'timeout') {
            if (!unknown.has(url.href)) { unknown.add(url.href); note(`${label} external link status unknown (${s}): ${url.href} ("${l.text}")`); }
          } else if (typeof s !== 'number' || s >= 400) failOnce(`external ${url.href}`, `${label} external link ${s}: ${url.href} ("${l.text}")`);
        }
      }
    } finally {
      await ctx.close();
    }
    console.log(`  ${pages.length} pages, ${checked.length} URLs fetched${CHECK_EXTERNAL ? ' (incl. external)' : ''}`);
  },

  // ---------- SEO and document structure ----------
  async seo({ browser, pages, data }) {
    const crawl = await crawlPages(browser, pages);
    const ctx = await browser.newContext();
    try {
      const get = (path) => ctx.request.get(urlOf(path), { failOnStatusCode: false, timeout: 15000 });
      let ogChecked = false;
      for (const path of pages) {
        const d = crawl.get(path);
        const label = `[seo ${path}]`;
        const is404 = path === '/404.html' || d.page === '404';
        if (d.status !== 200) fail(`${label} answered ${d.status}`);
        if (d.lang !== 'en') fail(`${label} html lang="${d.lang}" (expected "en")`);
        if (!d.title?.trim()) fail(`${label} empty <title>`);
        if (!d.description?.trim()) fail(`${label} missing meta description`);
        if (/maximum-scale|user-scalable\s*=\s*(no|0)/i.test(d.viewport ?? '')) fail(`${label} viewport blocks zoom: ${d.viewport}`);
        if (d.h1.length !== 1) fail(`${label} ${d.h1.length} h1 elements (exactly one per page)`);
        for (let i = 1; i < d.levels.length; i++) {
          if (d.levels[i] > d.levels[i - 1] + 1) { fail(`${label} heading level skips h${d.levels[i - 1]} -> h${d.levels[i]}`); break; }
        }
        if (d.positiveTabindex) fail(`${label} ${d.positiveTabindex} element(s) with tabindex > 0`);
        if (is404) {
          if (d.canonicals.length) fail(`${label} has a canonical link (must be absent on the 404 page)`);
          if (d.ogUrl) fail(`${label} has og:url (must be absent on the 404 page)`);
          if (!/noindex/i.test(d.robots ?? '')) fail(`${label} missing <meta name="robots" content="noindex">`);
        } else {
          if (d.canonicals.length !== 1) fail(`${label} ${d.canonicals.length} canonical links (expected 1)`);
          else {
            const c = new URL(d.canonicals[0], BASE);
            if (c.origin !== SITE_ORIGIN) fail(`${label} canonical ${d.canonicals[0]} is not on ${SITE_ORIGIN}`);
            if (c.pathname !== path) fail(`${label} canonical path ${c.pathname} != ${path}`);
          }
          if (/noindex/i.test(d.robots ?? '')) fail(`${label} indexable page carries noindex`);
        }
        // JSON-LD
        const nodes = [];
        for (const raw of d.jsonld) {
          try {
            const j = JSON.parse(raw);
            for (const n of [j, ...(Array.isArray(j['@graph']) ? j['@graph'] : [])]) if (n && typeof n === 'object') nodes.push(n);
            if (!j['@context']) fail(`${label} JSON-LD without @context`);
          } catch (e) {
            fail(`${label} JSON-LD does not parse: ${firstLine(e)}`);
          }
        }
        const types = nodes.map((n) => n['@type']).flat().filter(Boolean);
        if (path === '/') for (const t of ['Person', 'WebSite']) if (!types.includes(t)) fail(`${label} JSON-LD has no ${t} node`);
        const workPath = data?.work.path ?? WORK_PAGE;
        if (path === (data?.code.path ?? CODE_PAGE)) codeCollection(label, d, nodes, data);
        if (path === workPath) techArticle(label, d, nodes, data);
        else if (path.startsWith('/work/')) {
          // A project's case page (src/data/case-studies): its software, at its latest release.
          if (data && !data.casePaths.includes(path)) fail(`${label} a page under /work/ that is neither a project's case page (src/data/case-studies) nor ${workPath}`);
          const app = nodes.find((n) => [n['@type']].flat().includes('SoftwareApplication'));
          const tag = Object.values(data?.caseStudies ?? {}).find((c) => c.slug === path.split('/')[2])?.releases?.[0]?.tag;
          if (!app) fail(`${label} JSON-LD has no SoftwareApplication node`);
          else if (!/^\d+\.\d+\.\d+/.test(String(app.softwareVersion ?? ''))) fail(`${label} SoftwareApplication.softwareVersion "${app.softwareVersion}" is not a version`);
          else if (tag && String(app.softwareVersion) !== tag.replace(/^v/, '')) fail(`${label} SoftwareApplication.softwareVersion "${app.softwareVersion}" is not releases[0] (${tag})`);
        }
        if (path.startsWith('/work/') && d.ogType !== 'article') fail(`${label} og:type "${d.ogType}" (expected article)`);
        // og:image
        if (!d.ogImage) fail(`${label} missing og:image`);
        else {
          if (!/^https:\/\//.test(d.ogImage)) fail(`${label} og:image is not an absolute https URL: ${d.ogImage}`);
          if (d.ogW !== '1200' || d.ogH !== '630') fail(`${label} og:image:width/height ${d.ogW}x${d.ogH} (expected 1200x630)`);
          if (!ogChecked) {
            ogChecked = true;
            const og = new URL(d.ogImage);
            const r = await ctx.request.get(og.origin === SITE_ORIGIN ? urlOf(og.pathname) : og.href, { failOnStatusCode: false, timeout: 15000 });
            if (r.status() !== 200) fail(`${label} og:image ${d.ogImage} answered ${r.status()}`);
            else {
              const b = await r.body();
              const png = b.length > 24 && b.readUInt32BE(0) === 0x89504e47;
              const w = png ? b.readUInt32BE(16) : 0, h = png ? b.readUInt32BE(20) : 0;
              if (!png || w !== 1200 || h !== 630) fail(`${label} og:image is ${png ? `${w}x${h}` : 'not a PNG'} (expected a 1200x630 PNG)`);
            }
          }
        }
      }
      const robots = await get('/robots.txt');
      if (robots.status() !== 200) fail(`[seo] robots.txt answered ${robots.status()}`);
      else if (!/^sitemap:\s*\S+/im.test(await robots.text())) fail('[seo] robots.txt has no Sitemap: line');
      const index = await get('/sitemap-index.xml');
      if (index.status() !== 200) fail(`[seo] sitemap-index.xml answered ${index.status()}`);
      const listed = report.sitemap ?? [];
      if (!listed.length) fail('[seo] the sitemap lists no pages besides / (expected the case studies)');
      for (const p of data?.casePaths ?? []) if (!listed.includes(p)) fail(`[seo] the sitemap does not list the case study ${p}`);
      const workPath = data?.work.path ?? WORK_PAGE;
      if (!listed.includes(workPath)) fail(`[seo] the sitemap does not list the client case studies' page ${workPath}`);
      const codePath = data?.code.path ?? CODE_PAGE;
      if (!listed.includes(codePath)) fail(`[seo] the sitemap does not list the public repositories' page ${codePath}`);
      if (listed.some((p) => /404/.test(p))) fail(`[seo] the sitemap lists a 404 page: ${listed.filter((p) => /404/.test(p)).join(', ')}`);
    } finally {
      await ctx.close();
    }
    console.log(`  ${pages.length} pages`);
  },

  // ---------- 404 behaviour ----------
  async notfound({ browser, pages }) {
    const crawl = await crawlPages(browser, pages);
    const reference = crawl.get('/404.html');
    for (const probe of NOT_FOUND_PROBES) {
      const url = urlOf(`/${probe}`);
      const label = `[404 /${probe}]`;
      const { ctx, page, bucket } = await open(browser, { width: 1440 });
      try {
        const res = await page.goto(url, { waitUntil: 'networkidle' });
        await page.waitForTimeout(3000);   // load + idle: the motion bundle must stay away
        if (res?.status() !== 404) fail(`${label} answered ${res?.status()} (expected 404)`);
        const d = await page.evaluate(() => ({
          h1: [...document.querySelectorAll('h1')].map((h) => h.textContent.trim().replace(/\s+/g, ' ')),
          canonical: !!document.querySelector('link[rel="canonical"]'),
          robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '',
          page: document.body?.dataset.page,
          relative: [...document.querySelectorAll('link[href], script[src], img[src], source[srcset]')]
            .map((e) => e.getAttribute('href') ?? e.getAttribute('src') ?? e.getAttribute('srcset') ?? '')
            .filter((u) => u && !/^(\/|https?:|data:|#)/.test(u)),
        }));
        if (reference && JSON.stringify(d.h1) !== JSON.stringify(reference.h1)) fail(`${label} does not serve the 404 page (h1 ${JSON.stringify(d.h1)})`);
        if (d.page !== '404') fail(`${label} body[data-page] is "${d.page}" (expected 404)`);
        if (d.canonical) fail(`${label} has a canonical link`);
        if (!/noindex/i.test(d.robots)) fail(`${label} missing noindex`);
        if (d.relative.length) fail(`${label} relative asset URLs (must be root-absolute): ${d.relative.join(', ')}`);
        const motion = bucket.requests.filter((u) => MOTION_CHUNK.test(u) || LENIS_CHUNK.test(u));
        if (motion.length) fail(`${label} requested the motion bundle: ${motion.join(', ')}`);
        judge(bucket, label, { probe: url });
      } finally {
        await ctx.close();
      }
    }
  },

  // ---------- Reduced motion (OS setting and the site toggle) ----------
  async reduced({ browser, pages }) {
    const runs = [];
    for (const motion of ['reduce', 'toggle']) {
      for (const width of pick([1440, 375])) for (const path of width === 1440 ? pages : ['/']) runs.push({ motion, width, path });
    }
    for (const { motion, width, path } of runs) {
      const label = `[reduced ${motion === 'reduce' ? 'os' : 'toggle'} ${width} ${path}]`;
      const { ctx, page, bucket } = await open(browser, { width, motion });
      try {
        await page.goto(urlOf(path), { waitUntil: 'networkidle' });
        await page.waitForTimeout(2500);   // load + idle has passed: tier 2 would have been requested by now
        await page.screenshot({ path: join(SHOTS, `reduced-${motion}-${width}-${slugOf(path)}.png`) });
        for (const h of await page.evaluate(inPageHidden)) fail(`${label} content hidden without scrolling: ${h}`);
        const moving = await page.evaluate(inPageMutations, 3000);
        if (moving.length) fail(`${label} content changes on its own (autoplay?): ${moving.join(', ')}`);
        const running = await page.evaluate(inPageRunning);
        if (running.length) fail(`${label} running animation(s) after load: ${running.slice(0, 6).map((a) => `${a.name} on ${a.target} (${a.duration} ms x ${a.iterations})`).join(', ')}`);
        await sweep(page);
        await page.waitForTimeout(800);
        const state = await page.evaluate(() => {
          const h = document.documentElement;
          return {
            motion: h.dataset.motion, lenis: h.classList.contains('lenis'), ready: h.classList.contains('motion-ready'),
            scrollBehavior: getComputedStyle(h).scrollBehavior,
            toggles: [...document.querySelectorAll('[data-toggle="motion"]')].map((b) => [b.getAttribute('aria-pressed'), b.getAttribute('aria-disabled')]),
          };
        });
        if (state.motion !== 'reduce') fail(`${label} html[data-motion] is "${state.motion}"`);
        if (state.lenis || state.ready) fail(`${label} motion runtime active (lenis ${state.lenis}, motion-ready ${state.ready})`);
        if (state.scrollBehavior !== 'auto') fail(`${label} html scroll-behavior is "${state.scrollBehavior}" (expected auto)`);
        for (const [pressed, disabled] of state.toggles) {
          if (pressed !== 'true') fail(`${label} Motion toggle aria-pressed="${pressed}" (expected true)`);
          if (motion === 'reduce' && disabled !== 'true') fail(`${label} Motion toggle under the OS setting is not aria-disabled`);
        }
        const chunks = bucket.requests.filter((u) => MOTION_CHUNK.test(u) || LENIS_CHUNK.test(u));
        if (chunks.length) fail(`${label} requested motion chunk(s): ${[...new Set(chunks)].join(', ')}`);
        for (const h of await page.evaluate(inPageHidden)) fail(`${label} content hidden after scrolling: ${h}`);
        if (path === '/') await demoPastes(page, ctx, label);
        judge(bucket, label);
      } finally {
        await ctx.close();
      }
    }
    console.log(`  ${runs.length} runs`);
  },

  // ---------- Motion toggle (?qa=1 hook) ----------
  async toggle({ browser }) {
    const qaUrl = urlOf('/', '?qa=1');
    const state = (page) => page.evaluate(() => {
      const h = document.documentElement;
      return {
        motion: h.dataset.motion, ready: h.classList.contains('motion-ready'), lenis: h.classList.contains('lenis'),
        st: window.__qa?.scrollTriggers() ?? null, runs: window.__qa?.liveRuns() ?? null,
      };
    });
    const ready = (page, timeout = 15000) => page.waitForFunction(() => document.documentElement.classList.contains('motion-ready') && !!window.__qa, null, { timeout, polling: 100 });

    // A. Press mid-page: every animation reverts, everything is visible, nothing is left armed.
    {
      const label = '[toggle mid-page]';
      const { ctx, page, bucket } = await open(browser, { width: 1440, touch: false });
      try {
        await page.goto(qaUrl, { waitUntil: 'networkidle' });
        await ready(page).catch(() => { throw new Error('motion runtime never reached motion-ready (or window.__qa is missing)'); });
        await page.evaluate(() => window.scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) / 2, behavior: 'instant' }));
        await page.waitForTimeout(1200);
        await pressMotionToggle(page);
        await page.waitForTimeout(900);
        const s = await state(page);
        if (s.motion !== 'reduce') fail(`${label} html[data-motion] is "${s.motion}" after the press`);
        if (s.ready || s.lenis) fail(`${label} still running after the press (motion-ready ${s.ready}, lenis ${s.lenis})`);
        if (s.st !== 0) fail(`${label} ${s.st} ScrollTrigger(s) alive after the press`);
        if (s.runs !== 0) fail(`${label} ${s.runs} live matchMedia run(s) after the press`);
        const inline = await page.evaluate(inPageInlineMotion);
        if (inline.gsapLeft.length) fail(`${label} GSAP inline state left behind: ${inline.gsapLeft.slice(0, 6).join(', ')}`);
        if (inline.other.length) note(`${label} non-GSAP inline motion styles: ${inline.other.slice(0, 6).join(', ')}`);
        const held = await page.evaluate(inPageScriptAnimations);
        if (held.length) fail(`${label} script Web Animations (kit.hold from-states) left after the press: ${held.slice(0, 6).join(', ')}`);
        if (inline.neutral.length) note(`${label} inert GSAP residue (translate/rotate/scale: none) on ${inline.neutral.length} element(s): ${inline.neutral.slice(0, 3).join(', ')}`);
        for (const h of await page.evaluate(inPageHidden)) fail(`${label} content hidden after the press: ${h}`);
        // Persists across reloads.
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForTimeout(2500);
        const p = await page.evaluate(() => ({
          motion: document.documentElement.dataset.motion,
          pressed: [...document.querySelectorAll('[data-toggle="motion"]')].map((b) => b.getAttribute('aria-pressed')),
        }));
        if (p.motion !== 'reduce') fail(`${label} the setting did not persist across a reload (data-motion "${p.motion}")`);
        if (p.pressed.some((v) => v !== 'true')) fail(`${label} Motion toggles not pressed after reload: ${p.pressed.join(',')}`);
        const after = await state(page);
        if (after.ready || after.lenis) fail(`${label} motion started after a reload with the setting on`);
        // Back to full, then rapid full -> reduce -> full: exactly one live run.
        await pressMotionToggle(page);
        await ready(page).catch(() => fail(`${label} motion did not restart after un-pressing the toggle`));
        await pressMotionToggle(page);
        await page.keyboard.press('Enter');
        await page.waitForTimeout(2500);
        const r = await state(page);
        if (r.motion !== 'full') fail(`${label} rapid toggling ended in "${r.motion}" (expected full)`);
        if (r.runs !== 1) fail(`${label} rapid full -> reduce -> full left ${r.runs} live run(s) (expected 1)`);
        judge(bucket, label);
      } catch (e) {
        fail(`${label} ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
    }

    // B. Press at the top, then scroll to the bottom: no GSAP state is ever written, no ScrollTriggers.
    {
      const label = '[toggle top-then-scroll]';
      const { ctx, page, bucket } = await open(browser, { width: 1440, touch: false });
      try {
        await page.goto(qaUrl, { waitUntil: 'networkidle' });
        await ready(page).catch(() => { throw new Error('motion runtime never reached motion-ready (or window.__qa is missing)'); });
        await pressMotionToggle(page);
        await page.waitForTimeout(600);
        await sweep(page, { pause: 150, back: false });
        await page.waitForTimeout(800);
        const s = await state(page);
        if (s.st !== 0) fail(`${label} ${s.st} ScrollTrigger(s) after the scroll (expected 0)`);
        const inline = await page.evaluate(inPageInlineMotion);
        if (inline.gsapLeft.length) fail(`${label} GSAP inline state written after the press: ${inline.gsapLeft.slice(0, 6).join(', ')}`);
        if (inline.neutral.length) note(`${label} inert GSAP residue (translate/rotate/scale: none) on ${inline.neutral.length} element(s): ${inline.neutral.slice(0, 3).join(', ')}`);
        for (const h of await page.evaluate(inPageHidden)) fail(`${label} content hidden: ${h}`);
        judge(bucket, label);
      } catch (e) {
        fail(`${label} ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
    }

    // C. Reduce, Full, Reduce, each press long enough after the last for GSAP's ticker to fall asleep (no tween for
    //    about two seconds): the next run's sections then wake it, and it ticks synchronously while they mount. No
    //    page error, and nothing of the run (Lenis, motion-ready, a live run) survives the third press.
    {
      const label = '[toggle reduce-full-reduce]';
      const { ctx, page, bucket } = await open(browser, { width: 1440, touch: false });
      try {
        await page.goto(qaUrl, { waitUntil: 'networkidle' });
        await ready(page).catch(() => { throw new Error('motion runtime never reached motion-ready (or window.__qa is missing)'); });
        await page.evaluate(() => window.scrollTo({ top: document.querySelector('#experience')?.getBoundingClientRect().top ?? 0, behavior: 'instant' }));
        await page.waitForTimeout(1500);
        for (let i = 0; i < 3; i++) {
          await pressMotionToggle(page);
          await page.waitForTimeout(2600);
        }
        const s = await state(page);
        if (s.motion !== 'reduce') fail(`${label} html[data-motion] is "${s.motion}" after three presses (expected reduce)`);
        if (s.lenis || s.ready) fail(`${label} the run survived the third press (lenis ${s.lenis}, motion-ready ${s.ready})`);
        if (s.runs !== 0) fail(`${label} ${s.runs} live run(s) after the third press`);
        judge(bucket, label);
      } catch (e) {
        fail(`${label} ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
    }

    // D. Press while the Lenis chunk is still downloading: no html.lenis afterwards.
    {
      const label = '[toggle during Lenis load]';
      const { ctx, page, bucket } = await open(browser, { width: 1440, touch: false });
      try {
        let seen;
        const lenisRequested = new Promise((r) => { seen = r; });
        await page.route(LENIS_CHUNK, async (route) => { seen(); await sleep(3000); await route.continue().catch(() => {}); });
        await page.goto(qaUrl, { waitUntil: 'load' });
        const got = await Promise.race([lenisRequested.then(() => true), sleep(15000).then(() => false)]);
        if (!got) throw new Error('the Lenis chunk was never requested (fine pointer, full motion)');
        await pressMotionToggle(page);
        await page.waitForTimeout(4500);   // the delayed chunk has arrived and evaluated
        const s = await state(page);
        if (s.lenis) fail(`${label} html.lenis present after pressing reduce while Lenis loaded`);
        if (s.runs) fail(`${label} ${s.runs} live run(s) after the press`);
        judge(bucket, label);
      } catch (e) {
        fail(`${label} ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
    }
  },

  // ---------- Coarse pointer: motion runs on phones ----------
  async coarse({ browser }) {
    const label = '[coarse 375x667 touch]';
    const { ctx, page, bucket } = await open(browser, { width: 375, height: 667, touch: true });
    try {
      await page.goto(BASE, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => document.documentElement.classList.contains('motion-ready'), null, { timeout: 15000, polling: 100 })
        .catch(() => { throw new Error('html.motion-ready never appeared (the motion callback does not run on touch)'); });
      const probe = await page.evaluate(() => {
        const below = (sel) => [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().top > innerHeight * 1.2);
        const el = below('[data-reveal="lift"], [data-reveal-item]') ?? below('[data-reveal]');   // prefer opacity from-states
        if (!el) return null;
        el.setAttribute('data-qa-probe', '');
        const cs = getComputedStyle(el);
        return { desc: `${el.tagName.toLowerCase()}[data-reveal${el.dataset.reveal ? `="${el.dataset.reveal}"` : '-item'}]`, opacity: cs.opacity, clip: cs.clipPath, inline: el.getAttribute('style') ?? '' };
      });
      if (!probe) throw new Error('no below-fold [data-reveal] / [data-reveal-item] element to probe on /');
      // kit.hold arms a from-state only within one viewport height below the fold: bring the probe there (its top
      // half a viewport below the bottom edge), still out of view, and give the arming observer a few frames.
      await page.locator('[data-qa-probe]').evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top - innerHeight * 1.5, behavior: 'instant' }));
      await page.waitForTimeout(400);
      Object.assign(probe, await page.locator('[data-qa-probe]').evaluate((el) => {
        const cs = getComputedStyle(el);
        return { opacity: cs.opacity, clip: cs.clipPath, top: Math.round(el.getBoundingClientRect().top), vh: innerHeight };
      }));
      const hiddenBefore = Number(probe.opacity) === 0 || /inset\([^)]*100%/.test(probe.clip);
      if (probe.top <= probe.vh) fail(`${label} ${probe.desc} could not be held below the viewport (top ${probe.top} px, viewport ${probe.vh} px)`);
      else if (!hiddenBefore) fail(`${label} ${probe.desc} has no from-state just below the viewport (opacity ${probe.opacity}, clip-path ${probe.clip})`);
      await page.locator('[data-qa-probe]').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.waitForTimeout(2000);
      const after = await page.locator('[data-qa-probe]').evaluate((el) => { const cs = getComputedStyle(el); return { opacity: cs.opacity, clip: cs.clipPath }; });
      if (Number(after.opacity) !== 1 || /inset\([^)]*100%/.test(after.clip)) fail(`${label} ${probe.desc} did not reveal (opacity ${after.opacity}, clip-path ${after.clip})`);
      groupData().probe = { ...probe, after };
      judge(bucket, label);
    } catch (e) {
      fail(`${label} ${firstLine(e)}`);
    } finally {
      await ctx.close();
    }
  },

  // ---------- ScrollTrigger budget ----------
  async budget({ browser, pages }) {
    for (const width of pick([1440, 375])) {
      for (const path of pages.filter((p) => p !== '/404.html')) {
        const label = `[budget ${width} ${width < 1024 ? 'touch' : 'fine'} ${path}]`;
        const { ctx, page, bucket } = await open(browser, { width, touch: width < 1024 });
        await ctx.addInitScript(observeLongTasks);
        try {
          const trace = await startTaskTrace(ctx, page);
          await page.goto(urlOf(path, '?qa=1'), { waitUntil: 'networkidle' });
          await page.waitForFunction(() => document.documentElement.classList.contains('motion-ready') && !!window.__qa, null, { timeout: 15000, polling: 100 })
            .catch(() => { throw new Error('motion runtime never reached motion-ready (or window.__qa is missing)'); });
          // §8 "long tasks from animation init: none > 50 ms": every task between the load event and motion-ready
          // (+500 ms) is tier-2 motion and module init. Unthrottled CPU (Lighthouse's mobile TBT covers slow phones).
          // A hit is measured once more in a fresh context, so one stall of a busy machine doesn't fail the gate.
          await page.waitForTimeout(500);
          const lt = withCpu(await page.evaluate(readLongTasks), await trace.stop());
          const what = (ts) => ts.map((t) => `${t.ms} ms at ${t.start} ms${t.cpu === undefined ? '' : ` (CPU ${t.cpu} ms)`}`).join(', ');
          if (lt.stalls.length) note(`${label} long task(s) during init that are scheduling stalls, not work (main-thread CPU time within budget): ${what(lt.stalls)}`);
          if (lt.init.length) {
            const again = await remeasureLongTasks(browser, width, path);
            if (again?.stalls.length) note(`${label} scheduling stall(s) in the second load: ${what(again.stalls)}`);
            if (again === null || again.init.length) fail(`${label} long task(s) during motion/module init after load: ${what(lt.init)}${again ? `; again in a fresh load: ${what(again.init)}` : ''} (budget: none > ${BUDGET.longTaskMs} ms)`);
            else note(`${label} long task during init seen once (${what(lt.init)}), not in a second fresh load`);
          }
          if (lt.early.length) note(`${label} long task(s) before load (parse, style, layout): ${lt.early.map((t) => `${t.ms} ms`).join(', ')}`);
          await sweep(page, { pause: 200 });
          await page.waitForTimeout(1000);
          const s = await page.evaluate(() => ({ st: window.__qa.scrollTriggers(), runs: window.__qa.liveRuns(), splits: document.querySelectorAll('[data-split]').length }));
          (groupData().runs ??= []).push({ width, path, ...s });
          // Every develop has played by now: no [data-develop-art] keeps a scale, and none shares its element with a
          // parallax (GSAP would fold a held develop scale into that element's inline transform for good, r3-4).
          const art = await page.evaluate(inPageDevelopArt);
          for (const a of art.scaled) fail(`${label} [data-develop-art] still scaled after the scroll pass: ${a}`);
          if (art.both.length) fail(`${label} element(s) with both [data-develop-art] and [data-parallax]: ${art.both.join(', ')}`);
          if (s.st > BUDGET.scrollTriggers) fail(`${label} ${s.st} ScrollTriggers (budget ${BUDGET.scrollTriggers})`);
          if (s.runs !== 1) fail(`${label} ${s.runs} live matchMedia run(s) (expected 1)`);
          if (s.splits > BUDGET.splits) fail(`${label} ${s.splits} [data-split] elements (budget ${BUDGET.splits})`);
          console.log(`  ${width} ${path}: ${s.st} ScrollTriggers, ${s.splits} splits`);
          judge(bucket, label);
        } catch (e) {
          fail(`${label} ${firstLine(e)}`);
        } finally {
          await ctx.close();
        }
      }
    }

    // §8 on a phone-class CPU, ADVISORY since 2026-12-10 (DESIGN_SPEC §8, Appendix G rf-13): the same init window
    // under DevTools CPU throttling (4x), where the unthrottled pass above cannot see a 15 ms task that a mid-range
    // phone runs for 60 ms. Throttling stretches wall time, so each long task is judged by its main-thread CPU time
    // x the rate; a long task whose CPU x rate stays within the budget is a scheduling stall (a note), as above.
    // Each hit names the work inside it (trace). The pass still runs and reports in full, but nothing it finds
    // fails the group: it also failed on a plain build of main on this machine, so a red result could not be
    // traced to the change under test. The slow-phone gate is Lighthouse's mobile TBT (lighthouse.mjs); every
    // other check in this group, the unthrottled long-task pass included, stays strict.
    if (!ONLY || ONLY.some((w) => w < 1024)) {
      const { width, cpu } = SLOW_PHONE;
      for (const path of pages.filter((p) => p !== '/404.html')) {
        const label = `[budget ${width} touch ${cpu}x CPU ${path}] (advisory)`;
        const entry = { path, advisory: true };
        (groupData().slowPhone ??= []).push(entry);
        try {
          const lt = await slowPhoneLongTasks(browser, path);
          if (lt === null) throw new Error('motion runtime never reached motion-ready under CPU throttling');
          const what = (ts) => ts.map((t) => `${t.ms} ms at ${t.start} ms (CPU ${t.cpu ?? '?'} ms x ${cpu}${t.work ? `: ${t.work}` : ''})`).join('; ');
          const tasks = (ts) => ts.map(({ ms, start, cpu: c, work }) => ({ ms, start, cpu: c, work }));
          Object.assign(entry, { init: lt.init.length, stalls: lt.stalls.length, tasks: tasks(lt.init) });
          if (lt.stalls.length) note(`${label} scheduling stall(s) (CPU x ${cpu} within budget): ${what(lt.stalls)}`);
          if (lt.init.length) {
            const again = await slowPhoneLongTasks(browser, path);
            entry.repeated = again === null || again.init.length > 0;
            if (again) entry.again = tasks(again.init);
            if (entry.repeated) advisory(`${label} long task(s) during motion/module init after load: ${what(lt.init)}${again ? `; again in a fresh load: ${what(again.init)}` : '; the second load never reached motion-ready'} (none > ${BUDGET.longTaskMs} ms at ${cpu}x CPU is the target; not a failure)`);
            else note(`${label} long task during init seen once (${what(lt.init)}), not in a second fresh load`);
          }
          const worst = lt.init.length ? Math.max(...lt.init.map((t) => (t.cpu ?? 0) * cpu)) : 0;
          console.log(`  ${width} ${cpu}x CPU ${path} (advisory): ${lt.init.length} init long task(s)${lt.init.length ? `, longest CPU x ${cpu} = ${worst} ms` : ''}, ${lt.stalls.length} stall(s)`);
        } catch (e) {
          entry.error = firstLine(e);
          advisory(`${label} ${entry.error} (not a failure)`);
        }
      }
    }
  },

  // ---------- JavaScript disabled ----------
  async nojs({ browser, pages }) {
    for (const width of pick([1440, 375])) {
      for (const path of pages) {
        const label = `[no-js ${width} ${path}]`;
        const { ctx, page } = await open(browser, { width, js: false, touch: false });
        try {
          await page.goto(urlOf(path), { waitUntil: 'load' });
          for (const h of await page.evaluate(inPageHidden)) fail(`${label} content hidden: ${h}`);
          const s = await page.evaluate(() => {
            const d = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
            const vis = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
            const chars = [...document.querySelectorAll('#top .ch')];
            return {
              jsOnly: [...document.querySelectorAll('[data-js-only]')].filter(vis).map(d),
              dead: [...document.querySelectorAll('button, [role="button"]')].filter((b) => vis(b) && (b.getAttribute('aria-disabled') === 'true' || b.hasAttribute('data-await-module'))).map(d),
              toggles: [...document.querySelectorAll('[data-toggle]')].filter(vis).map(d),
              chars: chars.length,
              unbuilt: chars.filter((c) => {
                const cs = getComputedStyle(c);
                return parseFloat(cs.fontWeight) < 700 || parseFloat(cs.getPropertyValue('--build') || '0') !== 0;
              }).slice(0, 5).map(d),
            };
          });
          if (s.jsOnly.length) fail(`${label} [data-js-only] elements visible: ${s.jsOnly.slice(0, 6).join(', ')}`);
          if (s.dead.length) fail(`${label} dead controls visible (aria-disabled / awaiting a module): ${s.dead.slice(0, 6).join(', ')}`);
          if (s.toggles.length) fail(`${label} toggles visible without JS: ${s.toggles.join(', ')}`);
          if (s.unbuilt.length) fail(`${label} masthead not in its final state: ${s.unbuilt.join(', ')}`);
          // The header is solid over scrolled content.
          await page.evaluate(() => window.scrollTo({ top: Math.min(1200, document.documentElement.scrollHeight - innerHeight), behavior: 'instant' }));
          await page.waitForTimeout(300);
          const hdr = await page.evaluate(() => {
            const h = document.querySelector('body > header, header.hdr');
            if (!h) return null;
            const cs = getComputedStyle(h);
            const c = (cs.backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
            return { alpha: c.length === 4 ? c[3] : c.length === 3 ? 1 : 0, image: cs.backgroundImage, position: cs.position, bottom: h.getBoundingClientRect().bottom };
          });
          if (!hdr) fail(`${label} no <header>`);
          else if (/fixed|sticky/.test(hdr.position) && hdr.bottom > 0 && hdr.alpha < 0.85 && hdr.image === 'none') fail(`${label} header is not solid when scrolled (background alpha ${hdr.alpha})`);
          // Anchors work natively.
          if (width === 1440) {
            const anchor = await page.evaluate(() => [...document.querySelectorAll('header a[href*="#"]')].map((a) => a.getAttribute('href')).find((h) => /#(about|skills|projects|experience|contact)$/.test(h ?? '')) ?? null);
            if (!anchor) fail(`${label} no section link in the header`);
            else {
              await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
              await page.locator(`header a[href="${anchor}"]`).first().click();
              await page.waitForLoadState('load');
              await page.waitForTimeout(1500);
              const id = anchor.split('#')[1];
              const r = await page.evaluate((id) => { const t = document.getElementById(id); return t ? { hash: location.hash, top: t.getBoundingClientRect().top, vh: innerHeight } : null; }, id);
              if (!r || r.hash !== `#${id}` || r.top < -2 || r.top > r.vh / 2) fail(`${label} anchor ${anchor} did not bring #${id} into view (${JSON.stringify(r)})`);
            }
          } else {
            const idx = page.locator('header a[href$="#site-index"]').filter({ visible: true }).first();
            if (!(await idx.count())) fail(`${label} no visible Index link to #site-index in the header`);
            else {
              await idx.click();
              await page.waitForTimeout(1500);
              const r = await page.evaluate(() => { const t = document.getElementById('site-index'); return t ? { hash: location.hash, top: t.getBoundingClientRect().top, bottom: t.getBoundingClientRect().bottom, vh: innerHeight } : null; });
              if (!r || r.hash !== '#site-index' || r.top > r.vh || r.bottom < 0) fail(`${label} the Index link did not reach #site-index (${JSON.stringify(r)})`);
            }
          }
        } catch (e) {
          fail(`${label} ${firstLine(e)}`);
        } finally {
          // The review screenshot, after every assertion. Without JS data-cv stays (content-visibility: auto), and a
          // full-page capture paints only the blocks that were near the viewport, leaving the rest blank: release
          // every block first (a no-JS visitor's own scrolling renders them the same way), from the top.
          await page.evaluate(() => {
            for (const el of document.querySelectorAll('[data-cv]')) el.removeAttribute('data-cv');
            window.scrollTo({ top: 0, behavior: 'instant' });
          }).catch(() => {});
          await page.waitForTimeout(300);
          await page.screenshot({ path: join(SHOTS, `nojs-${width}-${slugOf(path)}.png`), fullPage: true }).catch(() => {});
          await ctx.close();
        }
      }
    }
  },

  // ---------- Keyboard path ----------
  async keyboard({ browser, pages }) {
    for (const width of pick([1440, 375])) {
      for (const path of pages) {
        const label = `[keyboard ${width} ${path}]`;
        const { ctx, page, bucket } = await open(browser, { width, touch: false });
        try {
          await page.goto(urlOf(path), { waitUntil: 'networkidle' });
          await motionSettled(page);
          const stops = [];
          let first = null, previous = null, repeats = 0;
          for (let i = 0; i < 400; i++) {
            await page.keyboard.press('Tab');
            await scrollSettled(page);
            const f = await page.evaluate(inPageFocus);
            if (f.none) break;
            if (i === 0) {
              first = f.id;
              if (!f.skip) fail(`${label} the first Tab stop is ${f.desc} "${f.text}" (expected the skip link)`);
            } else if (f.id === first) break;   // wrapped around
            if (f.id === previous) { if (++repeats >= 3) { fail(`${label} focus trapped on ${f.desc} "${f.text}"`); break; } continue; }
            repeats = 0;
            previous = f.id;
            stops.push(f);
            const what = `${f.desc} "${f.text}"`;
            if (!f.visible || !f.inViewport) fail(`${label} focused element not visible on screen: ${what}`);
            else if (!f.ring) fail(`${label} no visible focus indicator on ${what} (outline ${f.outline})`);
            if (f.obscured) fail(`${label} focused element obscured by the header: ${what}`);
            if (f.inHidden) fail(`${label} focusable element inside aria-hidden: ${what}`);
          }
          const partly = stops.filter((s) => s.partly && !s.obscured).length;
          if (partly) note(`${label} ${partly} stop(s) partly under the header (2.4.12 AAA, informative)`);
          (groupData().runs ??= []).push({ width, path, stops: stops.length });
          if (!stops.length) fail(`${label} no focusable elements reached`);
          console.log(`  ${width} ${path}: ${stops.length} stops`);
          judge(bucket, label);
        } catch (e) {
          fail(`${label} ${firstLine(e)}`);
        } finally {
          await ctx.close();
        }
      }
    }
  },

  // ---------- Keyboard focus stays in view while Lenis scrolls (§4.8, WCAG 2.4.7 / 2.4.11) ----------
  // Lenis rewrites the scroll position every frame of a jump or a wheel tail; a Tab during that must still end with
  // the new focus on screen. Each key press is judged 500 ms later: inside the band below the fixed header.
  async focusview({ browser, pages }) {
    const FOCUS_MS = 500;
    for (const path of pages.filter((p) => p !== '/404.html')) {
      const label = `[focusview 1440 ${path}]`;
      const { ctx, page, bucket } = await open(browser, { width: 1440, touch: false });
      try {
        await page.goto(urlOf(path), { waitUntil: 'networkidle' });
        await motionSettled(page, 10000);
        const lenis = await page.waitForFunction(() => document.documentElement.classList.contains('lenis'), null, { timeout: 10000, polling: 100 }).then(() => true, () => false);
        if (!lenis) { fail(`${label} Lenis is not running (1440, fine pointer, full motion), so the check has nothing to test`); continue; }
        await sweep(page, { pause: 80 });   // every deferred block and reveal settled, so the jumps measure real heights
        const toTop = async () => { await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })); await page.waitForTimeout(400); };
        // A same-page link to a section at least a viewport away: header section links on home, else one in <main>.
        const jumpHref = await page.evaluate(() => {
          const ok = (a) => {
            const href = a.getAttribute('href') ?? '';
            if (!href.startsWith('#') || href === '#main' || href === '#top' || !a.checkVisibility()) return false;
            const t = document.getElementById(decodeURIComponent(href.slice(1)));
            return !!t && t.getBoundingClientRect().top + scrollY > innerHeight * 2;
          };
          const links = [...document.querySelectorAll('header a[href^="#"], main a[href^="#"]')].filter(ok);
          return (links.find((a) => a.closest('header')) ?? links[0])?.getAttribute('href') ?? null;
        });
        const scenarios = [];
        if (jumpHref) {
          scenarios.push([`jump to ${jumpHref}`, async () => {
            await toTop();
            await page.locator(`header a[href="${jumpHref}"], main a[href="${jumpHref}"]`).filter({ visible: true }).first().focus();
            await page.keyboard.press('Enter');
            await page.waitForTimeout(200);   // mid-scroll
            const id = decodeURIComponent(jumpHref.slice(1));
            const at = await page.evaluate((id) => { const t = document.getElementById(id); const a = document.activeElement; return { ok: !!t && !!a && (a === t || t.contains(a)), desc: a ? `${a.tagName.toLowerCase()}${a.id ? `#${a.id}` : ''}` : 'none' }; }, id);
            if (!at.ok) fail(`${label} the jump to ${jumpHref} left focus on ${at.desc}, not on its heading or section`);
          }]);
        } else note(`${label} no same-page section link at least two viewports away; the jump scenario is skipped`);
        scenarios.push(['Back to top', async () => {
          await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
          await page.waitForTimeout(800);
          await page.locator('footer a[href="#top"], footer a[href="#main"]').first().focus();
          await page.keyboard.press('Enter');
          await page.waitForTimeout(200);
        }]);
        scenarios.push(['wheel flick', async () => {
          await toTop();
          await page.locator('main :is(a[href], button):not([tabindex="-1"])').filter({ visible: true }).first().focus();
          await page.mouse.move(720, 450);
          for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(30); }
        }]);
        for (const [name, setup] of scenarios) {
          for (const key of ['Tab', 'Shift+Tab']) {
            await setup();
            for (let i = 1; i <= 3; i++) {
              await page.keyboard.press(key);
              const f = await page.evaluate(inPageFocusLanded, FOCUS_MS);
              if (!f.ok) fail(`${label} after ${name}, ${key} ${i}: ${f.desc} "${f.text}" is off screen or under the header ${FOCUS_MS} ms later (top ${f.top}, bottom ${f.bottom}; band ${f.header}-${f.vh}; scrollY ${f.y})`);
            }
          }
        }
        (groupData().runs ??= []).push({ path, scenarios: scenarios.map(([n]) => n) });
        judge(bucket, label);
      } catch (e) {
        fail(`${label} ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
    }
  },

  // ---------- Forced colours (§3.1.6): labels on primary buttons and the skip link stay readable ----------
  async forced({ browser, pages }) {
    const MIN = 4.5;
    const judgeAll = (label, items, what) => {
      for (const b of items) if (b.ratio < MIN) fail(`${label} ${what} ${b.desc} "${b.text}": label ${b.color} on ${b.behind} is ${b.ratio}:1 (box ${b.box})`);
    };
    for (const scheme of ['light', 'dark']) {
      for (const width of pick([1440, 375])) {
        for (const path of pages) {
          const label = `[forced ${scheme} ${width} ${path}]`;
          const { ctx, page, bucket } = await open(browser, { width, touch: false, motion: 'reduce', forced: scheme });
          try {
            await page.goto(urlOf(path), { waitUntil: 'networkidle' });
            await page.evaluate(() => document.fonts.ready);
            const primaries = await page.evaluate(inPageForcedText, '.btn--primary');
            judgeAll(label, primaries, 'primary button');
            if (width >= 1024) {
              // The hover state, button by button (each one scrolled into view first).
              const loc = page.locator('.btn--primary').filter({ visible: true });
              for (let i = 0, n = await loc.count(); i < n; i++) {
                await loc.nth(i).hover();
                await page.evaluate(() => document.querySelector('.btn--primary:hover')?.setAttribute('data-qa-hover', ''));
                judgeAll(label, await page.evaluate(inPageForcedText, '[data-qa-hover]'), 'hovered primary button');
                await page.evaluate(() => document.querySelector('[data-qa-hover]')?.removeAttribute('data-qa-hover'));
              }
              await page.mouse.move(0, 0);
            }
            // The skip link is the first Tab stop.
            await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
            await page.keyboard.press('Tab');
            const skip = await page.evaluate(inPageForcedText, 'a[href="#main"]:focus, .skip:focus');
            if (!skip.length) fail(`${label} the first Tab stop is not a visible skip link`);
            judgeAll(label, skip, 'focused skip link');
            (groupData().runs ??= []).push({ scheme, width, path, primaries: primaries.length, worst: Math.min(...primaries.map((b) => b.ratio), ...skip.map((b) => b.ratio)) });
            judge(bucket, label);
          } catch (e) {
            fail(`${label} ${firstLine(e)}`);
          } finally {
            await ctx.close();
          }
        }
      }
    }
  },

  // ---------- Fonts in three engines, plus the main.ts backstop ----------
  async fonts({ browser }) {
    const engines = [['chromium', null], ['webkit', webkit], ['firefox', firefox]];
    for (const [name, type] of engines) await fontRun(browser, name, type);
    await fontRun(browser, 'chromium', null, { stubHead: true });
  },

  // ---------- Firefox: no console warning while the page scrolls under full motion (§9.1: 0 warnings in every engine) ----------
  // Firefox warns when script moves content inside a scroll event (a scroll-linked positioning effect), which no
  // Chromium run can see. Keyboard scrolling (PageDown to the end, End, Home) at 1440 runs Lenis, the reveals and the
  // plate parallax through every section; then cold loads scroll before motion-ready, when native scroll events
  // drive ScrollTrigger (no Lenis yet). Any console warning or error fails, with its text.
  async firefox() {
    const label = '[firefox 1440 /]';
    let ff;
    try {
      ff = await firefox.launch({ headless: true });
    } catch (e) {
      fail(`${label} cannot launch firefox: ${firstLine(e)}. One-time setup: npx playwright-core install webkit firefox`);
      return;
    }
    try {
      const ctx = await ff.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
      const page = await ctx.newPage();
      const bucket = {};
      wire(page, bucket);
      await page.goto(urlOf('/', '?qa=1'), { waitUntil: 'load', timeout: 60000 });
      await page.waitForFunction(() => document.documentElement.classList.contains('motion-ready') && !!window.__qa, null, { timeout: 30000, polling: 100 })
        .catch(() => { throw new Error('the motion runtime never reached motion-ready (or window.__qa is missing)'); });
      await page.mouse.move(720, 450);
      const scroll = () => page.evaluate(() => ({ y: Math.round(scrollY), max: document.documentElement.scrollHeight - innerHeight }));
      let presses = 0, stuck = 0;
      for (let at = await scroll(); presses < 120 && at.y < at.max - 2 && stuck < 3; presses++) {
        await page.keyboard.press('PageDown');
        await page.waitForTimeout(300);
        let next = await scroll();
        if (next.y === at.y) { await page.waitForTimeout(500); next = await scroll(); }   // a smooth scroll settling
        stuck = next.y === at.y ? stuck + 1 : 0;
        at = next;
      }
      if (stuck >= 3) fail(`${label} PageDown stopped scrolling the page before its end (after ${presses} presses)`);
      await page.keyboard.press('End');
      await page.waitForTimeout(1500);
      await page.keyboard.press('Home');
      await page.waitForTimeout(1500);
      const end = await page.evaluate(() => ({ y: Math.round(scrollY), lenis: document.documentElement.classList.contains('lenis'), st: window.__qa?.scrollTriggers() ?? null }));
      for (const c of bucket.console) console.log(`  firefox console [${c.type}] ${c.text}`);
      (groupData().runs ??= []).push({ presses, ...end, console: bucket.console.length, pageErrors: bucket.pageErrors.length });
      console.log(`  ${presses} PageDown presses, End, Home (scrollY ${end.y}, lenis ${end.lenis}, ${end.st} ScrollTriggers): ${bucket.console.length} console warning(s)/error(s)`);
      if (end.y > 2) fail(`${label} Home did not return to the top (scrollY ${end.y})`);
      judge(bucket, label);
      await ctx.close();

      // Cold loads scrolled at once: window.scrollTo straight after `load`, before motion-ready and before Lenis,
      // so ScrollTrigger is driven by native scroll events. Anything that writes a transform or a layout-affecting
      // custom property inside one (a scrubbed tween rendering in ScrollTrigger's synchronous scroll handler) makes
      // Firefox warn. The warning depends on timing (the audit saw it in about 1 load in 3 at 1440), so several
      // loads per width; each logs whether its scroll really started before motion-ready.
      const coldRuns = Math.max(1, Number(process.env.FF_COLD_RUNS) || 3);
      const cold = [];
      for (const width of [1440, 375]) {
        for (let run = 0; run < coldRuns; run++) {
          const coldLabel = `[firefox ${width} / cold ${run + 1}]`;
          const coldCtx = await ff.newContext({ viewport: { width, height: heightFor(width) }, reducedMotion: 'no-preference' });
          const coldPage = await coldCtx.newPage();
          const coldBucket = {};
          wire(coldPage, coldBucket);
          await coldPage.goto(urlOf('/', '?qa=1'), { waitUntil: 'load', timeout: 60000 });
          const early = await coldPage.evaluate(async () => {
            const html = document.documentElement;
            const before = { ready: html.classList.contains('motion-ready'), lenis: html.classList.contains('lenis') };
            for (let y = 0; y <= 3000; y += 150) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
            return before;
          });
          await coldPage.waitForFunction(() => document.documentElement.classList.contains('motion-ready'), null, { timeout: 30000, polling: 100 })
            .catch(() => { throw new Error(`${coldLabel} the motion runtime never reached motion-ready`); });
          await coldPage.waitForTimeout(800);
          cold.push({ width, run: run + 1, ...early, console: coldBucket.console.length });
          console.log(`  ${coldLabel} scrolled at load (motion-ready ${early.ready}, lenis ${early.lenis}): ${coldBucket.console.length} console warning(s)/error(s)`);
          for (const c of coldBucket.console) console.log(`  firefox console [${c.type}] ${c.text}`);
          judge(coldBucket, coldLabel);
          await coldCtx.close();
        }
      }
      groupData().cold = cold;
    } catch (e) {
      fail(`${label} ${firstLine(e)}`);
    } finally {
      await ff.close();
    }
  },

  // ---------- Transfer and size budgets (§8) ----------
  async transfer({ browser, data: site }) {
    const data = groupData();
    // 1. Before-load transfer: 375x667, mobile UA, cold cache.
    {
      const label = '[transfer 375 mobile]';
      const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, userAgent: MOBILE_UA, reducedMotion: 'no-preference' });
      const page = await ctx.newPage();
      const bucket = {};
      wire(page, bucket);
      const bodies = new Map();
      page.on('response', (r) => { bodies.set(r.url(), r.body().then((b) => b, () => null)); });
      try {
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
        await page.goto(BASE, { waitUntil: 'load' });
        const t = await page.evaluate(() => {
          const nav = performance.getEntriesByType('navigation')[0];
          const before = performance.getEntriesByType('resource').filter((e) => e.responseEnd > 0 && e.responseEnd <= nav.loadEventStart);
          return {
            nav: { url: nav.name, transfer: nav.transferSize, encoded: nav.encodedBodySize, decoded: nav.decodedBodySize },
            before: before.map((e) => ({ url: e.name, type: e.initiatorType, transfer: e.transferSize, encoded: e.encodedBodySize, decoded: e.decodedBodySize })),
          };
        });
        const total = t.nav.transfer + t.before.reduce((s, e) => s + e.transfer, 0);
        const zero = t.before.filter((e) => e.transfer === 0 && e.decoded > 0);
        if (t.nav.transfer === 0 || zero.length) note(`${label} ${zero.length + (t.nav.transfer === 0 ? 1 : 0)} entries report transferSize 0 (cache or cross-origin): ${zero.map((e) => e.url).join(', ')}`);
        // The margin left under the budget (negative when over it), printed and recorded: the number to watch on the
        // live site too, where GitHub Pages compresses with its own settings (docs/DEPLOY.md).
        const margin = BUDGET.beforeLoad - total;
        data.beforeLoad = { total, budget: BUDGET.beforeLoad, margin, nav: t.nav, resources: t.before };
        console.log(`  before load: ${kb(total)} (budget ${kb(BUDGET.beforeLoad)}, margin ${kb(margin)}), ${t.before.length + 1} requests`);
        if (total > BUDGET.beforeLoad) fail(`${label} ${kb(total)} transferred before load (budget ${kb(BUDGET.beforeLoad)}): ${[t.nav, ...t.before].map((e) => `${e.url.replace(BASE, '/')} ${kb(e.transfer)}`).join(', ')}`);
        // First-load images: grain.png <= 3 KB and nothing else.
        const images = t.before.filter((e) => /\.(png|jpe?g|webp|avif|gif|svg)(?:[?#]|$)/i.test(e.url) && !/favicon|apple-touch|icon-\d/i.test(e.url));
        for (const img of images) {
          if (!/\/grain\.png(?:[?#]|$)/.test(img.url)) fail(`${label} image loaded before load: ${img.url} (only grain.png is allowed)`);
          else if (img.encoded > BUDGET.grain) fail(`${label} grain.png is ${kb(img.encoded)} (budget ${kb(BUDGET.grain)})`);
        }
        // Tier-1 JS = scripts finished before load (main entry + eager modules), gzip -9 of their bodies.
        let tier1 = 0;
        for (const e of t.before.filter((x) => /\.m?js(?:[?#]|$)/.test(x.url))) {
          const b = await bodies.get(e.url);
          tier1 += b ? gz(b) : e.encoded;
        }
        data.tier1Js = tier1;
        console.log(`  tier-1 JS: ${kb(tier1)} gzip (budget ${kb(BUDGET.tier1Js)})`);
        if (tier1 > BUDGET.tier1Js) fail(`${label} tier-1 JS ${kb(tier1)} gzip (budget ${kb(BUDGET.tier1Js)})`);
        await page.waitForLoadState('networkidle');
        judge(bucket, label);
      } catch (e) {
        fail(`${label} ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
    }
    // 2. Document budgets: HTML gzip, inline CSS gzip, head inline JS (minified estimate), font file sizes.
    {
      const label = '[transfer document]';
      const ctx = await browser.newContext();
      try {
        const html = await (await ctx.request.get(BASE)).text();
        const htmlGz = gz(Buffer.from(html));
        const css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
        const cssGz = gz(Buffer.from(css));
        const head = html.slice(0, Math.max(0, html.search(/<\/head>/i)));
        const inlineJs = [...head.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
          .filter((m) => !/\bsrc=/.test(m[1]) && !/application\/(ld\+)?json/.test(m[1]))
          .map((m) => m[2]).join(';');
        // Rough minification (comments, indentation, newlines) so formatting doesn't count against the budget.
        const headJs = Buffer.byteLength(inlineJs.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s*\n\s*/g, '').replace(/\s{2,}/g, ' '));
        Object.assign(data, { htmlGzip: htmlGz, inlineCssGzip: cssGz, headInlineJs: headJs });
        console.log(`  HTML ${kb(htmlGz)} gzip, inline CSS ${kb(cssGz)} gzip, head JS ${headJs} B`);
        if (htmlGz > BUDGET.html) fail(`${label} HTML / is ${kb(htmlGz)} gzip (budget ${kb(BUDGET.html)})`);
        if (cssGz > BUDGET.inlineCss) fail(`${label} inline CSS is ${kb(cssGz)} gzip (budget ${kb(BUDGET.inlineCss)})`);
        if (headJs > BUDGET.headJs) fail(`${label} head inline JS is ${headJs} B minified (budget ${BUDGET.headJs} B)`);
        // The client case studies' depth page: its own document budget (DESIGN_SPEC Appendix H rw-4).
        const workPath = site?.work.path ?? WORK_PAGE;
        const work = await ctx.request.get(urlOf(workPath));
        if (work.status() !== 200) fail(`${label} ${workPath} answered ${work.status()}`);
        else {
          const workHtml = await work.text();
          const workGz = gz(Buffer.from(workHtml));
          const workCss = gz(Buffer.from([...workHtml.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n')));
          data.work = { path: workPath, htmlGzip: workGz, inlineCssGzip: workCss, budget: BUDGET.workHtml };
          console.log(`  ${workPath}: HTML ${kb(workGz)} gzip (budget ${kb(BUDGET.workHtml)}), inline CSS ${kb(workCss)} gzip`);
          if (workGz > BUDGET.workHtml) fail(`${label} HTML ${workPath} is ${kb(workGz)} gzip (budget ${kb(BUDGET.workHtml)})`);
          if (workCss > BUDGET.inlineCss) fail(`${label} inline CSS of ${workPath} is ${kb(workCss)} gzip (budget ${kb(BUDGET.inlineCss)})`);
        }
        // The public repositories' page: its own document budget (DESIGN_SPEC Appendix I).
        const codePath = site?.code.path ?? CODE_PAGE;
        const code = await ctx.request.get(urlOf(codePath));
        if (code.status() !== 200) fail(`${label} ${codePath} answered ${code.status()}`);
        else {
          const codeHtml = await code.text();
          const codeGz = gz(Buffer.from(codeHtml));
          const codeCss = gz(Buffer.from([...codeHtml.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n')));
          data.code = { path: codePath, htmlGzip: codeGz, inlineCssGzip: codeCss, budget: BUDGET.codeHtml };
          console.log(`  ${codePath}: HTML ${kb(codeGz)} gzip (budget ${kb(BUDGET.codeHtml)}), inline CSS ${kb(codeCss)} gzip`);
          if (codeGz > BUDGET.codeHtml) fail(`${label} HTML ${codePath} is ${kb(codeGz)} gzip (budget ${kb(BUDGET.codeHtml)})`);
          if (codeCss > BUDGET.inlineCss) fail(`${label} inline CSS of ${codePath} is ${kb(codeCss)} gzip (budget ${kb(BUDGET.inlineCss)})`);
        }
      } catch (e) {
        fail(`${label} ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
    }
    // 3. All JS after a full scroll (and every interaction module triggered), 1440 fine pointer, full motion.
    {
      const label = '[transfer js-total]';
      const { ctx, page, bucket } = await open(browser, { width: 1440, touch: false });
      const scripts = new Map();
      page.on('response', (r) => { if (r.request().resourceType() === 'script' || /\.m?js(?:[?#]|$)/.test(r.url())) scripts.set(r.url(), r.body().then((b) => gz(b), () => 0)); });
      try {
        await page.goto(BASE, { waitUntil: 'networkidle' });
        await motionSettled(page, 10000);
        await sweep(page, { pause: 200 });
        await page.evaluate(() => {
          for (const root of document.querySelectorAll('[data-module-load="interaction"]')) root.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        });
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(1000);
        let total = 0;
        const per = [];
        for (const [url, size] of scripts) { const s = await size; total += s; per.push(`${url.replace(BASE, '/')} ${kb(s)}`); }
        data.jsTotal = { total, scripts: per };
        console.log(`  JS after full scroll: ${kb(total)} gzip in ${scripts.size} file(s) (budget ${kb(BUDGET.jsTotal)})`);
        if (total > BUDGET.jsTotal) fail(`${label} ${kb(total)} JS gzip after a full scroll (budget ${kb(BUDGET.jsTotal)}): ${per.join(', ')}`);
        judge(bucket, label);
      } catch (e) {
        fail(`${label} ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
    }
  },

  // ---------- Print ----------
  async print({ browser, pages, data }) {
    for (const edition of EDITIONS) {
      const label = `[print ${edition}]`;
      const { ctx, page, bucket } = await open(browser, { width: 1440, edition, touch: false });
      try {
        await page.goto(BASE, { waitUntil: 'networkidle' });
        await motionSettled(page, 10000);   // print with a live motion run (below-fold from-states applied)
        const palette = await page.evaluate(inPagePalette);
        await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
        await page.emulateMedia({ media: 'print' });
        for (const width of [1440, 375]) {
          await page.setViewportSize({ width, height: 900 });
          await page.waitForTimeout(300);
          const projects = data?.projects.map((p) => ({ index: p.index, name: p.name, url: p.links.repo ?? p.links.releases ?? null })) ?? null;
          const cases = data?.work.published.map((c) => ({ index: c.index, url: `${SITE_ORIGIN}${data.work.path}#${c.slug}` })) ?? null;
          const a = await page.evaluate(printAudit, { palette, projects, cases });
          const at = `${label} ${width}:`;
          const many = (what, items) => {
            if (items.length) fail(`${at} ${what} (${items.length}): ${items.slice(0, 8).join('; ')}${items.length > 8 ? '; ...' : ''}`);
          };
          many('accent colour in print', a.accent);
          many('external links printed without their URL', a.links);
          many('[data-print="hide"] still printed', a.hideShown);
          many('[data-print="show"] not printed', a.showHidden);
          many('[data-print="only"] not printed', a.onlyHidden);
          many('.on-accent not black on white', a.onAccent);
          if (!a.skillsTable) fail(`${at} the skills table is not printed`);
          if (a.projects.expected === 0) fail(`${at} no project articles found on /`);
          else if (a.projects.items !== a.projects.expected) fail(`${at} the print project list has ${a.projects.items} item(s) (expected ${a.projects.expected}, ${data ? 'every project in src/data/projects.ts' : 'one per project article'})`);
          for (const x of a.projects.missingUrl) fail(`${at} print project entry without a URL: ${x}`);
          if (a.projects.items) many('project URLs missing from the print project list', a.projects.unlisted);
          // The Case studies list in §02: one line per published case study, its index first, then its section's URL.
          if (a.cases.expected && a.cases.items !== a.cases.expected) fail(`${at} the printed Case studies list has ${a.cases.items} line(s) (expected ${a.cases.expected}, one per published case study in src/data/work.ts)`);
          many('published case studies missing from the printed Case studies list (index, then the URL of its section on the depth page)', a.cases.missing);
          (groupData().audits ??= []).push({ edition, width, ...a, accent: a.accent.length, links: a.links.length });
        }
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.screenshot({ path: join(SHOTS, `print-${edition}.png`), fullPage: true }).catch(() => {});
        const figs = await page.evaluate(inPageFigCaptions);
        const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
        writeFileSync(join(OUT, `print-${edition}.pdf`), pdf);
        const pagesCount = countPdfPages(pdf);
        console.log(`  ${edition}: PDF ${pagesCount} page(s) -> qa/print-${edition}.pdf`);
        (groupData().pdf ??= {})[edition] = pagesCount;
        if (pagesCount > BUDGET.printPages) fail(`${label} the printed CV is ${pagesCount} A4 pages (max ${BUDGET.printPages})`);
        printedPdf(label, pdf, '/', data, figs);
        await page.emulateMedia({ media: null });
        await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
        judge(bucket, label);
      } catch (e) {
        fail(`${label} ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
    }
    // The client case studies' page: both editions, 1440 and 375 (DESIGN_SPEC Appendix H rw-4).
    const workPath = data?.work.path ?? WORK_PAGE;
    if (pages.includes(workPath)) {
      for (const edition of EDITIONS) {
        const label = `[print ${edition} ${workPath}]`;
        const { ctx, page, bucket } = await open(browser, { width: 1440, edition, touch: false });
        try {
          await page.goto(urlOf(workPath), { waitUntil: 'networkidle' });
          await motionSettled(page, 10000);
          const palette = await page.evaluate(inPagePalette);
          await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
          await page.emulateMedia({ media: 'print' });
          for (const width of [1440, 375]) {
            await page.setViewportSize({ width, height: 900 });
            await page.waitForTimeout(300);
            const at = `${label} ${width}:`;
            const many = (what, items) => {
              if (items.length) fail(`${at} ${what} (${items.length}): ${items.slice(0, 8).join('; ')}${items.length > 8 ? '; ...' : ''}`);
            };
            const a = await page.evaluate(printAudit, { palette, projects: null, cases: null });
            many('accent colour in print', a.accent);
            many('external links printed without their URL', a.links);
            many('[data-print="hide"] still printed', a.hideShown);
            many('[data-print="show"] not printed', a.showHidden);
            many('[data-print="only"] not printed', a.onlyHidden);
            const w = await page.evaluate(inPageWorkPrint);
            many('screen-only parts printed (drawings, legends, Fig. W-0, running heads)', w.screenOnly);
            many('figure captions or step lists not printed', w.missing);
            if (data && w.figures !== data.work.published.length) fail(`${at} ${w.figures} figure caption(s) printed for ${data.work.published.length} published case studies`);
            if (w.flows !== w.figures) fail(`${at} ${w.flows} step list(s) printed for ${w.figures} figure(s)`);
            const figs = await page.evaluate(inPageFigCaptions);
            const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
            const file = `print-${slugOf(workPath)}-${edition}-${width}.pdf`;
            writeFileSync(join(OUT, file), pdf);
            const count = countPdfPages(pdf);
            console.log(`  ${workPath} ${edition} ${width}: PDF ${count} page(s) -> qa/${file}`);
            ((groupData().workPdf ??= {})[edition] ??= {})[width] = count;
            if (count > BUDGET.workPrintPages) fail(`${at} ${count} A4 pages (max ${BUDGET.workPrintPages})`);
            printedPdf(at, pdf, workPath, data, figs);
            (groupData().workAudits ??= []).push({ edition, width, ...w, accent: a.accent.length, links: a.links.length });
          }
          await page.emulateMedia({ media: null });
          await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
          judge(bucket, label);
        } catch (e) {
          fail(`${label} ${firstLine(e)}`);
        } finally {
          await ctx.close();
        }
      }
    }
    // The public repositories' page: both editions, 1440 and 375 (DESIGN_SPEC Appendix I): one printed entry per
    // repository, each with its URL as text, on at most 3 A4 pages.
    const codePath = data?.code.path ?? CODE_PAGE;
    if (pages.includes(codePath)) {
      for (const edition of EDITIONS) {
        const label = `[print ${edition} ${codePath}]`;
        const { ctx, page, bucket } = await open(browser, { width: 1440, edition, touch: false });
        try {
          await page.goto(urlOf(codePath), { waitUntil: 'networkidle' });
          await motionSettled(page, 10000);
          const palette = await page.evaluate(inPagePalette);
          await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
          await page.emulateMedia({ media: 'print' });
          for (const width of [1440, 375]) {
            await page.setViewportSize({ width, height: 900 });
            await page.waitForTimeout(300);
            const at = `${label} ${width}:`;
            const many = (what, items) => {
              if (items.length) fail(`${at} ${what} (${items.length}): ${items.slice(0, 8).join('; ')}${items.length > 8 ? '; ...' : ''}`);
            };
            const a = await page.evaluate(printAudit, { palette, projects: null, cases: null });
            many('accent colour in print', a.accent);
            many('external links printed without their URL', a.links);
            many('[data-print="hide"] still printed', a.hideShown);
            many('[data-print="show"] not printed', a.showHidden);
            many('[data-print="only"] not printed', a.onlyHidden);
            const printed = await page.evaluate(() => [...document.querySelectorAll('.code-print > li')]
              .filter((li) => getComputedStyle(li).display !== 'none').map((li) => li.textContent.replace(/\s+/g, ' ')));
            const repos = data?.code.repos ?? [];
            if (repos.length && printed.length !== repos.length) fail(`${at} ${printed.length} printed entr(ies) for ${repos.length} repositories in src/data codeProjects`);
            many('repositories printed without their URL', repos.filter((r) => !printed.some((t) => t.includes(r.repo))).map((r) => r.slug));
            const figs = await page.evaluate(inPageFigCaptions);
            const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
            const file = `print-${slugOf(codePath)}-${edition}-${width}.pdf`;
            writeFileSync(join(OUT, file), pdf);
            const count = countPdfPages(pdf);
            console.log(`  ${codePath} ${edition} ${width}: PDF ${count} page(s) -> qa/${file}`);
            ((groupData().codePdf ??= {})[edition] ??= {})[width] = count;
            if (count > BUDGET.codePrintPages) fail(`${at} ${count} A4 pages (max ${BUDGET.codePrintPages})`);
            printedPdf(at, pdf, codePath, data, figs);
          }
          await page.emulateMedia({ media: null });
          await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
          judge(bucket, label);
        } catch (e) {
          fail(`${label} ${firstLine(e)}`);
        } finally {
          await ctx.close();
        }
      }
    }
    // Every other page prints too (Ink, as a visitor would): colophon and no overprinted text.
    for (const path of pages.filter((p) => p !== '/' && p !== workPath && p !== codePath)) {
      const label = `[print ink ${path}]`;
      const { ctx, page, bucket } = await open(browser, { width: 1440, touch: false });
      try {
        await page.goto(urlOf(path), { waitUntil: 'networkidle' });
        await motionSettled(page, 10000);
        await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
        await page.emulateMedia({ media: 'print' });
        const figs = await page.evaluate(inPageFigCaptions);
        const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
        writeFileSync(join(OUT, `print-${slugOf(path)}.pdf`), pdf);
        console.log(`  ${path}: PDF ${countPdfPages(pdf)} page(s) -> qa/print-${slugOf(path)}.pdf`);
        printedPdf(label, pdf, path, data, figs);
        await page.emulateMedia({ media: null });
        await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
        judge(bucket, label);
      } catch (e) {
        fail(`${label} ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
    }
  },
};

/**
 * Checks a printed page read back from its PDF (text runs, see pdfTextRuns): the print colophon names the owner,
 * the e-mail and the page's URL (the canonical URL; the site root for the 404 page), no two text lines collide
 * (see pdfCollisions), no 'FIG.' caption is split over two pages, and the Skills caption shares its page with its
 * table's first row (`figs`, from inPageFigCaptions; see pdfCaption).
 */
function printedPdf(label, pdf, path, data, figs) {
  let runs;
  try { runs = pdfTextRuns(pdf); } catch (e) { fail(`${label} the PDF text could not be read: ${firstLine(e)}`); return; }
  const text = runs.map((r) => r.text).join('\n');
  if (!runs.length) { fail(`${label} no text found in the PDF`); return; }
  const url = `${SITE_ORIGIN}${path === '/404.html' ? '/' : path}`;
  const want = [data?.profile?.name, data?.profile?.email, url].filter(Boolean);
  const missing = want.filter((w) => !text.includes(w));
  if (missing.length) fail(`${label} the printed page does not state ${missing.map((m) => `"${m}"`).join(', ')} (print colophon)`);
  const clashes = pdfCollisions(runs);
  for (const c of clashes.slice(0, 6)) fail(`${label} overprinted text on PDF page ${c.page}: "${c.a}" and "${c.b}" (baselines ${c.gap} pt apart at ${c.size} pt type)`);
  if (clashes.length > 6) fail(`${label} ... and ${clashes.length - 6} more overprinted line pair(s)`);
  const captions = [];
  for (const caption of figs?.captions ?? []) {
    const short = caption.slice(0, 40);
    const found = pdfCaption(runs, caption);
    if (!found) { note(`${label} caption "${short}" not found line by line in the PDF text; its page break is not checked`); continue; }
    captions.push({ caption: short, pages: found.pages });
    if (found.pages.length > 1) fail(`${label} caption "${short}" is split over PDF pages ${found.pages.join(' and ')}`);
    if (figs.skills && caption === figs.skills.caption) {
      const row = pdfFirstRow(runs, found.end, figs.skills.row);
      const last = found.pages[found.pages.length - 1];
      if (!row) note(`${label} the Skills table's first row (${figs.skills.row.join(', ')}) was not found after its caption in the PDF text`);
      else if (row.page !== last) fail(`${label} the Skills caption ends on PDF page ${last} but the table's first row ("${row.text.trim()}") is on page ${row.page}`);
    }
  }
  // A section head ([data-print="keep"]: a folio, h2 and deck, or a case study's label block) must not end a page:
  // the lowest line of every page but the last must not be a line of one.
  const heads = (figs?.keeps ?? []).map(pdfKey).filter(Boolean);
  const lastPage = Math.max(...runs.map((r) => r.page));
  const stranded = [];
  for (let pg = 1; pg < lastPage; pg++) {
    const onPage = runs.filter((r) => r.page === pg && pdfKey(r.text).length >= 3);
    if (!onPage.length) continue;
    const low = onPage.reduce((a, b) => (b.base < a.base ? b : a));   // PDF space: y grows upward
    const key = pdfKey(low.text);
    if (heads.some((h) => h.includes(key))) stranded.push(`page ${pg}: "${low.text.trim().slice(0, 40)}"`);
  }
  for (const x of stranded) fail(`${label} a section head ends PDF ${x} (it must stay with what follows it)`);
  (groupData().pdfText ??= []).push({ label, runs: runs.length, collisions: clashes.length, minGap: pdfMinGap(runs), captions, stranded: stranded.length });
}

/** In-page, under print media: every printed 'FIG.' caption (caption, figcaption), the Skills table's caption and
 *  first-row cell texts, and the text of every printed section head ([data-print="keep"]), whitespace-normalised. */
function inPageFigCaptions() {
  const norm = (t) => (t ?? '').replace(/\s+/g, ' ').trim();
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const captions = [...document.querySelectorAll('caption, figcaption')].filter(shown).map((el) => norm(el.textContent)).filter((t) => /^FIG\./i.test(t));
  const table = document.querySelector('#skills table');
  const row = table?.rows[0];
  const skills = table?.caption && shown(table)
    ? { caption: norm(table.caption.textContent), row: row ? [...row.cells].map((c) => norm(c.textContent)).filter((t) => t.length > 1) : [] }
    : null;
  const keeps = [...document.querySelectorAll('[data-print="keep"]')].filter(shown).map((el) => norm(el.innerText));
  return { captions, skills, keeps };
}

/** Compares PDF text and DOM text: NFKC, no whitespace, no invisible characters (the word joiners after the hyphens
 *  of compounds, soft hyphens and zero-width spaces are in the DOM text, not in the PDF's), lower case. */
const pdfKey = (t) => String(t ?? '').normalize('NFKC').replace(/[\s\u00AD\u200B-\u200D\u2060\uFEFF]+/g, '').toLowerCase();

/**
 * A caption's lines in the PDF text runs: the run that starts it ('FIG. …'), then the following runs that continue
 * its text in order (up to 6 unrelated runs in between are skipped). Returns the pages it is printed on and the index
 * of its last run, or null when its text cannot be followed to the end (hyphenation, an unmapped glyph).
 */
function pdfCaption(runs, caption) {
  const want = pdfKey(caption);
  for (let i = 0; i < runs.length; i++) {
    const head = pdfKey(runs[i].text);
    if (!head.startsWith('fig.') || !want.startsWith(head)) continue;
    let rest = want.slice(head.length);
    const pages = new Set([runs[i].page]);
    let end = i;
    for (let j = i + 1, skipped = 0; rest && j < runs.length && skipped <= 6; j++) {
      const t = pdfKey(runs[j].text);
      if (!t) continue;
      if (rest.startsWith(t)) { rest = rest.slice(t.length); pages.add(runs[j].page); end = j; } else skipped++;
    }
    if (!rest) return { pages: [...pages].sort((a, b) => a - b), end };
  }
  return null;
}

/** The first run after `from` that is (or starts) one of the table's first-row cell texts. */
function pdfFirstRow(runs, from, cells) {
  const keys = cells.map(pdfKey).filter((k) => k.length > 1);
  for (let j = from + 1; j < Math.min(runs.length, from + 80); j++) {
    const t = pdfKey(runs[j].text);
    if (t.length > 1 && keys.some((k) => k === t || k.startsWith(t) || t.startsWith(k))) return runs[j];
  }
  return null;
}

/**
 * In-page (/work/platform/): every figure.arch with what shows of it (its drawing and legend, displayed or not; its
 * caption; the step list its aria-describedby names), the drawing's ids, filters and accent count; and, per case
 * slug, the section it renders as and how many figures that holds.
 */
function inPageFigures({ published, held }) {
  const shown = (el) => !!el && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const displayed = (el) => !!el && el.checkVisibility();
  const out = { figures: [], sections: {} };
  for (const fig of document.querySelectorAll('figure.arch')) {
    const section = fig.closest('section[id]');
    const plate = fig.querySelector('.arch__plate');
    const legend = fig.querySelector('.arch__legend');
    const cap = fig.querySelector('figcaption.arch__cap');
    const svg = plate?.querySelector('svg.arch__art');   // the drawing (svg.arch__base is the frame layer's grid)
    const svgs = plate ? [...plate.querySelectorAll('svg')] : [];
    const described = (fig.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean).map((x) => document.getElementById(x));
    const flow = described.find((el) => el?.matches('ol.wp-flow'));
    const hiddenFromAt = (el) => !el || el.closest('[aria-hidden="true"]') !== null;
    out.figures.push({
      id: fig.dataset.arch ?? '(no data-arch)', section: section?.id ?? null,
      plate: displayed(plate), legend: displayed(legend),
      caption: shown(cap) && /^FIG\. W-\d/.test((cap?.textContent ?? '').trim()),
      hidden: !!plate && hiddenFromAt(plate) && hiddenFromAt(legend),
      svg: !!svg,
      ids: svgs.reduce((n, el) => n + el.querySelectorAll('[id]').length + (el.id ? 1 : 0), 0),
      filters: svgs.reduce((n, el) => n + el.querySelectorAll('filter, [filter]').length + [el, ...el.querySelectorAll('*')].filter((x) => getComputedStyle(x).filter !== 'none').length, 0),
      accents: svg ? svg.querySelectorAll('.p-acc').length : 0,
      flow: !!flow, flowShown: shown(flow), flowSame: !!flow && flow.closest('section[id]') === section,
    });
  }
  for (const slug of [...(published ?? []), ...held]) {
    const sec = document.getElementById(slug);
    out.sections[slug] = sec ? { tag: sec.tagName.toLowerCase(), figures: sec.querySelectorAll('figure.arch').length } : null;
  }
  return out;
}

/** Init script: collects Long Tasks API entries (> 50 ms) into window.__qaLong from the start of the page. */
function observeLongTasks() {
  window.__qaLong = [];
  try {
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__qaLong.push({ start: Math.round(e.startTime), ms: Math.round(e.duration) }); })
      .observe({ type: 'longtask', buffered: true });
  } catch { /* no Long Tasks API */ }
}

/** In-page: long tasks after the load event (`init`) and before it (`early`). */
function readLongTasks() {
  const load = performance.getEntriesByType('navigation')[0]?.loadEventEnd ?? 0;
  const tasks = window.__qaLong ?? [];
  return { init: tasks.filter((t) => t.start >= load && t.ms > 50), early: tasks.filter((t) => t.start < load) };
}

/** A load of `path` at SLOW_PHONE (CPU throttled): its init long tasks judged by CPU x rate, or null when motion
 *  never got ready. */
async function slowPhoneLongTasks(browser, path) {
  const { width, height, dpr, cpu } = SLOW_PHONE;
  const { ctx, page } = await open(browser, { width, height, dpr, touch: true });
  try {
    await ctx.addInitScript(observeLongTasks);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    const trace = await startTaskTrace(ctx, page);
    await page.goto(urlOf(path, '?qa=1'), { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => document.documentElement.classList.contains('motion-ready'), null, { timeout: 45000, polling: 200 });
    await page.waitForTimeout(500 * cpu);
    return withCpu(await page.evaluate(readLongTasks), await trace.stop(), cpu);
  } catch {
    return null;
  } finally {
    await ctx.close();
  }
}

/** A second, fresh load of `path` for the long-task budget: its long tasks, or null when motion never got ready. */
async function remeasureLongTasks(browser, width, path) {
  const { ctx, page } = await open(browser, { width, touch: width < 1024 });
  try {
    await ctx.addInitScript(observeLongTasks);
    const trace = await startTaskTrace(ctx, page);
    await page.goto(urlOf(path, '?qa=1'), { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.documentElement.classList.contains('motion-ready'), null, { timeout: 15000, polling: 100 });
    await page.waitForTimeout(500);
    return withCpu(await page.evaluate(readLongTasks), await trace.stop());
  } catch {
    return null;
  } finally {
    await ctx.close();
  }
}

/**
 * The Long Tasks API measures wall time, so on a busy machine the OS descheduling the renderer for 60-150 ms turns
 * any task, even one doing 2 ms of work, into a "long task" (traces show the raster workers stalled at the same
 * moment). The budget is about our init code, so a trace of the same load gives each long task's main-thread CPU
 * time (the top-level tasks overlapping it, `tdur`): over the budget it is a long task; within it, a stall (a note).
 */
async function startTaskTrace(ctx, page) {
  const cdp = await ctx.newCDPSession(page);
  const events = [];
  cdp.on('Tracing.dataCollected', (d) => events.push(...d.value));
  await cdp.send('Tracing.start', { categories: 'blink.user_timing,loading,devtools.timeline,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' });
  return {
    async stop() {
      const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve));
      await cdp.send('Tracing.end').catch(() => {});
      await Promise.race([done, new Promise((resolve) => setTimeout(resolve, 10_000))]);
      return events;
    },
  };
}

/**
 * Adds each init long task's main-thread CPU time (x `rate` under CPU throttling, which stretches wall time by that
 * factor) and splits off scheduling stalls (CPU within the budget). Each task also gets `work`: the heaviest kinds
 * of trace event inside it and the scripts it ran, so a failure names its cause.
 */
function withCpu(lt, events, rate = 1) {
  const nav = events.filter((e) => e.name === 'navigationStart' && String(e.args?.data?.documentLoaderURL ?? '').startsWith('http')).sort((a, b) => b.ts - a.ts)[0];
  if (!nav) return { ...lt, stalls: [] };
  const names = new Map(events.filter((e) => e.ph === 'M' && e.name === 'thread_name').map((e) => [`${e.pid}:${e.tid}`, e.args?.name]));
  const main = [...names].find(([k, n]) => n === 'CrRendererMain' && k.startsWith(`${nav.pid}:`))?.[0];
  if (!main) return { ...lt, stalls: [] };
  const tasks = events.filter((e) => `${e.pid}:${e.tid}` === main && e.ph === 'X' && (e.name === 'RunTask' || e.name === 'ThreadControllerImpl::RunTask') && typeof e.tdur === 'number');
  const cpuOf = (t) => {
    const from = nav.ts + t.start * 1000 - 2000, to = nav.ts + (t.start + t.ms) * 1000 + 2000;
    const top = []; for (const e of tasks.filter((e) => e.ts >= from && e.ts + e.dur <= to).sort((a, b) => a.ts - b.ts)) { const l = top[top.length - 1]; if (l && e.ts < l.ts + l.dur) continue; top.push(e); }
    return top.length ? Math.round(Math.max(...top.map((e) => e.tdur)) / 1000) : undefined;
  };
  const workOf = (t) => {
    const from = nav.ts + t.start * 1000, to = from + t.ms * 1000;
    const inside = events.filter((e) => `${e.pid}:${e.tid}` === main && e.ph === 'X' && e.ts >= from - 2000 && e.ts + (e.dur ?? 0) <= to + 2000);
    const kinds = {};
    for (const e of inside) if (WORK_EVENTS.has(e.name)) kinds[e.name] = (kinds[e.name] ?? 0) + (e.tdur ?? e.dur ?? 0) / 1000;
    const scripts = new Set(inside.map((e) => String(e.args?.data?.url ?? '').split('/').pop()).filter((u) => /\.js$/.test(u)).map((u) => u.replace(/[.-][\w-]{8}\.js$/, '')));
    const top = Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${Math.round(v * rate)} ms`);
    return [...top, scripts.size ? `in ${[...scripts].slice(0, 3).join(', ')}` : ''].filter(Boolean).join(', ');
  };
  const init = lt.init.map((t) => ({ ...t, cpu: cpuOf(t), work: rate > 1 ? workOf(t) : undefined }));
  const long = (t) => t.cpu === undefined || t.cpu * rate > BUDGET.longTaskMs;
  return { ...lt, init: init.filter(long), stalls: init.filter((t) => !long(t)) };
}

/** Trace event kinds that make up a long task (named in budget failures). */
const WORK_EVENTS = new Set(['v8.evaluateModule', 'EvaluateScript', 'FunctionCall', 'FireIdleCallback', 'TimerFire', 'RunMicrotasks', 'UpdateLayoutTree', 'Layout', 'Paint', 'PrePaint', 'Layerize', 'Commit', 'ParseHTML', 'V8.CompileCode', 'MajorGC', 'MinorGC']);

/** One font run. Chromium also checks the Mona preload and file sizes; `stubHead` disables the head script's detection. */
async function fontRun(chromeBrowser, name, type, { stubHead = false } = {}) {
  const label = `[fonts ${name}${stubHead ? ' backstop' : ''}]`;
  let browser = chromeBrowser, own = false;
  if (type) {
    try {
      browser = await type.launch({ headless: true });
      own = true;
    } catch (e) {
      fail(`${label} cannot launch ${name}: ${firstLine(e)}. One-time setup: npx playwright-core install webkit firefox`);
      return;
    }
  }
  if (own) {
    // A freshly launched engine spends its first navigation starting up (seconds in Firefox); load the page once
    // in a throwaway context so the timing below measures the site. Contexts share no cache: that run is still cold.
    const warm = await browser.newContext();
    await (await warm.newPage()).goto(BASE, { waitUntil: 'load', timeout: 30000 }).catch(() => {});
    await warm.close();
  }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    if (stubHead) {
      // The head script finds Mona through document.fonts.forEach; make that a no-op so only main.ts can set fonts-ready.
      await ctx.addInitScript(() => { try { FontFaceSet.prototype.forEach = function () {}; } catch { /* older engines */ } });
    }
    const page = await ctx.newPage();
    const bucket = {};
    wire(page, bucket);
    const fonts = new Map();
    page.on('response', (r) => {
      if (r.request().resourceType() === 'font' || /\.(woff2?|ttf|otf)(?:[?#]|$)/i.test(r.url())) fonts.set(r.url(), r);
    });
    await page.goto(BASE, { waitUntil: 'commit' });
    let readyAt = null;
    try {
      await page.waitForFunction(() => document.documentElement.classList.contains('fonts-ready'), null, { timeout: BUDGET.fontsReadyMs + 500, polling: 50 });
      readyAt = await page.evaluate(() => Math.round(performance.now()));
    } catch { /* reported below */ }
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(500);
    const html = await page.evaluate(() => ({ classes: document.documentElement.className }));
    (groupData().runs ??= []).push({ engine: name, stubHead, readyAt, fonts: [...fonts.keys()], classes: html.classes });
    console.log(`  ${name}${stubHead ? ' (head detection stubbed)' : ''}: fonts-ready at ${readyAt ?? 'never'} ms, ${fonts.size} font file(s)`);
    if (readyAt === null || readyAt > BUDGET.fontsReadyMs) fail(`${label} html.fonts-ready ${readyAt === null ? 'never appeared' : `appeared at ${readyAt} ms`} (within ${BUDGET.fontsReadyMs} ms)`);
    if (stubHead && !/\bmast-skip\b/.test(html.classes)) note(`${label} mast-skip absent: the head-script stub may not have taken effect`);
    if (fonts.size !== BUDGET.fontFiles) fail(`${label} ${fonts.size} font file(s) transferred (expected exactly ${BUDGET.fontFiles}): ${[...fonts.keys()].join(', ')}`);
    if (name === 'chromium' && !stubHead) {
      const pre = await page.evaluate(() => {
        const urls = [];
        for (const sheet of document.styleSheets) {
          let rules;
          try { rules = sheet.cssRules; } catch { continue; }
          for (const r of rules) {
            if (!(r instanceof CSSFontFaceRule)) continue;
            const family = r.style.getPropertyValue('font-family').replace(/["']/g, '').trim();
            if (!/^Mona Sans/i.test(family) || /fallback/i.test(family)) continue;
            for (const m of r.style.getPropertyValue('src').matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) urls.push(new URL(m[1], location.href).href);
          }
        }
        return { mona: urls, preloads: [...document.querySelectorAll('link[rel="preload"][as="font"]')].map((l) => l.href) };
      });
      if (!pre.mona.length) fail(`${label} no @font-face for Mona Sans found`);
      else if (!pre.mona.some((u) => pre.preloads.includes(u))) fail(`${label} Mona Sans is not preloaded (preloads: ${pre.preloads.join(', ') || 'none'})`);
      for (const [url, res] of fonts) {
        const size = (await res.body().catch(() => Buffer.alloc(0))).length;
        const isMona = pre.mona.includes(url);
        const cap = isMona ? BUDGET.mona : BUDGET.mono;
        if (size > cap) fail(`${label} ${isMona ? 'Mona Sans' : 'JetBrains Mono'} file is ${kb(size)} (budget ${kb(cap)}): ${url}`);
      }
    }
    // Engines differ in what they log; errors and failed requests are failures everywhere, warnings too.
    judge(bucket, label);
  } catch (e) {
    fail(`${label} ${firstLine(e)}`);
  } finally {
    await ctx.close();
    if (own) await browser.close();
  }
}

/**
 * In-page, under print media: the §6.12 acceptance. `palette` = computed accent colours of the current edition;
 * `projects` = each project in src/data as { index, name, url } (url: repo, else releases, else null: a project
 * whose link is withheld prints without one), or null when the data could not be read.
 */
function printAudit({ palette, projects, cases }) {
  const d = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
  const rgb = (s) => (s.match(/[\d.]+/g) ?? []).map(Number);
  const pal = palette.map(rgb);
  const isAccent = (s) => {
    const c = rgb(s);
    if (c.length < 3 || (c.length === 4 && c[3] < 0.1)) return false;
    return pal.some((p) => Math.abs(p[0] - c[0]) <= 3 && Math.abs(p[1] - c[1]) <= 3 && Math.abs(p[2] - c[2]) <= 3);
  };
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const out = { accent: [], links: [], hideShown: [], showHidden: [], onlyHidden: [], onAccent: [], skillsTable: false, projects: { expected: 0, items: 0, missingUrl: [], unlisted: [] }, cases: { expected: 0, items: 0, missing: [] } };
  for (const el of document.body.querySelectorAll('*')) {
    if (!shown(el)) continue;
    const cs = getComputedStyle(el);
    const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if ((ownText || el instanceof SVGElement) && isAccent(cs.color)) out.accent.push(`${d(el)} color ${cs.color}`);
    if (isAccent(cs.backgroundColor)) out.accent.push(`${d(el)} background ${cs.backgroundColor}`);
    if (cs.backgroundImage !== 'none' && (cs.backgroundImage.match(/rgba?\([^)]*\)|#[0-9a-f]{3,8}\b/gi) ?? []).some(isAccent)) out.accent.push(`${d(el)} background-image ${cs.backgroundImage.slice(0, 60)}`);
    if (el instanceof SVGElement && !(el instanceof SVGSVGElement)) {
      if (isAccent(cs.fill)) out.accent.push(`${d(el)} fill ${cs.fill}`);
      if (isAccent(cs.stroke)) out.accent.push(`${d(el)} stroke ${cs.stroke}`);
    }
    if (out.accent.length > 12) break;
  }
  const strip = (s) => s.replace(/https?:\/\//g, '').replace(/\/(?=[\s)"']|$)/g, '');
  for (const a of document.querySelectorAll('a[href]')) {
    if (!shown(a)) continue;
    let url;
    try { url = new URL(a.href); } catch { continue; }
    if (!/^https?:$/.test(url.protocol) || url.origin === location.origin) continue;
    const want = strip(a.href);
    const after = getComputedStyle(a, '::after');
    const attr = a.getAttribute('data-print-url') ?? '';
    const viaAfter = after.display !== 'none' && after.content !== 'none' && (strip(after.content).includes(want) || (/attr\(\s*data-print-url\s*\)/.test(after.content) && strip(attr).includes(want)));
    const block = a.closest('li, p, dd, td, figcaption') ?? a.parentElement;
    const viaText = strip(a.textContent ?? '').includes(want) || strip(block?.textContent ?? '').includes(want);
    if (!viaAfter && !viaText) out.links.push(`${d(a)} "${(a.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30)}" -> ${a.href}`);
  }
  for (const el of document.querySelectorAll('[data-print="hide"]')) if (shown(el)) out.hideShown.push(d(el));
  for (const el of document.querySelectorAll('[data-print="show"]')) {
    const r = el.getBoundingClientRect();
    if (!shown(el) || r.width <= 1 || r.height <= 1) out.showHidden.push(d(el));
  }
  for (const el of document.querySelectorAll('[data-print="only"]')) if (!shown(el)) out.onlyHidden.push(d(el));
  for (const el of document.querySelectorAll('.on-accent')) {
    const cs = getComputedStyle(el);
    const c = rgb(cs.color), bg = rgb(cs.backgroundColor);
    const dark = c.length >= 3 && Math.max(c[0], c[1], c[2]) <= 0x44;
    const clear = (bg.length === 4 && bg[3] < 0.05) || (bg.length >= 3 && bg[0] >= 250 && bg[1] >= 250 && bg[2] >= 250);
    if (shown(el) && (!dark || !clear || cs.backgroundImage !== 'none')) out.onAccent.push(`${d(el)} color ${cs.color}, background ${cs.backgroundColor} ${cs.backgroundImage === 'none' ? '' : cs.backgroundImage.slice(0, 40)}`);
  }
  out.skillsTable = [...document.querySelectorAll('#skills table')].some(shown);
  out.projects.expected = projects ? projects.length : document.querySelectorAll('#projects article[id^="project-"]').length;
  const lists = [...document.querySelectorAll('#projects [data-print="only"]')];
  const items = lists.flatMap((l) => (l.matches('li') ? [l] : [...l.querySelectorAll('li')])).filter(shown);
  out.projects.items = items.length;
  // An entry may lack a URL only when its project has none in src/data (Project.linkWithheld), matched by
  // "<index> <name>", the way the entry starts.
  const textOf = (li) => (li.textContent ?? '').replace(/\s+/g, ' ').trim();
  const withheld = (projects ?? []).filter((p) => !p.url).map((p) => `${p.index} ${p.name}`.replace(/\s+/g, ' '));
  out.projects.withheld = withheld;
  out.projects.missingUrl = items.filter((li) => !/https?:\/\/\S+/.test(textOf(li)) && !withheld.some((w) => textOf(li).startsWith(w))).map((li) => textOf(li).slice(0, 40));
  const listed = items.map((li) => strip(li.textContent ?? ''));
  out.projects.unlisted = (projects ?? []).filter((p) => p.url && !listed.some((t) => t.includes(strip(p.url)))).map((p) => p.url);
  // §02's printed Case studies list (WorkCases): one line per published case, '<index> <title> <its section's URL>'.
  if (cases) {
    const lines = [...document.querySelectorAll('#work [data-print="only"] li')].filter(shown).map(textOf);
    out.cases.expected = cases.length;
    out.cases.items = lines.length;
    // The URL prints without its scheme ('audacity01.github.io/work/platform/#care-plan'), so each line fits.
    const bare = (url) => url.replace(/^https?:\/\//, '');
    out.cases.missing = cases.filter((c) => !lines.some((t) => t.startsWith(`${c.index} `) && t.includes(bare(c.url)))).map((c) => `${c.index} ${bare(c.url)}`);
  }
  return out;
}

/** In-page: the colours print must not use (the accent and signal tokens, and the contact panel's background). */
function inPagePalette() {
  const probe = document.createElement('span');
  document.body.append(probe);
  const out = new Set();
  for (const v of ['--accent', '--accent-hover', '--accent-core', '--signal', '--signal-hover']) {
    probe.style.color = '';
    probe.style.color = `var(${v})`;
    out.add(getComputedStyle(probe).color);
  }
  for (const m of getComputedStyle(document.documentElement).getPropertyValue('--panel-bg').matchAll(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi)) {
    probe.style.color = m[0];
    out.add(getComputedStyle(probe).color);
  }
  probe.remove();
  return [...out];
}

/** In-page, under print media on /work/platform/: the screen-only parts that print (drawings, legends, Fig. W-0, the
 *  running heads), the captions and step lists that don't, and how many of each print. */
function inPageWorkPrint() {
  const d = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const screenOnly = [...document.querySelectorAll('.arch__plate, .arch__legend, figure.path, .wp-sec__run')].filter(shown).map(d);
  const caps = [...document.querySelectorAll('figure.arch figcaption.arch__cap')];
  const flows = [...document.querySelectorAll('ol.wp-flow')];
  const missing = [...caps, ...flows].filter((el) => !shown(el)).map(d);
  return { screenOnly, missing, figures: caps.filter(shown).length, flows: flows.filter(shown).length };
}

/** Page count of a Chromium PDF: the page tree's /Count, cross-checked with the /Type /Page objects. */
function countPdfPages(buf) {
  const s = buf.toString('latin1');
  const pages = (s.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
  const counts = [...s.matchAll(/<<[^<>]*\/Type\s*\/Pages[^<>]*>>/g)].map((m) => Number(m[0].match(/\/Count\s+(\d+)/)?.[1] ?? 0));
  return Math.max(pages, ...counts, 0);
}

/**
 * The text of a Chromium (Skia) PDF, read back without dependencies: one entry per text line drawn, in page order,
 * { page, text, x0, x1, base, size } in PDF points (y up). Covers what Skia writes: plain objects (no object or xref
 * streams), FlateDecode content streams, simple and Type3 fonts (Chromium embeds variable fonts as Type3) with
 * ToUnicode CMaps, q/Q/cm, BT/ET/Tf/Tm/Td/TD/T-star/TL/Tc/Tw/Tz/Ts with Tj/TJ/'/", and Form XObjects. A line is a run
 * of glyphs in one BT..ET block on one baseline; only horizontal text is measured.
 */
function pdfTextRuns(buf) {
  const s = buf.toString('latin1');
  /** Index after the '>>' that closes the dictionary opening at s[i] ('<<'). */
  const dictEnd = (str, i) => {
    let depth = 0;
    for (let k = i; k < str.length - 1; k++) {
      if (str[k] === '<' && str[k + 1] === '<') { depth++; k++; }
      else if (str[k] === '>' && str[k + 1] === '>') { depth--; k++; if (depth === 0) return k + 1; }
      else if (str[k] === '(') { for (k++; k < str.length && str[k] !== ')'; k++) if (str[k] === '\\') k++; }
    }
    return str.length;
  };
  const objs = new Map();
  const head = /(\d+) 0 obj\b/g;
  for (let m; (m = head.exec(s));) {
    const start = m.index + m[0].length;
    const lead = s.slice(start, start + 64).trimStart();
    let body, stream = null, next;
    if (lead.startsWith('<<')) {
      const open = s.indexOf('<<', start);
      const end = dictEnd(s, open);
      body = s.slice(open, end);
      const sm = s.slice(end, end + 24).match(/^\s*stream\r?\n/);
      if (sm) {
        const dataStart = end + sm[0].length;
        const direct = body.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
        const len = direct ? Number(direct[1]) : s.indexOf('endstream', dataStart) - dataStart;
        stream = { start: dataStart, len, flate: /\/FlateDecode/.test(body) };
        next = dataStart + len;
      } else next = end;
    } else {
      next = s.indexOf('endobj', start);
      body = s.slice(start, next).trim();
    }
    objs.set(Number(m[1]), { body, stream });
    head.lastIndex = Math.max(next, start);
  }
  const streams = new Map();
  const data = (id) => {
    if (streams.has(id)) return streams.get(id);
    const o = objs.get(id);
    let out = '';
    if (o?.stream) {
      const raw = buf.subarray(o.stream.start, o.stream.start + o.stream.len);
      try { out = (o.stream.flate ? inflateSync(raw, { finishFlush: zlibConstants.Z_SYNC_FLUSH }) : raw).toString('latin1'); } catch { out = ''; }
    }
    streams.set(id, out);
    return out;
  };
  const refIn = (str, key) => Number(str.match(new RegExp(`/${key}\\s+(\\d+)\\s+0\\s+R`))?.[1] ?? NaN);
  /** /key's dictionary, inline or by reference ('' when absent). */
  const dictIn = (str, key) => {
    const i = str.search(new RegExp(`/${key}\\s*(?:<<|\\d+\\s+0\\s+R)`));
    if (i < 0) return '';
    const rest = str.slice(i + key.length + 1).trimStart();
    return rest.startsWith('<<') ? rest.slice(0, dictEnd(rest, 0)) : objs.get(Number(rest.match(/^\d+/)[0]))?.body ?? '';
  };
  const fonts = new Map();
  const fontOf = (id) => {
    if (fonts.has(id)) return fonts.get(id);
    const body = objs.get(id)?.body ?? '';
    const type0 = /\/Subtype\s*\/Type0/.test(body);
    const matrix = (body.match(/\/FontMatrix\s*\[([^\]]*)\]/)?.[1] ?? '.001 0 0 .001 0 0').trim().split(/\s+/).map(Number);
    const first = Number(body.match(/\/FirstChar\s+(\d+)/)?.[1] ?? 0);
    const wRef = refIn(body, 'Widths');
    const wList = body.match(/\/Widths\s*\[([^\]]*)\]/)?.[1] ?? (Number.isNaN(wRef) ? '' : (objs.get(wRef)?.body ?? '').replace(/^\[|\]$/g, ''));
    const widths = wList.trim().split(/\s+/).filter(Boolean).map(Number);
    const uni = new Map();
    const tu = refIn(body, 'ToUnicode');
    if (!Number.isNaN(tu)) {
      const cmap = data(tu);
      const hex = (h) => String.fromCodePoint(...(h.match(/.{1,4}/g) ?? []).map((x) => parseInt(x, 16)));
      for (const b of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const e of b[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) uni.set(parseInt(e[1], 16), hex(e[2]));
      for (const b of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
        for (const e of b[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g)) {
          const lo = parseInt(e[1], 16), hi = parseInt(e[2], 16);
          if (e[3].startsWith('[')) [...e[3].matchAll(/<([0-9a-fA-F]*)>/g)].forEach((x, k) => uni.set(lo + k, hex(x[1])));
          else for (let c = lo, base = parseInt(e[3].slice(1, -1), 16); c <= hi; c++) uni.set(c, String.fromCodePoint(base + c - lo));
        }
      }
    }
    const f = { bytes: type0 ? 2 : 1, scale: type0 ? 0.001 : Math.abs(matrix[0]) || 0.001, width: (c) => widths[c - first] ?? (type0 ? 500 : 0), uni: (c) => uni.get(c) ?? '' };
    fonts.set(id, f);
    return f;
  };
  const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
  const lines = [];
  const run = (content, resources, ctm0, pageNo, depth) => {
    const fontRes = dictIn(resources, 'Font');
    const xRes = dictIn(resources, 'XObject');
    let ctm = ctm0, tm = [1, 0, 0, 1, 0, 0], tlm = tm, f = null, size = 0, tc = 0, tw = 0, th = 1, tl = 0, rise = 0, line = null;
    const stack = [];
    const show = (str) => {
      if (!f) return;
      for (let i = 0; i + f.bytes <= str.length; i += f.bytes) {
        const c = f.bytes === 2 ? (str.charCodeAt(i) << 8) | str.charCodeAt(i + 1) : str.charCodeAt(i);
        const w = f.width(c) * f.scale;
        const trm = mul([size * th, 0, 0, size, 0, rise], mul(tm, ctm));
        const horizontal = Math.abs(trm[1]) < 1e-6 && Math.abs(trm[2]) < 1e-6;
        const x0 = trm[4], x1 = trm[4] + trm[0] * w, base = trm[5], h = Math.abs(trm[3]);
        const ch = f.uni(c);
        if (horizontal && ch) {
          if (!line || Math.abs(line.base - base) > 0.5 || line.page !== pageNo) { line = { page: pageNo, text: '', x0: Infinity, x1: -Infinity, base, size: h }; lines.push(line); }
          line.text += ch;
          if (ch.trim()) { line.x0 = Math.min(line.x0, x0, x1); line.x1 = Math.max(line.x1, x0, x1); line.size = Math.max(line.size, h); }
        }
        tm = mul([1, 0, 0, 1, (w * size + tc + (c === 32 && f.bytes === 1 ? tw : 0)) * th, 0], tm);
      }
    };
    const operands = [];
    let arr = null;
    const token = /\/[^\s/[\]<>()]+|<<|>>|<[0-9a-fA-F\s]*>|\((?:\\.|[^\\)])*\)|\[|\]|[-+]?(?:\d*\.\d+|\d+\.?)|[A-Za-z'"*]+\d?/g;
    for (const [tok] of content.matchAll(token)) {
      if (tok === '[') { arr = []; continue; }
      if (tok === ']') { operands.push(arr ?? []); arr = null; continue; }
      let val;
      if (/^[-+]?(?:\d*\.\d+|\d+\.?)$/.test(tok)) val = Number(tok);
      else if (tok.startsWith('<') && tok !== '<<') val = { str: (tok.slice(1, -1).replace(/\s/g, '').match(/.{1,2}/g) ?? []).map((x) => String.fromCharCode(parseInt(x.padEnd(2, '0'), 16))).join('') };
      else if (tok.startsWith('(')) val = { str: tok.slice(1, -1).replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, e) => ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' }[e] ?? String.fromCharCode(parseInt(e, 8)))) };
      else if (tok.startsWith('/')) val = { name: tok.slice(1) };
      else if (tok === '<<' || tok === '>>') continue;
      if (val !== undefined) { (arr ?? operands).push(val); continue; }
      if (arr) continue;
      const a = operands.splice(0);
      switch (tok) {
        case 'q': stack.push(ctm); break;
        case 'Q': ctm = stack.pop() ?? ctm; break;
        case 'cm': ctm = mul(a.slice(-6), ctm); break;
        case 'BT': tm = tlm = [1, 0, 0, 1, 0, 0]; line = null; break;
        case 'ET': line = null; break;
        case 'Tf': { const id = Number(fontRes.match(new RegExp(`/${a[0]?.name}\\s+(\\d+)\\s+0\\s+R`))?.[1] ?? NaN); f = Number.isNaN(id) ? null : fontOf(id); size = a[1] ?? 0; break; }
        case 'Tc': tc = a[0]; break;
        case 'Tw': tw = a[0]; break;
        case 'Tz': th = a[0] / 100; break;
        case 'TL': tl = a[0]; break;
        case 'Ts': rise = a[0]; break;
        case 'Tm': tm = tlm = a.slice(-6); break;
        case 'Td': tm = tlm = mul([1, 0, 0, 1, a[0], a[1]], tlm); break;
        case 'TD': tl = -a[1]; tm = tlm = mul([1, 0, 0, 1, a[0], a[1]], tlm); break;
        case 'T*': tm = tlm = mul([1, 0, 0, 1, 0, -tl], tlm); break;
        case 'Tj': show(a[0]?.str ?? ''); break;
        case "'": tm = tlm = mul([1, 0, 0, 1, 0, -tl], tlm); show(a[0]?.str ?? ''); break;
        case '"': tw = a[0]; tc = a[1]; tm = tlm = mul([1, 0, 0, 1, 0, -tl], tlm); show(a[2]?.str ?? ''); break;
        case 'TJ': for (const e of a[0] ?? []) { if (typeof e === 'number') tm = mul([1, 0, 0, 1, (-e / 1000) * size * th, 0], tm); else show(e.str ?? ''); } break;
        case 'Do': {
          const id = Number(xRes.match(new RegExp(`/${a[0]?.name}\\s+(\\d+)\\s+0\\s+R`))?.[1] ?? NaN);
          const x = objs.get(id);
          if (x && /\/Subtype\s*\/Form/.test(x.body) && depth < 8) {
            const mx = (x.body.match(/\/Matrix\s*\[([^\]]*)\]/)?.[1] ?? '1 0 0 1 0 0').trim().split(/\s+/).map(Number);
            run(data(id), dictIn(x.body, 'Resources') || resources, mul(mx, ctm), pageNo, depth + 1);
          }
          break;
        }
        default: break;
      }
    }
  };
  const pageIds = [...objs.entries()].filter(([, o]) => /\/Type\s*\/Page(?![a-zA-Z])/.test(o.body)).map(([id]) => id);
  const kids = [...objs.values()].map((o) => (/\/Type\s*\/Pages\b/.test(o.body) ? o.body.match(/\/Kids\s*\[([^\]]*)\]/)?.[1] : null)).find(Boolean);
  const order = kids ? [...kids.matchAll(/(\d+)\s+0\s+R/g)].map((x) => Number(x[1])).filter((id) => pageIds.includes(id)) : pageIds;
  order.forEach((id, i) => {
    const body = objs.get(id).body;
    const contents = body.match(/\/Contents\s*(\[[^\]]*\]|\d+\s+0\s+R)/)?.[1] ?? '';
    run([...contents.matchAll(/(\d+)\s+0\s+R/g)].map((x) => data(Number(x[1]))).join('\n'), dictIn(body, 'Resources'), [1, 0, 0, 1, 0, 0], i + 1, 0);
  });
  return lines.filter((l) => l.text.trim());
}

/**
 * Overprinted text in a PDF (pdfTextRuns): two lines on one page that share at least half an em of width and whose
 * baselines are closer than COLLIDE em of the smaller type. Set text never comes that close (the tightest leading on
 * the site, a 1.05 lead, is about 1.06 em), while a line printed into another one is at most about 0.85 em away.
 * Text drawn exactly over other text has a gap of 0.
 */
const COLLIDE = 0.95;
function pdfPairs(lines, fn) {
  const byPage = new Map();
  for (const l of lines) if (l.x1 > l.x0) (byPage.get(l.page) ?? byPage.set(l.page, []).get(l.page)).push(l);
  for (const list of byPage.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j], em = Math.min(a.size, b.size);
        if (em > 0 && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) >= em / 2) fn(a, b, Math.abs(a.base - b.base) / em);
      }
    }
  }
}
function pdfCollisions(lines) {
  const out = [];
  pdfPairs(lines, (a, b, gap) => {
    if (gap < COLLIDE) out.push({ page: a.page, a: a.text.trim().slice(0, 40), b: b.text.trim().slice(0, 40), gap: Math.abs(a.base - b.base).toFixed(1), size: Math.min(a.size, b.size).toFixed(1) });
  });
  return out;
}
/** The smallest baseline gap (in em) between horizontally overlapping lines: recorded in the report. */
function pdfMinGap(lines) {
  let min = Infinity;
  pdfPairs(lines, (_a, _b, gap) => { min = Math.min(min, gap); });
  return Number.isFinite(min) ? Math.round(min * 1000) / 1000 : null;
}

// =====================================================================================================
// Main
// =====================================================================================================
const browser = await chromium.launch({ executablePath, headless: true });
let exitCode = 0;
try {
  // Preflight: the server must answer.
  {
    const ctx = await browser.newContext();
    const ok = await ctx.request.get(BASE, { timeout: 15000, failOnStatusCode: false }).then((r) => r.status() === 200, () => false);
    await ctx.close();
    if (!ok) {
      console.error(`No site at ${BASE}. Build and start the preview first: npm run build && npx astro preview`);
      process.exitCode = 2;
      throw new Error('preflight');
    }
  }
  const pages = await discoverPages(browser);
  report.pages = pages;
  const site = await loadData();
  console.log(`QA ${BASE}  pages: ${pages.join(' ')}  groups: ${[...RUN].join(', ')}`);
  for (const group of GROUPS) {
    if (!RUN.has(group)) continue;
    current = group;
    const data = groupData();
    console.log(`\n== ${group}`);
    const t0 = Date.now();
    try {
      await CHECKS[group]({ browser, pages, data: site });
    } catch (e) {
      fail(`[${group}] check crashed: ${firstLine(e)}`);
    }
    data.ms = Date.now() - t0;
  }
} catch (e) {
  if (firstLine(e) !== 'preflight') { console.error(e); exitCode = 2; }
} finally {
  // Chrome can take minutes to shut down after hundreds of contexts; the results are in, so don't wait on it
  // (Playwright kills the browser process when this process exits).
  await Promise.race([browser.close().catch(() => {}), sleep(10_000)]);
}

if (process.exitCode === 2) process.exit(2);
report.finishedAt = new Date().toISOString();
report.summary = Object.fromEntries(Object.entries(report.groups).map(([g, d]) => [g, { failures: d.failures.length, advisories: d.advisories?.length ?? 0, ms: d.ms ?? 0 }]));
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log('\nSummary');
for (const [g, s] of Object.entries(report.summary)) console.log(`  ${s.failures ? 'FAIL' : 'ok  '} ${g.padEnd(10)} ${String(s.failures).padStart(3)} failure(s)  ${(s.ms / 1000).toFixed(1)} s${s.advisories ? `  (+${s.advisories} advisory, not failing)` : ''}`);
const repeated = Object.values(report.repeats).filter((r) => r.count > 1);
if (repeated.length) console.log(`  (${repeated.length} issue(s) repeated across runs; counts in qa/report.json "repeats")`);
if (report.advisories.length) console.log(`  (${report.advisories.length} advisory finding(s) outside the gate; qa/report.json "advisories")`);
console.log(`\n${report.failures.length ? 'FAIL' : 'PASS'} ${report.failures.length} failure(s). Report: qa/report.json, screenshots: qa/screenshots/`);
process.exit(exitCode || (report.failures.length ? 1 : 0));
