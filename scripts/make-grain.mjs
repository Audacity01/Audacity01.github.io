#!/usr/bin/env node
/**
 * scripts/make-grain.mjs: writes public/grain.png, the Ink edition's body grain (docs/DESIGN_SPEC.md §3.1.4, §8).
 *
 * 128 × 128 white noise with its alpha baked in: every pixel is white at alpha 0 or MAX_ALPHA (9/255 ≈ .035),
 * so the worst-case pixel over --bg #0A0A0B is #131314 (text-3 keeps 5.52:1). Two alpha levels keep the PNG
 * a 1-bit palette image under the 3 KB budget. A seeded PRNG makes the output byte-identical on every run.
 * Run by hand (`node scripts/make-grain.mjs`) and commit the PNG.
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const SIZE = 128;
const MAX_ALPHA = 9;           // §3.1.4: alpha ≤ 9/255
const DENSITY = 0.5;           // share of lit pixels
const SEED = 0x5eed01;
const BUDGET = 3_000;          // bytes (§8: grain.png ≤ 3 KB)
const OUT = fileURLToPath(new URL('../public/grain.png', import.meta.url));

/** mulberry32: small deterministic PRNG in [0, 1). */
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = prng(SEED);
const rgba = Buffer.alloc(SIZE * SIZE * 4);
for (let i = 0; i < SIZE * SIZE; i++) {
  rgba.fill(255, i * 4, i * 4 + 3);
  rgba[i * 4 + 3] = random() < DENSITY ? MAX_ALPHA : 0;
}

const png = await sharp(rgba, { raw: { width: SIZE, height: SIZE, channels: 4 } })
  .png({ palette: true, colours: 2, dither: 0, compressionLevel: 9, effort: 10 })
  .toBuffer();

// The palette quantiser must not have moved the alpha levels: decode and check every pixel.
const { data } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
for (let i = 0; i < data.length; i += 4) {
  const [r, g, b, alpha] = data.subarray(i, i + 4);
  if (alpha > MAX_ALPHA || (alpha > 0 && (r & g & b) !== 255)) throw new Error(`grain: pixel ${i / 4} is ${r},${g},${b},${alpha}`);
}
if (png.length > BUDGET) throw new Error(`grain: ${png.length} B exceeds the ${BUDGET} B budget`);

await writeFile(OUT, png);
console.log(`grain: wrote public/grain.png (${png.length} B, ${SIZE}×${SIZE}, alpha 0 or ${MAX_ALPHA}/255)`);
