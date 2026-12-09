#!/usr/bin/env node
/**
 * scripts/build-fonts.mjs: font subsets, build-time type metrics and metric-matched fallback faces
 * (docs/DESIGN_SPEC.md §3.2, §4.6). Runs on `predev` and `prebuild`; every output is committed.
 *
 * Outputs (byte-identical for identical input, so `git status` stays clean on re-runs):
 *   src/assets/fonts/mona-sans-vf.subset.woff2       Mona Sans, wdth 75–125 × wght 200–800
 *   src/assets/fonts/jetbrains-mono-vf.subset.woff2  JetBrains Mono, wght 400–700
 *   src/data/generated/type-metrics.json             advances for every src/data/fitted-lines.ts entry, the ink
 *                                                    edges of chars lines, the decompiled metrics of static lines
 *   src/styles/generated/fallback-faces.css          "Mona Display Fallback" + "Mona Text Fallback"
 *
 * Fails (exit 1) when an arrow character appears in data strings or source text (use Icon.astro),
 * when a subset exceeds its budget, or when a fitted string can't be measured.
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as fontkit from 'fontkit';
import subsetFont from 'subset-font';
import { ARIAL, arialBold, arialRegular, TEXT_WEIGHTS } from './lib/arial-metrics.mjs';

const started = performance.now();
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'src');
const DATA = join(SRC, 'data');
const GENERATED_DIRS = [join(DATA, 'generated'), join(SRC, 'styles', 'generated')];

const MONA = {
  name: 'Mona Sans',
  source: fileURLToPath(import.meta.resolve('@fontsource-variable/mona-sans/files/mona-sans-latin-wdth-normal.woff2')),
  out: join(SRC, 'assets', 'fonts', 'mona-sans-vf.subset.woff2'),
  axes: { wght: { min: 200, max: 800 } },
  budget: 64_000,
};
const MONO = {
  name: 'JetBrains Mono',
  source: fileURLToPath(import.meta.resolve('@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2')),
  out: join(SRC, 'assets', 'fonts', 'jetbrains-mono-vf.subset.woff2'),
  axes: { wght: { min: 400, max: 700 } },
  budget: 16_000,
};
const METRICS_OUT = join(DATA, 'generated', 'type-metrics.json');
const FALLBACK_OUT = join(SRC, 'styles', 'generated', 'fallback-faces.css');

/** Always in the subset, whatever the content: printable ASCII plus the typographic marks the design uses. */
const BASE_GLYPHS = `${String.fromCharCode(...range(0x20, 0x7e))}©·×–—‘’“”…•é`;
/** Inch mark: JetBrains Mono only (§3.2.1). Mona Sans lacks it by design, so it is never reported missing there. */
const MONO_ONLY = '″';
/** Unicode arrow blocks. Mona Sans and JetBrains Mono have no arrows: arrows are inline SVG (Icon.astro). */
const ARROWS = /[\u2190-\u21FF\u2794-\u27BF\u27F0-\u27FF\u2900-\u297F\u2B00-\u2B11]/u;

const LOCAL_REGULAR = ['Arial', 'ArialMT', 'Liberation Sans', 'Helvetica Neue', 'Helvetica'];
const LOCAL_BOLD = ['Arial Bold', 'Arial-BoldMT', 'Liberation Sans Bold', 'Helvetica Neue Bold', 'Helvetica Bold'];

const errors = [];
const warnings = [];

// ---------------------------------------------------------------------------------------------
// 1. Glyph set: base set ∪ every data string ∪ non-ASCII characters in component sources.
// ---------------------------------------------------------------------------------------------

/** char to files it was found in (for missing-glyph reports). */
const glyphSources = new Map();
const addGlyphs = (text, file) => {
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f)) continue;   // control characters are never drawn
    // Default-ignorable format characters (the word joiner U+2060 that glues '16-character' together, ZWSP, ZWJ)
    // render invisibly with no glyph and no font fallback, so they are neither subset nor reported missing.
    // The soft hyphen stays: a hyphen is drawn where it breaks.
    if (cp !== 0xad && /\p{Default_Ignorable_Code_Point}/u.test(ch)) continue;
    if (!glyphSources.has(ch)) glyphSources.set(ch, new Set());
    if (file) glyphSources.get(ch).add(file);
  }
};
addGlyphs(BASE_GLYPHS);

const dataFiles = (await walk(DATA)).filter((f) => f.endsWith('.ts'));
const sourceFiles = (await walk(SRC)).filter((f) => ['.astro', '.ts', '.css'].includes(extname(f)) && !f.startsWith(DATA + sep));
let arrowFoundInDataText = false;

for (const file of [...dataFiles, ...sourceFiles]) {
  const isData = file.startsWith(DATA + sep);
  const ext = extname(file);
  const text = stripComments(await readFile(file, 'utf8'), { html: ext === '.astro', line: ext !== '.css' });
  text.split('\n').forEach((line, i) => {
    const arrow = line.match(ARROWS);
    if (!arrow) return;
    if (isData) arrowFoundInDataText = true;
    errors.push(`${rel(file)}:${i + 1}: arrow "${arrow[0]}" (U+${hex(arrow[0])}) in ${isData ? 'a data string' : 'source text'}. Use <Icon name="arrow-…"/> instead.`);
  });
  if (!isData) addGlyphs(text.replace(/[\x00-\x7f]/g, ''), file);
}

const data = {};
for (const file of dataFiles) {
  const mod = await import(pathToFileURL(file).href);
  data[rel(file)] = mod;
  walkStrings(mod, (value, path) => {
    addGlyphs(value, file);
    // The text scan above reports file:line; this also catches arrows written as \u escapes, which it cannot see.
    if (!arrowFoundInDataText && ARROWS.test(value)) errors.push(`${rel(file)}: arrow in data string ${path}. Use <Icon name="arrow-…"/> instead.`);
  });
}

// Case variants: CSS text-transform can set any string in either case (mono labels, the masthead, kickers), so every
// scanned letter ships with its other case too ('Résumé' in an uppercased label needs 'É'). Multi-character
// mappings ('ß' to 'SS') add each character. Variants inherit their source files for missing-glyph reports.
for (const [ch, files] of [...glyphSources]) {
  for (const variant of new Set([...ch.toUpperCase(), ...ch.toLowerCase()])) {
    if (variant === ch) continue;
    addGlyphs(variant);
    for (const file of files) glyphSources.get(variant)?.add(file);
  }
}

const fitted = data['src/data/fitted-lines.ts']?.fittedLines;
const profile = data['src/data/profile.ts']?.profile;
if (!fitted || !profile) fail('src/data/fitted-lines.ts and src/data/profile.ts must export fittedLines and profile.');

// The masthead lines are the owner's name, uppercased (§4.4.8).
const fullName = profile.name.toUpperCase();
if (`${fitted['mast-1'].text} ${fitted['mast-2'].text}` !== fullName || fitted.logo.text !== fullName) {
  errors.push(`fitted-lines.ts: mast-1/mast-2/logo must spell profile.name uppercased ("${fullName}").`);
}

const monaText = [...glyphSources.keys()].sort(byCodePoint).join('');
const monoText = [...new Set([...monaText, ...MONO_ONLY])].sort(byCodePoint).join('');

if (errors.length) fail();

// ---------------------------------------------------------------------------------------------
// 2. Subsets.
// ---------------------------------------------------------------------------------------------

const [monaSource, monoSource] = await Promise.all([readFile(MONA.source), readFile(MONO.source)]);
const subsetOptions = (axes, targetFormat) => ({ targetFormat, noLayoutClosure: true, variationAxes: axes });
const [monaWoff2, monaTtf, monoWoff2] = await Promise.all([
  subsetFont(monaSource, monaText, subsetOptions(MONA.axes, 'woff2')),
  subsetFont(monaSource, monaText, subsetOptions(MONA.axes, 'truetype')),
  subsetFont(monoSource, monoText, subsetOptions(MONO.axes, 'woff2')),
]);
for (const [font, bytes] of [[MONA, monaWoff2], [MONO, monoWoff2]]) {
  if (bytes.length > font.budget) errors.push(`${font.name} subset is ${bytes.length} B, over its ${font.budget} B budget (§8).`);
}

const missing = [];
for (const [font, text, allowed] of [[MONA, monaText, MONO_ONLY], [MONO, monoText, '']]) {
  const cmap = fontkit.create(font === MONA ? monaSource : monoSource);
  for (const ch of text) {
    if (allowed.includes(ch) || cmap.hasGlyphForCodePoint(ch.codePointAt(0))) continue;
    const files = [...(glyphSources.get(ch) ?? [])].map(rel).join(', ') || 'base set';
    missing.push(`U+${hex(ch)} "${ch}" missing from ${font.name} (${files})`);
  }
}
warnings.push(...missing);

// ---------------------------------------------------------------------------------------------
// 3. Metrics, measured on an in-memory TrueType instance (fontkit can't vary WOFF2 outlines).
// ---------------------------------------------------------------------------------------------

const mona = fontkit.create(monaTtf);
const upm = mona.unitsPerEm;
const instances = new Map();
const instance = (wdth, wght) => {
  const key = `${wdth}/${wght}`;
  if (!instances.has(key)) instances.set(key, mona.getVariation({ wdth, wght }));
  return instances.get(key);
};

const round = (n, places = 4) => {
  const f = 10 ** places;
  const r = Math.round(n * f) / f;
  return Object.is(r, -0) ? 0 : r;
};

const font = {
  unitsPerEm: upm,
  ascent: round(mona.ascent / upm),
  descent: round(mona.descent / upm),
  lineGap: round(mona.lineGap / upm),
  capHeight: round(mona.capHeight / upm),
  xHeight: round(mona.xHeight / upm),
  axes: Object.fromEntries(Object.entries(mona.variationAxes).map(([tag, a]) => [tag, { min: a.min, max: a.max, default: a.default }])),
};

/** Size-adjust of the display fallback: Mona's cap height over Arial's, to 0.1 % as emitted in CSS. */
const displaySizeAdjust = round(font.capHeight / (ARIAL.capHeight / ARIAL.unitsPerEm), 3);

/** Advance of `text` in Arial (AFM, unkerned) in em; Bold unless `widths` says otherwise. Flags a missing character. */
const arialEm = (text, key, widths = arialBold) => [...text].reduce((sum, ch) => {
  if (!(ch in widths)) errors.push(`fitted-lines.ts "${key}": no Arial ${widths === arialBold ? 'Bold ' : ''}width for "${ch}" (scripts/lib/arial-metrics.mjs).`);
  return sum + (widths[ch] ?? 0) / 1000;
}, 0);

/** fbx = min(1, Mona advance / rendered fallback advance). The fallback face is drawn at displaySizeAdjust. */
const squeeze = (monaEm, fallbackEm) => round(Math.min(1, monaEm / (fallbackEm * displaySizeAdjust)));

/** The decompiled (spec) axes of a fitted line (FittedLine.astro, --spec 1): wdth 75, wght 300. Its fallback is the
 *  regular display face (wght 100–599). */
const SPEC_AXES = { wdth: 75, wght: 300 };

/** Lays `text` out on one instance; null (and an error) unless it maps 1:1 to real glyphs. */
const layoutRun = (key, text, wdth, wght) => {
  const run = instance(wdth, wght).layout(text);
  if (run.glyphs.length === [...text].length && run.glyphs.every((g) => g.id !== 0)) return run;
  errors.push(`fitted-lines.ts "${key}": "${text}" doesn't map 1:1 to Mona Sans glyphs at wdth ${wdth} / wght ${wght}.`);
  return null;
};
/** Kerned advance of a run in em. */
const runEm = (run) => run.positions.reduce((sum, p) => sum + p.xAdvance, 0) / upm;

const lines = {};
for (const [key, entry] of Object.entries(fitted)) {
  const chars = [...entry.text];
  const steps = {};
  for (const step of entry.steps) {
    const run = layoutRun(key, entry.text, step, entry.wght);
    if (!run) continue;
    const em = runEm(run);
    const metrics = { em: round(em), fbx: squeeze(em, arialEm(entry.text, key)) };
    if (entry.chars) {
      metrics.chars = chars.map((c, i) => {
        const a = run.glyphs[i].advanceWidth / upm;
        return { c, a: round(a), k: round(run.positions[i].xAdvance / upm - a), fbx: squeeze(a, arialEm(c, key)) };
      });
      // Optical edges (§2.2): the first glyph's left side bearing and the last glyph's right side bearing, from the
      // instance's outline bbox, so a line can be fitted to its ink rather than to its advance box.
      const first = run.glyphs[0];
      const last = run.glyphs[run.glyphs.length - 1];
      metrics.ink = { l: round(first.bbox.minX / upm), r: round((last.advanceWidth - last.bbox.maxX) / upm) };
    }
    steps[step] = metrics;
  }
  lines[key] = { text: entry.text, wght: entry.wght, chars: entry.chars, steps };
  // Permanently decompiled lines (`static: true`, e.g. the 404 numerals) are sized by their decompiled advance.
  if (entry.static) {
    const run = layoutRun(key, entry.text, SPEC_AXES.wdth, SPEC_AXES.wght);
    if (run) {
      const em = runEm(run);
      lines[key].spec = { em: round(em), fbx: squeeze(em, arialEm(entry.text, key, arialRegular)) };
    }
  }
}

// ---------------------------------------------------------------------------------------------
// 4. Fallback faces.
// ---------------------------------------------------------------------------------------------

const weightSum = Object.values(TEXT_WEIGHTS).reduce((a, b) => a + b, 0);
/** Frequency-weighted average advance (em) over a–z and space. */
const averageAdvance = (advanceOf) =>
  Object.entries(TEXT_WEIGHTS).reduce((sum, [ch, w]) => sum + w * advanceOf(ch), 0) / weightSum;
const monaAverage = (wght) => {
  const v = instance(100, wght);
  return averageAdvance((ch) => v.glyphForCodePoint(ch.codePointAt(0)).advanceWidth / upm);
};

/** Arial Regular stands in for two weight bands: up to 449 (body, leads: wght 380-420) and 450-549 (the header's
 *  section links and other UI text set at 500). Mona's advance grows with weight, so each band is sized to
 *  Mona's average at its own weight: one face for both left the 500 text about 2 % narrower until the swap, which
 *  moved the header's centred link list (CLS). */
const regularAdjust = (wght) => round(monaAverage(wght) / averageAdvance((ch) => arialRegular[ch] / 1000), 3);
const textRegularAdjust = regularAdjust(400);
const textMediumAdjust = regularAdjust(500);
/** Arial Bold stands in for two weight bands: 600 (role line, buttons, labels) and 700+ (headings). */
const boldAdjust = (wght) => round(monaAverage(wght) / averageAdvance((ch) => arialBold[ch] / 1000), 3);
const textSemiboldAdjust = boldAdjust(600);
const textBoldAdjust = boldAdjust(700);

const pct = (n) => `${round(n * 100, 2)}%`;
const face = (family, locals, weight, sizeAdjust) => [
  '@font-face {',
  `  font-family: "${family}";`,
  `  src: ${locals.map((l) => `local("${l}")`).join(', ')};`,
  `  font-weight: ${weight};`,
  '  font-style: normal;',
  `  size-adjust: ${pct(sizeAdjust)};`,
  `  ascent-override: ${pct(font.ascent / sizeAdjust)};`,
  `  descent-override: ${pct(Math.abs(font.descent) / sizeAdjust)};`,
  '  line-gap-override: 0%;',
  '}',
].join('\n');

const fallbackCss = [
  '/* Generated by scripts/build-fonts.mjs (docs/DESIGN_SPEC.md §3.2.2, §4.6). Do not edit: run `npm run fonts`. */',
  '',
  '/* Fitted text (masthead, fitted lines) under html.js:not(.fonts-ready): cap height matched to Mona Sans. */',
  face('Mona Display Fallback', LOCAL_REGULAR, '100 599', displaySizeAdjust),
  face('Mona Display Fallback', LOCAL_BOLD, '600 900', displaySizeAdjust),
  '',
  '/* Body and UI fallback named in astro.config.mjs: average advance matched to Mona Sans at wght 400 / 500 / 600 / 700. */',
  face('Mona Text Fallback', LOCAL_REGULAR, '100 449', textRegularAdjust),
  face('Mona Text Fallback', LOCAL_REGULAR, '450 549', textMediumAdjust),
  face('Mona Text Fallback', LOCAL_BOLD, '550 649', textSemiboldAdjust),
  face('Mona Text Fallback', LOCAL_BOLD, '650 900', textBoldAdjust),
  '',
].join('\n');

if (errors.length) fail();

// ---------------------------------------------------------------------------------------------
// 5. Write (only when bytes change) and report.
// ---------------------------------------------------------------------------------------------

const outputs = [
  [MONA.out, monaWoff2],
  [MONO.out, monoWoff2],
  [METRICS_OUT, stableJson({ font, lines })],
  [FALLBACK_OUT, fallbackCss],
];
const written = [];
for (const [file, content] of outputs) if (await writeIfChanged(file, content)) written.push(rel(file));

const kb = (n) => `${(n / 1000).toFixed(1)} KB`;
console.log(`fonts: Mona Sans ${kb(monaWoff2.length)} (budget ${kb(MONA.budget)}), JetBrains Mono ${kb(monoWoff2.length)} (budget ${kb(MONO.budget)})`);
console.log(`fonts: ${[...monaText].length} glyphs requested from ${dataFiles.length} data modules and ${sourceFiles.length} source files`);
for (const w of warnings) console.warn(`fonts: warning: ${w}`);
console.log(`fonts: ${written.length ? `wrote ${written.join(', ')}` : 'outputs unchanged'} (${Math.round(performance.now() - started)} ms)`);

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

function fail(message) {
  if (message) errors.push(message);
  for (const e of new Set(errors)) console.error(`fonts: error: ${e}`);
  process.exit(1);
}

function* range(from, to) {
  for (let i = from; i <= to; i++) yield i;
}

function hex(ch) {
  return ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
}

function byCodePoint(a, b) {
  return a.codePointAt(0) - b.codePointAt(0);
}

function rel(file) {
  return relative(ROOT, file).split(sep).join('/');
}

/** Every file under `dir`, sorted, skipping generated output. */
async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
    .filter((f) => !GENERATED_DIRS.some((g) => f.startsWith(g + sep)))
    .sort();
}

/**
 * Blanks comments while keeping every newline and column, so reported positions stay true.
 * `//` only starts a comment after whitespace or punctuation, so `https://…` survives.
 */
function stripComments(text, { html, line }) {
  const blank = (m) => m.replace(/[^\n]/g, ' ');
  let out = html ? text.replace(/<!--[\s\S]*?-->/g, blank) : text;
  out = out.replace(/\/\*[\s\S]*?\*\//g, blank);
  if (line) out = out.replace(/(^|[\s;{}(),])\/\/[^\n]*/gm, (m, lead) => lead + blank(m.slice(lead.length)));
  return out;
}

/** Calls `visit(string, path)` for every string reachable from a module's exports. */
function walkStrings(value, visit, path = '', seen = new WeakSet()) {
  if (typeof value === 'string') return visit(value, path);
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  for (const [k, v] of Object.entries(value)) walkStrings(v, visit, path ? `${path}.${k}` : k, seen);
}

/** JSON with recursively sorted keys and a trailing newline. */
function stableJson(value) {
  const sort = (v) => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])]));
    return v;
  };
  return `${JSON.stringify(sort(value), null, 2)}\n`;
}

async function writeIfChanged(file, content) {
  const next = Buffer.from(content);
  const prev = await readFile(file).catch(() => null);
  if (prev && prev.equals(next)) return false;
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, next);
  return true;
}
