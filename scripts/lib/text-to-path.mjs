/**
 * scripts/lib/text-to-path.mjs: sets a line of Mona Sans or JetBrains Mono as SVG paths (docs/DESIGN_SPEC.md §4.10).
 *
 * Used by scripts/og.mjs and scripts/icons.mjs. librsvg (inside sharp) resolves <text> through fontconfig, so on
 * Windows it would never draw Mona Sans; every glyph is therefore converted to an outline before rasterising, and the
 * generated SVG/PNG files carry no font dependency.
 *
 * Method (the same trick as scripts/build-fonts.mjs, §4.6): subset the shipped variable woff2 to an in-memory
 * TrueType font with `subset-font` (fontkit can't vary WOFF2 outlines), open it with fontkit, take
 * `font.getVariation({ wdth, wght })`, `layout(text)` it with kerning, and emit one `<path d>` per glyph from the
 * varied outline, positioned by the kerned advances. The subset options match build-fonts.mjs, so advances agree
 * with src/data/generated/type-metrics.json. Path data is written here rather than with fontkit's `path.toSVG()`:
 * the glyph is placed and flipped in the same pass and coordinates are rounded to a fixed precision, which keeps
 * favicon.svg small. Output is deterministic: same text and options, same bytes.
 *
 * Also exports the two helpers both generators share: `inkTokens()` (colours from src/styles/tokens.css) and
 * `writeIfChanged()`.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';
import subsetFont from 'subset-font';

/** The two families of §3.2.1, from the same source files and with the same axis limits as build-fonts.mjs. */
export const FAMILIES = {
  sans: {
    name: 'Mona Sans',
    source: '@fontsource-variable/mona-sans/files/mona-sans-latin-wdth-normal.woff2',
    axes: { wght: { min: 200, max: 800 } },
  },
  mono: {
    name: 'JetBrains Mono',
    source: '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2',
    axes: { wght: { min: 400, max: 700 } },
  },
};

const sources = new Map();
const fonts = new Map();

/** A fontkit font holding exactly the glyphs of `text` (in-memory TrueType subset; cached per family and glyph set). */
async function fontFor(family, text) {
  const spec = FAMILIES[family];
  if (!spec) throw new Error(`text-to-path: unknown family "${family}" (use ${Object.keys(FAMILIES).join(' or ')})`);
  const glyphs = [...new Set(text)].sort().join('');
  const key = `${family}:${glyphs}`;
  if (!fonts.has(key)) {
    if (!sources.has(family)) sources.set(family, await readFile(fileURLToPath(import.meta.resolve(spec.source))));
    const ttf = await subsetFont(sources.get(family), glyphs, {
      targetFormat: 'truetype',
      noLayoutClosure: true,
      variationAxes: spec.axes,
    });
    fonts.set(key, fontkit.create(ttf));
  }
  return fonts.get(key);
}

const fmt = (n, precision) => {
  const r = Number(n.toFixed(precision));
  return String(Object.is(r, -0) ? 0 : r);
};

/** Serialises a fontkit path through `map(x, y) => [X, Y]` (font units to SVG user units). */
function pathData(path, map, precision) {
  const out = [];
  for (const { command, args } of path.commands) {
    const pts = [];
    for (let i = 0; i < args.length; i += 2) pts.push(...map(args[i], args[i + 1]).map((v) => fmt(v, precision)));
    switch (command) {
      case 'moveTo': out.push(`M${pts.join(' ')}`); break;
      case 'lineTo': out.push(`L${pts.join(' ')}`); break;
      case 'quadraticCurveTo': out.push(`Q${pts.join(' ')}`); break;
      case 'bezierCurveTo': out.push(`C${pts.join(' ')}`); break;
      case 'closePath': out.push('Z'); break;
      default: throw new Error(`text-to-path: unexpected path command "${command}"`);
    }
  }
  return out.join('');
}

/**
 * Lays out `text` in one line and converts it to outlines.
 *
 * @param {string} text
 * @param {object} options
 * @param {'sans'|'mono'} options.family
 * @param {number} options.size        font size in SVG user units (px)
 * @param {number} [options.wght]      wght axis (default 400)
 * @param {number} [options.wdth]      wdth axis, Mona Sans only (default 100)
 * @param {number} [options.tracking]  letter-spacing in em, added after every glyph as CSS does (default 0)
 * @param {number} [options.x]         pen start (left edge of the first advance), default 0
 * @param {number} [options.y]         baseline, default 0
 * @param {number} [options.precision] decimals kept in path data (default 2)
 * @returns {Promise<{ paths: string[], advance: number, ink: { x0: number, y0: number, x1: number, y1: number },
 *   capHeight: number, unitsPerEm: number }>} paths: one `d` per non-empty glyph; advance: pen travel in px
 *   (kerned, tracking included); ink: the exact outline bounds in px; capHeight in px.
 */
export async function textToPaths(text, options) {
  const { family, size, wght = 400, wdth = 100, tracking = 0, x = 0, y = 0, precision = 2 } = options;
  if (!(size > 0)) throw new Error('text-to-path: size must be a positive number');
  const font = await fontFor(family, text);
  const upm = font.unitsPerEm;
  const axes = font.variationAxes;
  const coords = { wght, ...('wdth' in axes ? { wdth } : {}) };
  for (const [tag, value] of Object.entries(coords)) {
    const axis = axes[tag];
    if (!axis || value < axis.min || value > axis.max) {
      throw new Error(`text-to-path: ${FAMILIES[family].name} ${tag} ${value} is outside the shipped range`);
    }
  }
  const variant = font.getVariation(coords);
  const run = variant.layout(text);
  if (run.glyphs.length !== [...text].length || run.glyphs.some((g) => g.id === 0)) {
    throw new Error(`text-to-path: "${text}" doesn't map 1:1 to ${FAMILIES[family].name} glyphs`);
  }

  const scale = size / upm;
  const track = tracking * size;
  const paths = [];
  const ink = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  let pen = x;
  run.glyphs.forEach((glyph, i) => {
    const pos = run.positions[i];
    const ox = pen + pos.xOffset * scale;
    const oy = y - pos.yOffset * scale;
    const map = (gx, gy) => [ox + gx * scale, oy - gy * scale];
    const path = glyph.path;
    if (path.commands.length) {
      paths.push(pathData(path, map, precision));
      const b = path.bbox;
      const [bx0, by1] = map(b.minX, b.minY);
      const [bx1, by0] = map(b.maxX, b.maxY);
      ink.x0 = Math.min(ink.x0, bx0);
      ink.x1 = Math.max(ink.x1, bx1);
      ink.y0 = Math.min(ink.y0, by0);
      ink.y1 = Math.max(ink.y1, by1);
    }
    pen += pos.xAdvance * scale + track;
  });

  return { paths, advance: pen - x, ink, capHeight: (font.capHeight / upm) * size, unitsPerEm: upm };
}

/** `<path>` elements for `paths`, all in one fill. */
export function pathElements(paths, fill) {
  return paths.map((d) => `<path fill="${fill}" d="${d}"/>`).join('');
}

// ---------------------------------------------------------------------------------------------
// Shared by og.mjs and icons.mjs.
// ---------------------------------------------------------------------------------------------

/** Repository root (absolute path, trailing separator). */
export const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/**
 * The Ink edition's colour tokens (`--name: #RRGGBB;` in the first plain `:root {}` block of src/styles/tokens.css),
 * so the brand assets can never drift from the site's palette. Throws when a requested token is missing.
 */
export async function inkTokens(...names) {
  const css = await readFile(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');
  const block = css.match(/^:root\s*\{([\s\S]*?)^\}/m)?.[1];
  if (!block) throw new Error('src/styles/tokens.css: no plain :root block (the Ink edition)');
  return Object.fromEntries(names.map((name) => {
    const hex = block.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})\\s*;`, 'i'))?.[1];
    if (!hex) throw new Error(`src/styles/tokens.css: Ink token --${name} is missing or not a #RRGGBB colour`);
    return [name, hex.toUpperCase()];
  }));
}

/** Writes `bytes` to `file` only when they differ, so re-running a generator leaves `git status` clean. */
export async function writeIfChanged(file, bytes) {
  const prev = await readFile(file).catch(() => null);
  if (prev && prev.equals(bytes)) return false;
  await writeFile(file, bytes);
  return true;
}
