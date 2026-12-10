/**
 * Unit tests for scripts/lib/compounds.mjs: the build's rewrite of hyphenated compounds (a word joiner after the
 * hyphen in the source) into no-wrap spans of the plain compound, in printed page text only.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { wrapCompounds, wrapText } from '../scripts/lib/compounds.mjs';

const WJ = String.fromCharCode(0x2060);
const c = (...parts: string[]) => parts.join(`-${WJ}`);

describe('wrapText()', () => {
  test('wraps a compound in a no-wrap span and drops its joiners', () => {
    assert.equal(wrapText(`an ${c('event', 'driven')} platform`), 'an <span class="nw">event-driven</span> platform');
    assert.equal(wrapText(`${c('at', 'least', 'once')} delivery`), '<span class="nw">at-least-once</span> delivery');
    assert.equal(wrapText(c('SHA', '256')), '<span class="nw">SHA-256</span>');
  });
  test('leaves the punctuation around a compound outside the span', () => {
    assert.equal(wrapText(`(${c('re', 'runs')});`), '(<span class="nw">re-runs</span>);');
  });
  test('leaves text without joiners, and a plain hyphen, alone', () => {
    assert.equal(wrapText('a well-known term'), 'a well-known term');
  });
});

describe('wrapCompounds()', () => {
  test('rewrites page text only: attributes, scripts, styles, titles, comments and SVG stay as they are', () => {
    const word = c('event', 'driven');
    const html = `<title>${word}</title><p aria-label="${word}" data-x='a > ${word}'>${word}</p>`
      + `<script>var s = "${word}";</script><style>.x::after { content: "${word}"; }</style><!-- ${word} -->`
      + `<svg><text>${word}</text><svg><text>${word}</text></svg></svg><p>${word}</p>`;
    const out = wrapCompounds(html);
    assert.equal(out, html.replace(`>${word}</p>`, '><span class="nw">event-driven</span></p>')
      .replace(`<p>${word}</p>`, '<p><span class="nw">event-driven</span></p>'));
    assert.equal(out.split('<span class="nw">').length - 1, 2);
  });
  test('leaves the text of a data-print="hide" element alone, and resumes after it closes', () => {
    const word = c('event', 'driven');
    const html = `<div data-print="hide"><p>${word}<br>${word}<img alt=""></p></div><p class="x">${word}</p>`;
    assert.equal(wrapCompounds(html), html.replace(`<p class="x">${word}`, '<p class="x"><span class="nw">event-driven</span>'));
  });
  test('is idempotent', () => {
    const once = wrapCompounds(`<p>${c('cross', 'database')} rollback</p>`);
    assert.equal(wrapCompounds(once), once);
  });
});
