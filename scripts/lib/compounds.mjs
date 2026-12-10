/**
 * scripts/lib/compounds.mjs: hyphenated compounds in the printed CV keep their one-line rule without the invisible
 * character (docs/DESIGN_SPEC.md Appendix H, ra-14).
 *
 * The copy in src/data writes a word joiner (U+2060) after every compound's hyphen ('event-\u2060driven'), so the
 * compound never breaks across lines: Mona Sans has no non-breaking hyphen (U+2011), and check-content enforces
 * the joiner. In the page the joiner is invisible, but it stays in the text, and so in the PDF a visitor saves from
 * the printed page: a keyword search (an applicant-tracking system reading the CV) for 'event-driven' or 'T-SQL'
 * misses it. So the build (astro.config.mjs, astro:build:done) rewrites each built page once: every compound in text
 * that prints becomes the plain compound in a no-wrap span, `<span class="nw">event-driven</span>` (base.css: .nw),
 * which keeps it on one line and leaves nothing invisible behind.
 *
 * Only text is touched: tags and their attribute values (an aria-label, a data-* string a script shows later),
 * comments, and the content of script, style, textarea, title and svg elements are copied as they are. So is the
 * text inside a `data-print="hide"` element: it never reaches paper, and each span costs bytes the home page's
 * settled-transfer budget can't spare (docs/QA.md, "Audit fixes, round 1"); there the joiner stays, as in the
 * source. The dev server serves the source text, joiners and all; the look is the same.
 *
 * A compound is letters and digits joined by '-' + U+2060 ('at-\u2060least-\u2060once', 'SHA-\u2060256'); the
 * punctuation around it stays outside the span (a line never breaks before ',' or after '(' anyway).
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const WJ = '\u2060';
const COMPOUND = /[\p{L}\p{N}]+(?:-\u2060[\p{L}\p{N}]+)+/gu;
/** A tag, its quoted attribute values allowed to hold '>', or a comment. */
const TOKEN = /<!--[\s\S]*?-->|<(\/?)([A-Za-z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
/** Elements whose content is not page text. */
const RAW = new Set(['script', 'style', 'textarea', 'title']);
/** Elements that never have content or an end tag. */
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/** The attribute that keeps an element off paper. */
const PRINT_HIDE = /(?:^|\s)data-print\s*=\s*(?:"hide"|'hide'|hide(?=[\s/]|$))/;

/** A run of page text with each compound wrapped, its joiners dropped. */
export function wrapText(text) {
  return text.includes(WJ) ? text.replace(COMPOUND, (word) => `<span class="nw">${word.replaceAll(WJ, '')}</span>`) : text;
}

/** The page with every compound in its printed text wrapped (see the file comment). */
export function wrapCompounds(html) {
  const lower = html.toLowerCase();
  /** Open elements, innermost last, each with whether text directly inside it is rewritten. */
  const open = [{ name: '', wrap: true }];
  let out = '';
  let at = 0;
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(html); m; m = TOKEN.exec(html)) {
    const text = html.slice(at, m.index);
    out += (open.at(-1).wrap ? wrapText(text) : text) + m[0];
    at = TOKEN.lastIndex;
    if (!m[2]) continue;                                   // a comment
    const name = m[2].toLowerCase();
    if (m[1] === '/') {
      const i = open.findLastIndex((e) => e.name === name);
      if (i > 0) open.length = i;
      continue;
    }
    if (RAW.has(name)) {
      const end = lower.indexOf(`</${name}`, at);
      const stop = end < 0 ? html.length : end;
      out += html.slice(at, stop);
      at = stop;
      TOKEN.lastIndex = stop;
      continue;
    }
    if (VOID.has(name) || m[0].endsWith('/>')) continue;
    open.push({ name, wrap: open.at(-1).wrap && name !== 'svg' && !PRINT_HIDE.test(m[3]) });
  }
  const rest = html.slice(at);
  return out + (open.at(-1).wrap ? wrapText(rest) : rest);
}

/** Rewrites every .html file under `dir` (the built site). Returns the number of files changed. */
export async function wrapCompoundsInDir(dir) {
  let changed = 0;
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.html')) continue;
    const file = join(entry.parentPath ?? entry.path, entry.name);
    const html = await readFile(file, 'utf8');
    const next = wrapCompounds(html);
    if (next !== html) {
      await writeFile(file, next);
      changed += 1;
    }
  }
  return changed;
}
