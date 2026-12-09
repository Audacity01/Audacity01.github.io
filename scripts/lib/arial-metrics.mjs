/**
 * Arial / Helvetica metrics used by scripts/build-fonts.mjs (docs/DESIGN_SPEC.md §3.2.4, §4.6).
 *
 * Advance widths are the Adobe Core 14 Helvetica and Helvetica-Bold AFM widths in units of 1/1000 em.
 * Arial was drawn metric-compatible with Helvetica, so these are also Arial's and Arial Bold's advances.
 * They size the local fallback faces and the fitted-text `--fbx` squeeze; they are never shipped.
 */

/** Arial vertical metrics as used by Astro's fallback provider (unitsPerEm 2048). */
export const ARIAL = Object.freeze({ unitsPerEm: 2048, ascent: 1854, descent: -434, capHeight: 1467 });

/** Expands `{ '556': 'abc' }` (width to glyphs) into a frozen `{ a: 556, b: 556, c: 556 }` lookup. */
function table(groups) {
  const out = {};
  for (const [width, glyphs] of Object.entries(groups)) {
    for (const glyph of glyphs) {
      if (glyph in out) throw new Error(`arial-metrics: "${glyph}" is listed twice`);
      out[glyph] = Number(width);
    }
  }
  return Object.freeze(out);
}

/** Helvetica AFM (Regular): letters, digits, ASCII punctuation and space. */
export const arialRegular = table({
  191: "'",
  222: 'ijl',
  260: '|',
  278: ' !,./:;I[\\]ft',
  333: '()-`r',
  334: '{}',
  355: '"',
  389: '*',
  469: '^',
  500: 'ckszvxyJ',
  556: '0123456789#$?_Labdeghnopqu',
  584: '+<=>~',
  611: 'FTZ',
  667: '&ABEKPSVXY',
  722: 'CDHNRUw',
  778: 'GOQ',
  833: 'Mm',
  889: '%',
  944: 'W',
  1015: '@',
});

/** Helvetica-Bold AFM: letters, digits, ASCII punctuation and space (§3.2.4 lists the subset fitted text uses). */
export const arialBold = table({
  238: "'",
  278: ' ,./\\Iijl',
  280: '|',
  333: '!:;()-[]`ft',
  389: '*{}r',
  474: '"',
  500: 'z',
  556: '0123456789#$_Jaceksvxy',
  584: '+<=>^~',
  611: '?FLTZbdghnopqu',
  667: 'ESVXYP',
  722: '&ABCDHKNRU',
  778: 'GOQw',
  833: 'M',
  889: '%m',
  944: 'W',
  975: '@',
});

/**
 * Capsize-style letter frequencies (the `latin` weightings of @capsizecss/unpack) restricted to `a–z` and space.
 * build-fonts.mjs normalises them, so only their ratios matter.
 */
export const TEXT_WEIGHTS = Object.freeze({
  ' ': 0.154,
  a: 0.0668, b: 0.0114, c: 0.0232, d: 0.0298, e: 0.0922, f: 0.017, g: 0.0155, h: 0.0351, i: 0.0588,
  j: 0.0009, k: 0.0046, l: 0.0304, m: 0.0181, n: 0.0578, o: 0.0571, p: 0.0163, q: 0.0008, r: 0.0526,
  s: 0.0469, t: 0.0672, u: 0.0207, v: 0.0076, w: 0.011, x: 0.0025, y: 0.0123, z: 0.0011,
});
