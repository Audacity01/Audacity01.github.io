#!/usr/bin/env node
/**
 * scripts/contrast-sample.mjs: pixel contrast sampling (docs/DESIGN_SPEC.md §3.1, §3.1.2a, §3.1.4, §9.1; docs/QA.md).
 *
 * Usage (against a running server):
 *   node scripts/contrast-sample.mjs [baseUrl] [--only=320,1280] [--editions=ink,paper]
 *                                    [--regions=header,hero,plates,demo,contact,figures] [--percentile=1] [--shots]
 *
 * For every visible text element in the header (at the top and scrolled over the masthead), the hero, the plates,
 * the demo figure and the contact panel, in both editions at 320, 375, 768, 1280 and 2560:
 *   0. the page is scrolled through once first, so every one-shot reveal (SplitText lines, lifts, develops) has run
 *      and restored its final DOM before any text is marked;
 *   1. the viewport is screenshotted with the text visible and again with it made `color: transparent`; the pixels
 *      that differ are the glyphs' ink, and the hidden screenshot under that ink (plus 1 px around it) is exactly
 *      the background the text is drawn on (grain, scan light, gradients, header glass), without the rest of the
 *      line box (a neighbouring hairline or shape inside a tall line box is not under the text). When no ink can
 *      be seen (text invisible against its background) the whole line box is sampled instead;
 *   2. the text's computed colour (alpha and ancestor opacity composited over each pixel) is compared with every
 *      sampled pixel by the WCAG 2.x formula;
 *   3. the element fails when its worst background (the --percentile lowest ratio, default the 1st percentile, so a
 *      stray anti-aliased pixel of a neighbouring edge can't fail it) is below 4.5:1, or 3:1 for large text
 *      (>= 24 px, or >= 18.66 px at weight >= 700).
 *   An element that moves or is replaced between the measurement and the screenshots is measured again.
 * The masthead scan light is frozen at its peak: the page is loaded with `?freeze=scan`, and the equivalent state
 * is injected before first paint, so the check holds whether or not the hero reads the flag: the spec's rule
 * (`animation-play-state: paused; animation-delay: -550ms`) on `.hero__scan`, and on the hero's actual scan
 * element `.mast-scan` (only animated until html.mast-done) the mid-pass frame itself (visible, translateX(0)).
 *
 * Figures (`figures`): the architecture figures of /work/platform/ (DESIGN_SPEC Appendix H rw-3), sampled the same way
 * on that page at 1024 and 1440 (the drawings show from 1024; with --only, the given widths from 1024 up) in both
 * editions: every SVG label (box labels, sub-labels, edge labels), the HTML labels on the plate (FIG. W-n, the stack
 * label), the legend and the caption. SVG text is judged by its fill and its CSS font size (user units), so every
 * label needs 4.5:1.
 *
 * Contact panel (.on-accent) matrix, §3.1.2a:
 *   - every text element at rest; buttons (CopyButton, Résumé) again under hover (fine-pointer widths, >= 1024);
 *   - the copy-failure message after forcing the failure path (clipboard write rejected as NotAllowedError),
 *     plus its text prefix and the selection of the e-mail;
 *   - non-text marks at >= 3:1 against the sampled panel colour: the Rule beam, ArrowLink underlines on hover,
 *     control borders (or fills) at rest and on hover. The static Rule line is reported for information only:
 *     §3.1.2a classes --line/--rule-lit as decorative;
 *   - computed-style assertions (no screenshot): --selection-bg/--selection-fg resolve to --on-accent/--signal,
 *     --text, --text-2, --text-3, --line-strong, --accent, --danger, --focus and --tint resolve to the §3.1.2a
 *     mapping, and --on-accent/--on-accent-2/--signal hold the §3.1.1/§3.1.2 values of the edition.
 *
 * Writes qa/contrast.json (every sample) and qa/contrast/*.png (the text-hidden screenshots of failing stops, or of
 * every stop with --shots). Exit code: 0 pass, 1 any failure, 2 setup error.
 */
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('node scripts/contrast-sample.mjs [baseUrl] [--only=320,1280] [--editions=ink,paper] [--regions=header,hero,plates,demo,contact,figures] [--percentile=1] [--shots]');
  process.exit(0);
}
const opt = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const list = (v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : null);
const BASE = (args.find((a) => /^https?:\/\//.test(a)) ?? 'http://localhost:4321/').replace(/\/?$/, '/');
const WIDTHS = [320, 375, 768, 1280, 2560];
const REGIONS = ['header', 'hero', 'plates', 'demo', 'contact', 'figures'];
const ONLY = list(opt('only'))?.map(Number).filter((n) => n > 0) ?? null;
const widths = ONLY ?? WIDTHS;
/** The figures region: /work/platform/, where the drawings show from 1024 px. */
const FIGURES_PAGE = '/work/platform/';
const figureWidths = ONLY ? ONLY.filter((w) => w >= 1024) : [1024, 1440];
const editions = list(opt('editions')) ?? ['ink', 'paper'];
const regions = list(opt('regions')) ?? REGIONS;
const PERCENTILE = Math.min(10, Math.max(0, Number(opt('percentile') ?? 1)));
const ALL_SHOTS = args.includes('--shots');
for (const r of regions) if (!REGIONS.includes(r)) { console.error(`Unknown region "${r}". Regions: ${REGIONS.join(', ')}`); process.exit(2); }
for (const e of editions) if (!['ink', 'paper'].includes(e)) { console.error(`Unknown edition "${e}"`); process.exit(2); }

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) { console.error('No Chrome/Edge found. Set CHROME_PATH.'); process.exit(2); }

/** §3.1.1 / §3.1.2 / §3.5 values the .on-accent scope must resolve to. */
const SPEC = {
  ink: { '--on-accent': '#0A0A0B', '--on-accent-2': '#2A1208', '--signal': '#FF5B22' },
  paper: { '--on-accent': '#FFFFFF', '--on-accent-2': '#FFE9DF', '--signal': '#B83C0C' },
};
/** §3.1.2a: token in the panel -> the token it must resolve to ('transparent' = fully transparent). */
const PANEL_MAP = {
  '--selection-bg': '--on-accent', '--selection-fg': '--signal',
  '--text': '--on-accent', '--text-2': '--on-accent-2', '--text-3': '--on-accent-2',
  '--line-strong': '--on-accent', '--accent': '--on-accent', '--danger': '--on-accent', '--focus': '--on-accent',
  '--tint': 'transparent',
};
const ROOTS = {
  header: 'body > header, header.hdr',
  hero: '#top',
  plates: '.plate',
  demo: 'figure.xing',
  contact: '#contact, .on-accent',
  figures: 'figure.arch',
};
/** Scan light at the middle of its one 1100 ms pass (§6.2.5), the `?freeze=scan` state. */
const FREEZE_CSS = `
.hero__scan, .hero__scan *, .hero__scan::before, .hero__scan::after, .hero__scan *::before, .hero__scan *::after {
  animation-play-state: paused !important; animation-delay: -550ms !important;
}
#top .mast-scan { visibility: visible !important; animation: none !important; transform: translateX(0) !important; }`;
const SCAN = '.hero__scan, #top .mast-scan';
const HIDE_CSS = `
[data-cs-now], [data-cs-now] *:not([data-cs]), [data-cs-now]::before, [data-cs-now]::after {
  color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important;
  text-decoration-color: transparent !important; caret-color: transparent !important; transition: none !important;
}
text[data-cs-now], tspan[data-cs-now] { fill: transparent !important; stroke: transparent !important; }`;

const OUT = 'qa';
const SHOT_DIR = join(OUT, 'contrast');
rmSync(SHOT_DIR, { recursive: true, force: true });
mkdirSync(SHOT_DIR, { recursive: true });
const heightFor = (w) => (w <= 360 ? 640 : w < 640 ? 812 : w < 1024 ? 1024 : w < 1440 ? 800 : w < 1920 ? 900 : w < 2560 ? 1080 : 1440);
const firstLine = (e) => String(e?.message ?? e).split('\n')[0];
const urlOf = (path, query = '') => new URL(path.replace(/^\//, '') + query, BASE).href;

const report = { base: BASE, percentile: PERCENTILE, startedAt: new Date().toISOString(), runs: [], failures: [] };
let run = null;
function fail(msg) { report.failures.push(msg); run?.failures.push(msg); console.log(`  FAIL ${msg}`); }
function note(msg) { run?.notes.push(msg); console.log(`  note ${msg}`); }

// ---------- Colour maths (WCAG 2.x) ----------
const parse = (s) => {
  const m = String(s).match(/[\d.]+/g);
  if (!m || m.length < 3) return null;
  return [Number(m[0]), Number(m[1]), Number(m[2]), m.length > 3 ? Number(m[3]) : 1];
};
const hexOf = (c) => `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
const lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const over = (fg, alpha, bg) => [0, 1, 2].map((i) => fg[i] * alpha + bg[i] * (1 - alpha));

/** Raw RGB(A) pixels of a PNG screenshot. */
async function decode(png) {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, ch: info.channels };
}
/** Pixels inside `rects` (viewport CSS px == device px at DPR 1), at most ~maxSamples, as [r,g,b]. */
function pixels(img, rects, maxSamples = 6000) {
  const area = rects.reduce((s, r) => s + Math.max(0, r.w) * Math.max(0, r.h), 0);
  const stride = Math.max(1, Math.ceil(Math.sqrt(area / maxSamples)));
  const out = [];
  for (const r of rects) {
    const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
    const x1 = Math.min(img.width, Math.ceil(r.x + r.w)), y1 = Math.min(img.height, Math.ceil(r.y + r.h));
    for (let y = y0; y < y1; y += stride) {
      for (let x = x0; x < x1; x += stride) {
        const o = (y * img.width + x) * img.ch;
        out.push([img.data[o], img.data[o + 1], img.data[o + 2]]);
      }
    }
  }
  return out;
}
/**
 * The background under a text's ink: pixels inside `rects` that differ between the text-visible (`vis`) and the
 * text-hidden (`hid`) screenshot are ink; the hidden screenshot's pixels there, dilated by 1 px, are returned
 * (at most ~maxSamples, evenly thinned). `ink` is the raw ink pixel count (0 = the text can't be seen at all).
 */
function inkPixels(vis, hid, rects, maxSamples = 6000) {
  const at = [];
  let ink = 0;
  for (const r of rects) {
    const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
    const x1 = Math.min(hid.width, Math.ceil(r.x + r.w)), y1 = Math.min(hid.height, Math.ceil(r.y + r.h));
    const w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) continue;
    const near = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const o = ((y0 + y) * hid.width + x0 + x) * hid.ch;
        const d = Math.abs(vis.data[o] - hid.data[o]) + Math.abs(vis.data[o + 1] - hid.data[o + 1]) + Math.abs(vis.data[o + 2] - hid.data[o + 2]);
        if (d <= 6) continue;
        ink++;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const yy = y + dy, xx = x + dx;
            if (yy >= 0 && yy < h && xx >= 0 && xx < w) near[yy * w + xx] = 1;
          }
        }
      }
    }
    for (let i = 0; i < near.length; i++) if (near[i]) at.push(((y0 + Math.floor(i / w)) * hid.width + x0 + (i % w)) * hid.ch);
  }
  const step = Math.max(1, Math.ceil(at.length / maxSamples));
  const out = [];
  for (let i = 0; i < at.length; i += step) out.push([hid.data[at[i]], hid.data[at[i] + 1], hid.data[at[i] + 2]]);
  return { px: out, ink };
}
/** Contrast of a text colour against sampled pixels: the percentile-worst ratio, the minimum and the background there. */
function judgeText(color, opacity, px) {
  const alpha = color[3] * opacity;
  const scored = px.map((p) => ({ p, r: ratio(over(color, alpha, p), p) })).sort((a, b) => a.r - b.r);
  const at = scored[Math.min(scored.length - 1, Math.floor((scored.length * PERCENTILE) / 100))];
  return { worst: at.r, min: scored[0].r, bg: hexOf(at.p), n: scored.length };
}
/** Median colour of pixels (per channel). */
function median(px) {
  const m = [0, 1, 2].map((i) => { const v = px.map((p) => p[i]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; });
  return m;
}

// ---------- In-page helpers ----------
/** Marks every visible text-bearing element under the roots with data-cs="<n>"; returns the new ids. */
function inPageMark({ selector, start }) {
  const roots = [...document.querySelectorAll(selector)].filter((r, i, all) => !all.some((o, j) => j !== i && o.contains(r)));
  const ids = [];
  let n = start;
  for (const root of roots) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (t) => (t.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const el = t.parentElement;
      if (!el || el.hasAttribute('data-cs')) continue;
      if (el.closest('script, style, noscript, template, .visually-hidden, [hidden], [data-print="only"]')) continue;
      el.setAttribute('data-cs', String(n));
      ids.push(String(n++));
    }
  }
  return { ids, next: n, roots: roots.length };
}

/** Document-space vertical extent of the roots. */
function inPageExtent(selector) {
  const roots = [...document.querySelectorAll(selector)];
  if (!roots.length) return null;
  const rs = roots.map((r) => r.getBoundingClientRect()).filter((r) => r.height > 0);
  if (!rs.length) return null;
  return { top: Math.min(...rs.map((r) => r.top)) + scrollY, bottom: Math.max(...rs.map((r) => r.bottom)) + scrollY };
}

/** Header geometry: the band below a visible fixed header is where content can be sampled unobstructed. */
function inPageBand() {
  const h = document.querySelector('body > header, header.hdr');
  if (!h) return { top: 0, header: 0 };
  const cs = getComputedStyle(h);
  const r = h.getBoundingClientRect();
  const fixed = /fixed|sticky/.test(cs.position) && cs.visibility !== 'hidden';
  return { top: fixed ? Math.max(0, r.bottom) : 0, header: r.height };
}

/**
 * Measures marked elements whose text centre lies in [bandTop, innerHeight): colour, opacity, size, and the
 * text's line boxes clipped to the band and inset by 1 px.
 */
function inPageMeasure({ ids, bandTop, within }) {
  const d = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`;
  const scope = within ? document.querySelector(within) : null;
  const out = [];
  for (const id of ids) {
    const el = document.querySelector(`[data-cs="${id}"]`);
    if (!el || (scope && !scope.contains(el))) continue;
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) { out.push({ id, skip: 'not visible' }); continue; }
    const rects = [];
    const range = document.createRange();
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width >= 2 && r.height >= 2) rects.push(r);
    }
    if (!rects.length && el instanceof SVGTextContentElement) rects.push(el.getBoundingClientRect());   // SVG labels
    if (!rects.length) { out.push({ id, skip: 'no text box' }); continue; }
    const top = Math.min(...rects.map((r) => r.top)), bottom = Math.max(...rects.map((r) => r.bottom));
    const centre = (top + bottom) / 2;
    if (centre < bandTop || centre >= innerHeight) continue;   // another stop will take it
    const cs = getComputedStyle(el);
    const svgText = el instanceof SVGElement;
    const color = svgText && cs.fill && cs.fill !== 'none' && !cs.fill.startsWith('url') ? cs.fill : cs.color;
    let opacity = 1;
    for (let a = el; a && a.nodeType === 1; a = a.parentElement) opacity *= parseFloat(getComputedStyle(a).opacity) || 0;
    const clipped = rects.map((r) => {
      const x = Math.max(0, r.left + 1), y = Math.max(bandTop, r.top + 1);
      return { x, y, w: Math.min(innerWidth, r.right - 1) - x, h: Math.min(innerHeight, r.bottom - 1) - y };
    }).filter((r) => r.w > 0 && r.h > 0);
    if (!clipped.length) continue;
    out.push({
      id, desc: d(el), text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 48), color, opacity,
      size: parseFloat(cs.fontSize), weight: parseFloat(cs.fontWeight) || 400,
      decorative: !!el.closest('[aria-hidden="true"]'), rects: clipped,
      key: rects.flatMap((r) => [r.left, r.top, r.width, r.height]),
    });
  }
  return out;
}

/** Ids whose text boxes are no longer where inPageMeasure saw them (moved, re-rendered, detached). */
function inPageMoved(items) {
  const moved = [];
  const range = document.createRange();
  for (const { id, key } of items) {
    const el = document.querySelector(`[data-cs="${id}"]`);
    if (!el || !el.isConnected) { moved.push(id); continue; }
    const rects = [];
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width >= 2 && r.height >= 2) rects.push(r);
    }
    if (!rects.length && el instanceof SVGTextContentElement) rects.push(el.getBoundingClientRect());
    const now = rects.flatMap((r) => [r.left, r.top, r.width, r.height]);
    if (now.length !== key.length || now.some((v, i) => Math.abs(v - key[i]) > 1)) moved.push(id);
  }
  return moved;
}

async function frames(page, n = 2) {
  await page.evaluate((n) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
}

/**
 * Screenshots the viewport with the measured texts visible and hidden, then scores each text against the
 * background under its ink. Texts that moved or were replaced meanwhile are measured and sampled once more
 * (`bandTop` is the measurement band); if they are still moving the second time, they are scored anyway and noted.
 * Returns the ids that moved out of the band (or out of the DOM) before they could be sampled.
 */
async function sampleStop(page, measured, ctxLabel, stopName, { bandTop = 0, attempt = 0 } = {}) {
  let live = measured.filter((m) => !m.skip);
  if (!live.length) return [];
  const shot = () => page.screenshot({ type: 'png', animations: 'allow', caret: 'hide' });
  // Only the texts measured at this stop go transparent: everything else (other texts included) is background.
  const ids = live.map((m) => m.id);
  const visible = await shot();
  await page.evaluate((ids) => { for (const id of ids) document.querySelector(`[data-cs="${id}"]`)?.setAttribute('data-cs-now', ''); }, ids);
  await frames(page, 2);
  const png = await shot();
  await page.evaluate(() => { for (const el of document.querySelectorAll('[data-cs-now]')) el.removeAttribute('data-cs-now'); });
  const moved = new Set(await page.evaluate(inPageMoved, live.map(({ id, key }) => ({ id, key }))));
  let failures = 0;
  const lost = [];
  if (moved.size) {
    if (attempt === 0) {
      live = live.filter((m) => !moved.has(m.id));
      await page.waitForTimeout(800);
      const again = await page.evaluate(inPageMeasure, { ids: [...moved], bandTop });
      lost.push(...[...moved].filter((id) => !again.some((m) => m.id === id)));
      lost.push(...await sampleStop(page, again, ctxLabel, `${stopName}-retry`, { bandTop, attempt: 1 }));
    } else {
      const what = live.filter((m) => moved.has(m.id)).map((m) => `"${m.text}"`);
      note(`${ctxLabel.region}${ctxLabel.state ? ` ${ctxLabel.state}` : ''}: still moving while sampled: ${what.join(', ')}`);
    }
  }
  const [vis, img] = await Promise.all([decode(visible), decode(png)]);
  for (const m of live) {
    const color = parse(m.color);
    if (!color || color[3] === 0) continue;
    const ink = inkPixels(vis, img, m.rects);
    // No visible ink at all: the text is invisible on its background, so the whole line box is its background.
    const px = ink.ink >= 4 ? ink.px : pixels(img, m.rects);
    if (!px.length) continue;
    const res = judgeText(color, m.opacity, px);
    const large = m.size >= 24 || (m.size >= 18.66 && m.weight >= 700);
    const need = large ? 3 : 4.5;
    const pass = res.worst >= need;
    const sample = { ...ctxLabel, stop: stopName, desc: m.desc, text: m.text, color: hexOf(color), alpha: +(color[3] * m.opacity).toFixed(3), size: m.size, weight: m.weight, large, decorative: m.decorative, need, ratio: +res.worst.toFixed(2), min: +res.min.toFixed(2), bg: res.bg, pixels: res.n, method: ink.ink >= 4 ? 'ink' : 'box', pass };
    run.samples.push(sample);
    if (m.opacity < 0.999 && m.opacity > 0) note(`${ctxLabel.region}: "${m.text}" (${m.desc}) is dimmed with opacity ${m.opacity.toFixed(2)} (§3.1.3 rule 6: swap tokens instead)`);
    if (!pass) {
      failures++;
      fail(`[${run.edition} ${run.width} ${ctxLabel.region}${ctxLabel.state ? ` ${ctxLabel.state}` : ''}] "${m.text}" ${m.desc}: ${res.worst.toFixed(2)}:1 < ${need}:1 (text ${hexOf(color)}${color[3] * m.opacity < 1 ? ` @${(color[3] * m.opacity).toFixed(2)}` : ''} on ${res.bg}, min ${res.min.toFixed(2)}${sample.method === 'box' ? ', no visible ink' : ''})`);
    }
  }
  if (failures || ALL_SHOTS) writeFileSync(join(SHOT_DIR, `${run.edition}-${run.width}-${ctxLabel.region}${ctxLabel.state ? `-${ctxLabel.state}` : ''}-${stopName}.png`), png);
  return lost;
}

/** Scrolls through a region in band-sized steps and samples every marked text in it. */
async function sampleRegion(page, region, ids, { state, firstWait = 1500 } = {}) {
  const extent = await page.evaluate(inPageExtent, ROOTS[region]);
  if (!extent) { note(`${region}: no element matches ${ROOTS[region]}`); return; }
  const pending = new Set(ids);
  const vh = page.viewportSize().height;
  const maxScroll = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const { header } = await page.evaluate(inPageBand);
  const step = Math.max(120, vh - header - 24);
  const stops = [];
  for (let y = extent.top - header - 8; ; y += step) {
    stops.push(Math.round(Math.min(Math.max(0, y), maxScroll)));
    if (y + vh >= extent.bottom || stops.length > 60) break;
  }
  let i = 0;
  for (const y of [...new Set(stops)]) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
    await page.waitForTimeout(i === 0 ? firstWait : 700);
    const band = await page.evaluate(inPageBand);
    const measured = await page.evaluate(inPageMeasure, { ids: [...pending], bandTop: region === 'header' ? 0 : band.top });
    for (const m of measured) pending.delete(m.id);
    for (const id of await sampleStop(page, measured, { region, state }, `y${y}`, { bandTop: region === 'header' ? 0 : band.top })) pending.add(id);
    i++;
    if (!pending.size) break;
  }
  const unreached = [...pending];
  if (unreached.length) {
    const what = await page.evaluate((ids) => ids.slice(0, 5).map((id) => document.querySelector(`[data-cs="${id}"]`)?.textContent.trim().slice(0, 30) ?? '(no longer in the page)'), unreached);
    note(`${region}${state ? ` ${state}` : ''}: ${unreached.length} text element(s) never sampled (off-screen or hidden): ${what.join(' | ')}`);
  }
}

/** Panel colour around an element: the median of a ring 3-8 px outside its border box. */
async function ringColour(page, selectorOrHandle) {
  const box = await selectorOrHandle.boundingBox();
  if (!box) return null;
  const png = await page.screenshot({ type: 'png', animations: 'allow' });
  const img = await decode(png);
  const g = 3, w = 5;
  const rects = [
    { x: box.x - g - w, y: box.y - g - w, w: box.width + 2 * (g + w), h: w },
    { x: box.x - g - w, y: box.y + box.height + g, w: box.width + 2 * (g + w), h: w },
    { x: box.x - g - w, y: box.y - g, w, h: box.height + 2 * g },
    { x: box.x + box.width + g, y: box.y - g, w, h: box.height + 2 * g },
  ];
  const px = pixels(img, rects, 4000);
  return px.length ? median(px) : null;
}

/** The .on-accent matrix: computed tokens, non-text marks, hover states, the copy-failure path. */
async function panelChecks(page, fine) {
  const root = page.locator('#contact, .on-accent').first();
  if (!(await root.count())) { note('contact: no .on-accent panel on the page'); return; }
  const label = `[${run.edition} ${run.width} contact]`;

  // 1. Computed-style assertions.
  const resolved = await root.evaluate((el, names) => {
    const probe = document.createElement('span');
    el.append(probe);
    const out = {};
    for (const v of names) { probe.style.color = ''; probe.style.color = `var(${v})`; out[v] = getComputedStyle(probe).color; }
    probe.remove();
    return out;
  }, [...new Set([...Object.keys(PANEL_MAP), ...Object.values(PANEL_MAP).filter((v) => v.startsWith('--')), ...Object.keys(SPEC.ink)])]);
  run.computed = resolved;
  const same = (a, b) => { const x = parse(a), y = parse(b); return !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) < 0.6); };
  for (const [token, target] of Object.entries(PANEL_MAP)) {
    const want = target === 'transparent' ? 'rgba(0, 0, 0, 0)' : resolved[target];
    if (!same(resolved[token], want)) fail(`${label} computed ${token} = ${resolved[token]}, expected ${target} (${want})`);
  }
  for (const [token, hex] of Object.entries(SPEC[run.edition])) {
    const c = parse(resolved[token]);
    if (!c || hexOf(c) !== hex) fail(`${label} computed ${token} = ${resolved[token]}, expected ${hex} (§3.1.${run.edition === 'ink' ? '1' : '2'})`);
  }
  const sel = [parse(resolved['--selection-bg']), parse(resolved['--selection-fg'])];
  if (sel[0] && sel[1]) {
    const r = ratio(sel[0], sel[1]);
    run.marks.push({ what: '::selection pair', ratio: +r.toFixed(2), need: 4.5 });
    if (r < 4.5) fail(`${label} ::selection pair ${hexOf(sel[0])}/${hexOf(sel[1])} is ${r.toFixed(2)}:1 (< 4.5:1)`);
  }

  // 2. Non-text marks at rest: the Rule beam (and the decorative line, for information), control boundaries.
  const rule = root.locator('.rule').first();
  if (await rule.count()) {
    await rule.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForTimeout(500);
    const panel = await ringColour(page, rule);
    const colours = await rule.evaluate((el) => {
      const beam = el.querySelector('.rule__beam');
      const bi = beam ? getComputedStyle(beam).backgroundImage : '';
      return { line: getComputedStyle(el).backgroundColor, beam: bi.match(/rgba?\([^)]*\)/g) ?? [] };
    });
    if (panel) {
      const line = parse(colours.line);
      if (line) {
        const r = ratio(over(line, line[3], panel), panel);
        run.marks.push({ what: 'Rule line (decorative, §3.1.2a)', ratio: +r.toFixed(2), need: null, panel: hexOf(panel) });
      }
      const beams = colours.beam.map(parse).filter((c) => c && c[3] > 0.5);
      if (beams.length) {
        const best = Math.max(...beams.map((c) => ratio(over(c, c[3], panel), panel)));
        run.marks.push({ what: 'Rule beam peak', ratio: +best.toFixed(2), need: 3, panel: hexOf(panel) });
        if (best < 3) fail(`${label} Rule beam peak ${best.toFixed(2)}:1 against the panel ${hexOf(panel)} (< 3:1)`);
      } else note(`${label} Rule beam has no opaque colour stop to check`);
    }
  }
  const controls = root.locator('button, a.btn, [role="button"], input, select, textarea');
  const count = await controls.count();
  for (let i = 0; i < count; i++) {
    const c = controls.nth(i);
    if (!(await c.isVisible())) continue;
    await c.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await page.waitForTimeout(300);
    await markCheck(page, c, label, 'rest');
    if (fine) {
      const box = await c.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForTimeout(400);
        await markCheck(page, c, label, 'hover');
        // The control's text under hover (CopyButton, Résumé).
        const inner = await c.evaluate((el) => [...el.querySelectorAll('[data-cs]'), ...(el.hasAttribute('data-cs') ? [el] : [])].map((e) => e.getAttribute('data-cs')));
        const band = await page.evaluate(inPageBand);
        const measured = await page.evaluate(inPageMeasure, { ids: inner, bandTop: band.top });
        await sampleStop(page, measured, { region: 'contact', state: `hover-${i}` }, 'hover', { bandTop: band.top });
        await page.mouse.move(1, Math.max(1, page.viewportSize().height - 2));
        await page.waitForTimeout(300);
      }
    }
  }
  if (!fine) note(`${label} hover states are sampled at fine-pointer widths (>= 1024) only`);

  // 3. ArrowLink underline on hover.
  if (fine) {
    const links = root.locator('a.arrow-link');
    const n = await links.count();
    for (let i = 0; i < n; i++) {
      const a = links.nth(i);
      if (!(await a.isVisible())) continue;
      await a.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.waitForTimeout(300);
      const panel = await ringColour(page, a);
      const box = await a.boundingBox();
      if (!panel || !box) continue;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(400);
      const deco = await a.evaluate((el) => {
        const els = [el, ...el.querySelectorAll('*')].filter((e) => getComputedStyle(e).textDecorationLine.includes('underline'));
        return els.map((e) => getComputedStyle(e).textDecorationColor);
      });
      for (const col of deco) {
        const c = parse(col);
        if (!c || c[3] === 0) continue;
        const r = ratio(over(c, c[3], panel), panel);
        run.marks.push({ what: `ArrowLink underline (hover) #${i}`, ratio: +r.toFixed(2), need: 3, panel: hexOf(panel) });
        if (r < 3) fail(`${label} ArrowLink underline on hover ${hexOf(c)} is ${r.toFixed(2)}:1 against ${hexOf(panel)} (< 3:1)`);
      }
      if (!deco.length) note(`${label} ArrowLink #${i} shows no underline on hover`);
      await page.mouse.move(1, Math.max(1, page.viewportSize().height - 2));
    }
  }

  // 4. Copy failure: clipboard write rejected (permission denied).
  const copyBtn = root.locator('[data-copy]').filter({ visible: true }).first();
  if (await copyBtn.count()) {
    await page.evaluate(() => {
      const deny = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: deny, write: deny } });
    });
    await copyBtn.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await copyBtn.focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(700);
    const status = await copyBtn.evaluate((el) => {
      let s = el.nextElementSibling;
      while (s && !s.matches('.copy__status')) s = s.nextElementSibling;
      if (!s) return null;
      if (!s.hasAttribute('data-cs')) s.setAttribute('data-cs', `fail-${Date.now()}`);
      return { id: s.getAttribute('data-cs'), text: s.textContent.trim(), prefix: el.getAttribute('data-copy-fail-prefix') ?? '', target: el.getAttribute('data-copy-target'), selection: String(getSelection() ?? '') };
    });
    if (!status) fail(`${label} the CopyButton has no .copy__status sibling`);
    else if (!status.text) fail(`${label} no failure message after a denied clipboard write`);
    else {
      if (status.prefix && !status.text.startsWith(status.prefix)) fail(`${label} the failure message "${status.text}" lacks its prefix "${status.prefix}" (failure must not be colour-only)`);
      if (status.target && !status.selection.trim()) fail(`${label} the failure path did not select #${status.target}`);
      const band = await page.evaluate(inPageBand);
      const measured = await page.evaluate(inPageMeasure, { ids: [status.id], bandTop: band.top });
      if (!measured.some((m) => !m.skip)) note(`${label} the failure message could not be measured`);
      await sampleStop(page, measured, { region: 'contact', state: 'copy-failed' }, 'failure', { bandTop: band.top });
    }
  } else note(`${label} no visible CopyButton in the panel`);
}

/** A control's boundary (border, or fill when borderless) against the ring colour around it, >= 3:1. */
async function markCheck(page, control, label, state) {
  const panel = await ringColour(page, control);
  if (!panel) return;
  const s = await control.evaluate((el) => { const cs = getComputedStyle(el); return { bw: parseFloat(cs.borderTopWidth), bc: cs.borderTopColor, bg: cs.backgroundColor, desc: `${el.tagName.toLowerCase()}${typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}` }; });
  const border = parse(s.bc), fill = parse(s.bg);
  const mark = s.bw > 0 && border && border[3] > 0.05 ? { what: 'border', c: border } : fill && fill[3] > 0.5 ? { what: 'fill', c: fill } : null;
  if (!mark) { note(`${label} ${s.desc} (${state}) has neither a border nor a fill to check`); return; }
  const r = ratio(over(mark.c, mark.c[3], panel), panel);
  run.marks.push({ what: `${s.desc} ${mark.what} (${state})`, ratio: +r.toFixed(2), need: 3, panel: hexOf(panel) });
  if (r < 3) fail(`${label} ${s.desc} ${mark.what} (${state}) ${hexOf(mark.c)} is ${r.toFixed(2)}:1 against ${hexOf(panel)} (< 3:1)`);
}

// ---------- Main ----------
const browser = await chromium.launch({ executablePath, headless: true });
let setupError = false;
try {
  {
    const ctx = await browser.newContext();
    const ok = await ctx.request.get(BASE, { timeout: 15000, failOnStatusCode: false }).then((r) => r.status() === 200, () => false);
    await ctx.close();
    if (!ok) { console.error(`No site at ${BASE}. Build and start the preview first: npm run build && npx astro preview`); setupError = true; }
  }
  const homeRegions = regions.filter((r) => r !== 'figures');
  for (const edition of setupError || !homeRegions.length ? [] : editions) {
    for (const width of widths) {
      run = { edition, width, page: '/', samples: [], marks: [], notes: [], failures: [] };
      report.runs.push(run);
      const fine = width >= 1024;
      const ctx = await browser.newContext({
        viewport: { width, height: heightFor(width) }, deviceScaleFactor: 1, isMobile: !fine, hasTouch: !fine, reducedMotion: 'no-preference',
      });
      await ctx.addInitScript(({ edition, css }) => {
        try {
          if (edition === 'paper') localStorage.setItem('edition', 'paper'); else localStorage.removeItem('edition');
          localStorage.removeItem('motion');
        } catch { /* storage blocked */ }
        const add = () => { const s = document.createElement('style'); s.setAttribute('data-qa-freeze', ''); s.textContent = css; (document.head ?? document.documentElement).append(s); };
        if (document.documentElement) add(); else document.addEventListener('readystatechange', add, { once: true });
      }, { edition, css: FREEZE_CSS });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(firstLine(e)));
      console.log(`\n== ${edition} ${width}`);
      try {
        await page.goto(urlOf('/', '?freeze=scan'), { waitUntil: 'networkidle' });
        await page.waitForFunction(() => document.documentElement.classList.contains('fonts-ready'), null, { timeout: 5000 }).catch(() => note('fonts-ready not set within 5 s'));
        await page.waitForFunction(() => document.documentElement.classList.contains('mast-done'), null, { timeout: 3500 }).catch(() => {});
        // Let the motion runtime start, then fire every one-shot reveal: SplitText line wrappers, from-states and
        // develop clips are gone (or final) before any text is marked, so the marked DOM stays put.
        await page.waitForFunction(() => { const h = document.documentElement; return h.classList.contains('motion-ready') || h.classList.contains('motion-failed') || h.dataset.motion !== 'full'; }, null, { timeout: 10000, polling: 100 })
          .catch(() => note('motion-ready not reached within 10 s'));
        await page.evaluate(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const step = Math.max(160, Math.round(innerHeight * 0.7));
          for (let y = 0, i = 0; y < document.documentElement.scrollHeight - innerHeight && i < 250; y += step, i++) {
            window.scrollTo({ top: y, behavior: 'instant' });
            await wait(150);
          }
          window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
          await wait(1800);
          window.scrollTo({ top: 0, behavior: 'instant' });
          await wait(900);
        });
        const html = await page.evaluate((sel) => ({ edition: document.documentElement.dataset.edition, scan: document.querySelector(sel)?.classList[0] ?? null }), SCAN);
        if (html.edition !== edition) fail(`[${edition} ${width}] html[data-edition] is "${html.edition}"`);
        run.scan = html.scan === null ? 'no scan element (.hero__scan, .mast-scan)' : `.${html.scan} held at mid-pass`;
        await page.addStyleTag({ content: HIDE_CSS });
        let next = 1;
        const marked = {};
        for (const region of homeRegions) {
          const m = await page.evaluate(inPageMark, { selector: ROOTS[region], start: next });
          next = m.next;
          marked[region] = m.ids;
        }
        if (regions.includes('header')) {
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
          await page.waitForTimeout(400);
          const measured = await page.evaluate(inPageMeasure, { ids: marked.header, bandTop: 0 });
          await sampleStop(page, measured, { region: 'header', state: 'top' }, 'y0');
        }
        if (regions.includes('hero')) await sampleRegion(page, 'hero', marked.hero, { firstWait: 300 });
        if (regions.includes('header')) {
          // Scroll so the header glass sits over the first masthead line's glyphs (past the 24 px at-top threshold).
          const y = await page.evaluate(() => {
            const line = document.querySelector('#top .mast-line, #top .fitted, #top [aria-hidden="true"]');
            const h = document.querySelector('body > header, header.hdr');
            if (!line || !h) return null;
            const r = line.getBoundingClientRect();
            return Math.max(32, Math.round(r.top + scrollY + r.height * 0.35 - h.getBoundingClientRect().height / 2));
          });
          if (y === null) note('header: no masthead line found to scroll under the header');
          else {
            // Arrive scrolling up, so an auto-hiding header is showing (a downward jump past its threshold hides it).
            await page.evaluate((top) => window.scrollTo({ top: top + 120, behavior: 'instant' }), y);
            await page.waitForTimeout(150);
            await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
            await page.waitForTimeout(700);
            const shown = await page.evaluate(() => { const h = document.querySelector('body > header, header.hdr'); return !!h && h.getBoundingClientRect().bottom > 1; });
            if (!shown) note(`header: hidden at y${y}, so the glass over the masthead could not be sampled`);
            const measured = await page.evaluate(inPageMeasure, { ids: marked.header, bandTop: 0 });
            await sampleStop(page, measured, { region: 'header', state: 'over-masthead' }, `y${y}`);
          }
        }
        for (const region of ['plates', 'demo', 'contact']) {
          if (regions.includes(region)) await sampleRegion(page, region, marked[region]);
        }
        if (regions.includes('contact')) await panelChecks(page, fine);
        for (const e of errors) fail(`[${edition} ${width}] page error: ${e}`);
      } catch (e) {
        fail(`[${edition} ${width}] run failed: ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
      const worst = [...run.samples].sort((a, b) => a.ratio / a.need - b.ratio / b.need)[0];
      console.log(`  ${run.samples.length} text samples, ${run.marks.length} marks, scan: ${run.scan ?? 'n/a'}${worst ? `; tightest "${worst.text}" ${worst.ratio}:1 (needs ${worst.need}) on ${worst.bg}` : ''}`);
    }
  }
  // The architecture figures of /work/platform/ (from 1024 px).
  for (const edition of setupError || !regions.includes('figures') ? [] : editions) {
    for (const width of figureWidths) {
      run = { edition, width, page: FIGURES_PAGE, samples: [], marks: [], notes: [], failures: [] };
      report.runs.push(run);
      const ctx = await browser.newContext({ viewport: { width, height: heightFor(width) }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
      await ctx.addInitScript((edition) => {
        try {
          if (edition === 'paper') localStorage.setItem('edition', 'paper'); else localStorage.removeItem('edition');
          localStorage.removeItem('motion');
        } catch { /* storage blocked */ }
      }, edition);
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(firstLine(e)));
      console.log(`\n== ${edition} ${width} ${FIGURES_PAGE}`);
      try {
        await page.goto(urlOf(FIGURES_PAGE), { waitUntil: 'networkidle' });
        await page.waitForFunction(() => document.documentElement.classList.contains('fonts-ready'), null, { timeout: 5000 }).catch(() => note('fonts-ready not set within 5 s'));
        await page.waitForFunction(() => { const h = document.documentElement; return h.classList.contains('motion-ready') || h.classList.contains('motion-failed') || h.dataset.motion !== 'full'; }, null, { timeout: 10000, polling: 100 })
          .catch(() => note('motion-ready not reached within 10 s'));
        // Scroll through once, so every figure's develop reveal has run before any label is marked.
        await page.evaluate(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const step = Math.max(160, Math.round(innerHeight * 0.7));
          for (let y = 0, i = 0; y < document.documentElement.scrollHeight - innerHeight && i < 250; y += step, i++) {
            window.scrollTo({ top: y, behavior: 'instant' });
            await wait(150);
          }
          await wait(1800);
          window.scrollTo({ top: 0, behavior: 'instant' });
          await wait(600);
        });
        const html = await page.evaluate(() => document.documentElement.dataset.edition);
        if (html !== edition) fail(`[${edition} ${width} figures] html[data-edition] is "${html}"`);
        await page.addStyleTag({ content: HIDE_CSS });
        const m = await page.evaluate(inPageMark, { selector: ROOTS.figures, start: 1 });
        if (!m.roots) fail(`[${edition} ${width} figures] no ${ROOTS.figures} on ${FIGURES_PAGE}`);
        else await sampleRegion(page, 'figures', m.ids);
        for (const e of errors) fail(`[${edition} ${width} figures] page error: ${e}`);
      } catch (e) {
        fail(`[${edition} ${width} figures] run failed: ${firstLine(e)}`);
      } finally {
        await ctx.close();
      }
      const worst = [...run.samples].sort((a, b) => a.ratio / a.need - b.ratio / b.need)[0];
      console.log(`  ${run.samples.length} text samples${worst ? `; tightest "${worst.text}" ${worst.ratio}:1 (needs ${worst.need}) on ${worst.bg}` : ''}`);
    }
  }
} finally {
  await Promise.race([browser.close().catch(() => {}), new Promise((r) => setTimeout(r, 10_000))]);   // don't hang on shutdown
}
if (setupError) process.exit(2);
report.finishedAt = new Date().toISOString();
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'contrast.json'), JSON.stringify(report, null, 2));
const total = report.runs.reduce((s, r) => s + r.samples.length, 0);
console.log(`\n${report.failures.length ? 'FAIL' : 'PASS'} ${report.failures.length} failure(s) in ${total} text samples. Report: qa/contrast.json, screenshots: qa/contrast/`);
process.exit(report.failures.length ? 1 : 0);
