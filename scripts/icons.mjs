#!/usr/bin/env node
/**
 * scripts/icons.mjs: writes the favicon and app-icon set to public/ (docs/DESIGN_SPEC.md §4.10).
 *
 * The mark is the owner's monogram (initials of profile.name) in Mona Sans wght 800 / wdth 75, the masthead's
 * proof width at its compiled weight, followed on its baseline row by a Signal square of side 0.1875 × the icon
 * size, like a full stop. Text on a full-bleed Ink square; always Ink, whatever the visitor's colour scheme.
 *
 * Outputs (paths only, no font dependency; byte-identical on every run):
 *   favicon.svg            32-unit grid, scalable
 *   favicon.ico            the 32 × 32 PNG in a single-image ICO container (PNG-in-ICO)
 *   apple-touch-icon.png   180 × 180
 *   icon-192.png           192 × 192
 *   icon-512.png           512 × 512
 *   icon-maskable-512.png  512 × 512, monogram and square inside the central 80 % safe-zone circle
 *
 * Standard icons fit the lockup (letters + gap + square) to 72 % of the canvas width. Each size is laid out on
 * its own pixel grid: the cap height, baseline, square and the J's right stem land on whole pixels, so the small
 * sizes stay crisp (favicon.svg uses a 2-unit grid, so they stay whole when it is drawn at 16 px too).
 * The paths in public/site.webmanifest and Head.astro must match OUTPUTS below.
 * Run `npm run icons` after changing the name, then commit the files.
 */
import { join } from 'node:path';
import sharp from 'sharp';
import { profile } from '../src/data/profile.ts';
import { inkTokens, pathElements, ROOT, textToPaths, writeIfChanged } from './lib/text-to-path.mjs';

const STYLE = { family: 'sans', wght: 800, wdth: 75 };
const LOCKUP_WIDTH = 0.72;       // standard icons: share of the canvas width the lockup may use
const MARK = 0.1875;             // square side, share of the lockup's reference size (6 px at 32 px)
const GAP = 0.05;                // letters to square, share of the reference size (2 px at 32 px)
const SAFE_RADIUS = 0.4;         // maskable safe zone: circle of radius 40 % (diameter 80 %, 410 px at 512)
const SAFE_INSET = 0.94;         // keep the lockup's corners at most 94 % of the way to that circle
const PUBLIC = join(ROOT, 'public');

const ink = await inkTokens('bg', 'text', 'accent');
const monogram = profile.name.split(/\s+/).map((word) => word[0]).join('').toUpperCase();

/** Ink extent of the monogram per px of font size (x0, width, cap height), from a 1000 px reference setting. */
const ref = await textToPaths(monogram, { ...STYLE, size: 1000 });
const per = { x0: ref.ink.x0 / 1000, width: (ref.ink.x1 - ref.ink.x0) / 1000, cap: ref.capHeight / 1000 };

/**
 * Lays the lockup out on a `size` px canvas at reference size `unit` (= size for standard icons, smaller for the
 * maskable one), snapping every edge to multiples of `grid` px. Returns the SVG and the lockup's bounding box.
 */
async function lockup(size, unit, grid = 1) {
  const snap = (v, round = Math.round) => round(v / grid) * grid;
  const mark = Math.max(grid, snap(MARK * unit));
  const gap = Math.max(grid, snap(GAP * unit));
  // Largest on-grid cap height whose letters still leave room for the gap and square inside the width.
  const lettersWidth = LOCKUP_WIDTH * unit - gap - mark;
  const cap = snap((lettersWidth / per.width) * per.cap, Math.floor);
  const fontSize = cap / per.cap;
  const inkWidth = per.width * fontSize;
  const total = inkWidth + gap + mark;

  const left = (size - total) / 2;
  const markX = snap(left + inkWidth + gap);
  const lettersRight = markX - gap;                       // the last letter's right edge: on the grid
  const penX = lettersRight - inkWidth - per.x0 * fontSize;
  const baseline = snap((size + cap) / 2);                // cap box centred, baseline on the grid

  const letters = await textToPaths(monogram, { ...STYLE, size: fontSize, x: penX, y: baseline, precision: size <= 64 ? 3 : 2 });
  const box = { x0: letters.ink.x0, y0: baseline - cap, x1: markX + mark, y1: Math.max(baseline, letters.ink.y1) };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`
    + `<rect width="${size}" height="${size}" fill="${ink.bg}"/>`
    + pathElements(letters.paths, ink.text)
    + `<rect x="${markX}" y="${baseline - mark}" width="${mark}" height="${mark}" fill="${ink.accent}"/>`
    + '</svg>\n';
  return { svg, box, cap, mark, gap, fontSize };
}

/**
 * Standard icon: the lockup at the canvas's own reference size, within LOCKUP_WIDTH of the canvas. `grid` 2 on the
 * 32-unit favicon keeps every edge whole when a browser rasterises favicon.svg at 16 px (a DPR-1 tab) as well as 32.
 */
async function standard(size, grid = 1) {
  const layout = await lockup(size, size, grid);
  if (layout.box.x1 - layout.box.x0 > LOCKUP_WIDTH * size + 0.5) throw new Error(`icons: the ${size} px lockup is wider than ${LOCKUP_WIDTH * 100} %`);
  return layout;
}

/** Maskable icon: the largest lockup whose four corners sit inside SAFE_INSET of the safe-zone circle. */
async function maskable(size) {
  const radius = SAFE_RADIUS * size;
  const reach = ({ box }) => Math.max(...[box.x0, box.x1].flatMap((x) => [box.y0, box.y1].map((y) => Math.hypot(x - size / 2, y - size / 2))));
  let unit = size * ((radius * SAFE_INSET) / reach(await lockup(size, size)));
  let layout = await lockup(size, unit);
  while (reach(layout) > radius * SAFE_INSET) layout = await lockup(size, (unit *= 0.99));
  if (reach(layout) > radius) throw new Error('icons: maskable lockup leaves the safe zone');
  return layout;
}

const png = (svg) => sharp(Buffer.from(svg)).removeAlpha().png({ compressionLevel: 9 }).toBuffer();
/** The ICO payload is RGBA (opaque), matching the 32 bpp its directory entry declares. */
const pngRgba = (svg) => sharp(Buffer.from(svg)).ensureAlpha(1).png({ compressionLevel: 9 }).toBuffer();

/** A single-image ICO holding `pngBytes` (6-byte header, one 16-byte directory entry, PNG payload). */
function ico(pngBytes, size) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0);                    // reserved
  header.writeUInt16LE(1, 2);                    // type 1 = icon
  header.writeUInt16LE(1, 4);                    // one image
  header.writeUInt8(size >= 256 ? 0 : size, 6);  // width (0 means 256)
  header.writeUInt8(size >= 256 ? 0 : size, 7);  // height
  header.writeUInt8(0, 8);                       // no palette
  header.writeUInt8(0, 9);                       // reserved
  header.writeUInt16LE(1, 10);                   // colour planes
  header.writeUInt16LE(32, 12);                  // bits per pixel
  header.writeUInt32LE(pngBytes.length, 14);     // payload size
  header.writeUInt32LE(22, 18);                  // payload offset
  return Buffer.concat([header, pngBytes]);
}

const favicon = await standard(32, 2);
const OUTPUTS = [
  ['favicon.svg', Buffer.from(favicon.svg)],
  ['favicon.ico', ico(await pngRgba(favicon.svg), 32)],
  ['apple-touch-icon.png', await png((await standard(180)).svg)],
  ['icon-192.png', await png((await standard(192)).svg)],
  ['icon-512.png', await png((await standard(512)).svg)],
  ['icon-maskable-512.png', await png((await maskable(512)).svg)],
];

for (const [name, bytes] of OUTPUTS) {
  const written = await writeIfChanged(join(PUBLIC, name), bytes);
  console.log(`icons: ${written ? 'wrote' : 'unchanged'} public/${name} (${bytes.length} B)`);
}
