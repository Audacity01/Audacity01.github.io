#!/usr/bin/env node
/**
 * scripts/og.mjs: writes public/og.png, the 1200 × 630 Open Graph / Twitter card (docs/DESIGN_SPEC.md §4.10).
 *
 * The card is the masthead's compiled state, printed: VAIBHAV / JOSHI in Mona Sans wght 800 / wdth 125, set so the
 * first line spans the 1072 px measure exactly, over the lit Signal beam, then the role line, the site's address
 * in JetBrains Mono and the Signal square. Ink edition, with the body grain composited at its baked alpha.
 *
 * Every word comes from src/data (profile.name, profile.role, site.url) and every colour from the Ink block of
 * src/styles/tokens.css. Text is converted to outlines (scripts/lib/text-to-path.mjs) before sharp rasterises the
 * SVG, so no system font is ever involved and the output is byte-identical on every run. The alt text lives in
 * site.ogImageAlt (Head.astro). Run `npm run og` after changing the name, role or URL, then commit public/og.png.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { profile } from '../src/data/profile.ts';
import { site } from '../src/data/site.ts';
import { inkTokens, pathElements, ROOT, textToPaths, writeIfChanged } from './lib/text-to-path.mjs';

const W = 1200;
const H = 630;
const MARGIN = 64;
const MEASURE = W - 2 * MARGIN;          // 1072 px: VAIBHAV spans it exactly
const LINE_HEIGHT = 0.78;                // masthead line-height (§3.2.6)
const BEAM_GAP = 16;                     // JOSHI baseline to the beam
const ROLE = { size: 40, wght: 600, tracking: -0.012, gap: 32 };       // §3.2.6 role setting; gap below the beam
const URL_LABEL = { size: 24, wght: 500, tracking: 0.08 };             // .mono-label at 24 px
const SQUARE = 12;
const OUT = join(ROOT, 'public', 'og.png');
const METRICS = join(ROOT, 'src', 'data', 'generated', 'type-metrics.json');
const GRAIN = join(ROOT, 'public', 'grain.png');

const ink = await inkTokens('bg', 'text', 'text-2', 'text-3', 'accent', 'accent-core');

// ---------------------------------------------------------------------------------------------
// Type size: one size for both name lines, fitted to VAIBHAV from the build-time metrics (§3.2.3).
// ---------------------------------------------------------------------------------------------

const nameLines = profile.name.toUpperCase().split(/\s+/);
const metrics = JSON.parse(await readFile(METRICS, 'utf8').catch(() => {
  throw new Error('og: src/data/generated/type-metrics.json is missing: run `npm run fonts` first');
}));
const mast1 = metrics.lines?.['mast-1'];
if (!mast1?.steps?.['125'] || mast1.text !== nameLines[0]) {
  throw new Error(`og: type-metrics.json has no wdth 125 metrics for "${nameLines[0]}": run \`npm run fonts\` first`);
}
const nameSize = MEASURE / mast1.steps['125'].em;
const nameStyle = { family: 'sans', size: nameSize, wght: 800, wdth: 125 };

// ---------------------------------------------------------------------------------------------
// Layout: cap top of the first line on the top margin; the address row sits on the bottom margin.
// ---------------------------------------------------------------------------------------------

const capHeight = metrics.font.capHeight * nameSize;
const baselines = nameLines.map((_, i) => MARGIN + capHeight + i * LINE_HEIGHT * nameSize);
const names = await Promise.all(nameLines.map((text, i) => textToPaths(text, { ...nameStyle, x: MARGIN, y: baselines[i] })));
if (Math.abs(names[0].advance - MEASURE) > 0.5) {
  throw new Error(`og: "${nameLines[0]}" sets ${names[0].advance.toFixed(2)} px, not ${MEASURE} px: run \`npm run fonts\``);
}
for (const [i, line] of names.entries()) {
  if (line.advance > MEASURE + 0.5) throw new Error(`og: "${nameLines[i]}" is wider than the first line and would leave the card`);
}

const beamY = Math.round(baselines.at(-1) + BEAM_GAP);
const roleBaseline = beamY + 1 + ROLE.gap + metrics.font.capHeight * ROLE.size;
const role = await textToPaths(profile.role, { family: 'sans', ...ROLE, x: MARGIN, y: roleBaseline });

const host = new URL(site.url).host.toUpperCase();
const footBaseline = H - MARGIN;
const address = await textToPaths(host, { family: 'mono', ...URL_LABEL, x: MARGIN, y: footBaseline });
if (role.ink.y1 > address.ink.y0 - 48) throw new Error('og: the role line runs into the address row');

// ---------------------------------------------------------------------------------------------
// SVG. The beam is the Rule's lit state frozen mid-pass: a 1 px Signal line with the --accent-core centre and the
// --glow-beam halo (box-shadow blur 12 px and 2 px = Gaussian sigma 6 and 1).
// ---------------------------------------------------------------------------------------------

const beam = { x: MARGIN, y: beamY, w: MEASURE };
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<linearGradient id="beam" x1="0" y1="0" x2="1" y2="0">
<stop offset="0" stop-color="${ink.accent}"/>
<stop offset="0.3" stop-color="${ink.accent}"/>
<stop offset="0.5" stop-color="${ink['accent-core']}"/>
<stop offset="0.7" stop-color="${ink.accent}"/>
<stop offset="1" stop-color="${ink.accent}"/>
</linearGradient>
<filter id="glow-wide" x="-5%" y="-3000%" width="110%" height="6100%"><feGaussianBlur stdDeviation="6"/></filter>
<filter id="glow-core" x="-1%" y="-600%" width="102%" height="1300%"><feGaussianBlur stdDeviation="1"/></filter>
</defs>
<g>${pathElements(names.flatMap((n) => n.paths), ink.text)}</g>
<rect x="${beam.x}" y="${beam.y}" width="${beam.w}" height="1" fill="${ink.accent}" fill-opacity="0.55" filter="url(#glow-wide)"/>
<rect x="${beam.x}" y="${beam.y}" width="${beam.w}" height="1" fill="${ink['accent-core']}" fill-opacity="0.9" filter="url(#glow-core)"/>
<rect x="${beam.x}" y="${beam.y}" width="${beam.w}" height="1" fill="url(#beam)"/>
<g>${pathElements(role.paths, ink['text-2'])}</g>
<g>${pathElements(address.paths, ink['text-3'])}</g>
<rect x="${W - MARGIN - SQUARE}" y="${footBaseline - SQUARE}" width="${SQUARE}" height="${SQUARE}" fill="${ink.accent}"/>
</svg>`;

// ---------------------------------------------------------------------------------------------
// Raster: Ink background, the body grain tiled at its baked alpha (§3.1.4), then the artwork. Opaque RGB PNG.
// ---------------------------------------------------------------------------------------------

const layered = await sharp({ create: { width: W, height: H, channels: 4, background: ink.bg } })
  .composite([
    { input: await readFile(GRAIN), tile: true, left: 0, top: 0 },
    { input: Buffer.from(svg), left: 0, top: 0 },
  ])
  .png()
  .toBuffer();
const png = await sharp(layered).removeAlpha().png({ compressionLevel: 9 }).toBuffer();

const { width, height } = await sharp(png).metadata();
if (width !== W || height !== H) throw new Error(`og: rendered ${width} × ${height}, expected ${W} × ${H}`);

const written = await writeIfChanged(OUT, png);
console.log(`og: ${written ? 'wrote' : 'unchanged'} public/og.png (${W} × ${H}, ${(png.length / 1000).toFixed(1)} KB; name ${nameSize.toFixed(1)} px)`);
