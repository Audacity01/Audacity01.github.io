/**
 * Unit tests for scripts/lib/term-guard.mjs (docs/DEPLOY.md, "Private terms"). Every term here is made up, and the
 * built-in patterns are assembled at run time, so this file passes the guard it tests.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { builtinHits, commitHits, compile, isInside, linkedRepos, main, mask, parseDenylist, termHits, visibleText } from '../scripts/lib/term-guard.mjs';

const LIST = [
  '# a comment',
  '',
  'zorblax',
  'w:quib',
  'copy:flarn',
  'vex mod',
  '73915',
].join('\n');

const terms = parseDenylist(LIST);
const compiled = compile(terms);
const hints = (text: string, scope: 'all' | 'copy' = 'all') => termHits(text, compiled[scope]).map((h: { hint: string }) => h.hint);

describe('parseDenylist() and compile()', () => {
  test('reads one term per line, skipping comments and blank lines, with its scope', () => {
    assert.deepEqual(terms.map((t: { term: string; scope: string }) => [t.term, t.scope]), [
      ['zorblax', 'all'], ['quib', 'all'], ['flarn', 'copy'], ['vex mod', 'all'], ['73915', 'all'],
    ]);
  });
  test('a plain term is a case-insensitive substring', () => {
    assert.deepEqual(hints('the ZorBlaxFactory class'), [mask('zorblax')]);
  });
  test('w: and copy: terms match whole words only', () => {
    assert.deepEqual(hints('quib, and quibble'), [mask('quib')]);
    assert.deepEqual(hints('a flarn in copy', 'copy'), [mask('flarn')]);
    assert.deepEqual(hints('flarnish', 'copy'), []);
    assert.deepEqual(hints('a flarn in code'), [], 'copy-only terms are not in the everywhere scope');
  });
  test('separators inside a term match any run of separators, or none', () => {
    for (const text of ['vex mod', 'VexMod', 'vex-mod', 'vex__mod', 'vex.mod']) assert.equal(hints(text).length, 1, text);
  });
  test('a number matches only where no other digit touches it', () => {
    assert.equal(hints('ticket 73915 and US73915').length, 2);
    assert.deepEqual(hints('1739150 or 0.73915'), []);
  });
  test('word joiners, soft hyphens and no-break spaces cannot split a term', () => {
    assert.equal(hints('zor\u2060blax').length, 1);
    assert.equal(hints('zor\u00ADblax').length, 1);
    assert.equal(hints('vex\u00A0mod').length, 1);
  });
  test('reports the line, and only a masked hint of the term', () => {
    const hits = termHits('one\ntwo\nthree zorblax', compiled.all);
    assert.deepEqual(hits, [{ line: 3, hint: 'zo…(7)' }]);
    assert.doesNotMatch(JSON.stringify(hits), /zorblax/i);
  });
});

describe('builtinHits()', () => {
  // Synthetic values: the patterns' shapes, matching no real note.
  const tag = ['R', '00'].join('');
  const marker = ['{', 'confirm', ' X}'].join('');
  test('finds reference tags from private notes and confirmation markers', () => {
    const hits = builtinHits(`a line\nsee ${tag} here\nand ${marker}`);
    assert.deepEqual(hits.map((h: { line: number }) => h.line), [2, 3]);
  });
  test('ignores a tag inside a longer word, lower case, and SVG path data', () => {
    assert.deepEqual(builtinHits(`X${tag} ${tag.toLowerCase()} <path d="M0 0 ${['Q', '00'].join('')} 4 8"/>`), []);
  });
});

describe('visibleText()', () => {
  test('keeps text, spoken attributes and JSON-LD; drops markup, scripts and styles', () => {
    const html = '<p class="flarn">Hello <img alt="flarn photo"></p><style>.flarn{}</style><script>var flarn</script>'
      + '<script type="application/ld+json">{"knowsAbout":["flarn"]}</script>';
    const text = visibleText(html);
    assert.equal(hints(text, 'copy').length, 2, text);
    assert.match(text, /Hello/);
  });
  test('decodes entities', () => {
    assert.match(visibleText('<p>A &amp; B &#x2014; C</p>'), /A & B — C/);
  });
});

describe('isInside()', () => {
  test('a path under the root is inside; a sibling folder is not', () => {
    assert.ok(isInside('/repo', '/repo/x/list.txt'));
    assert.ok(isInside('/repo', '/repo'));
    assert.ok(!isInside('/repo', '/repo-private/list.txt'));
    assert.ok(!isInside('/repo', '/elsewhere/list.txt'));
  });
});

describe('linkedRepos() and commitHits() (--repos)', () => {
  test('finds the owner’s repositories a page links to, once each', () => {
    const html = '<a href="https://github.com/Someone/alpha">a</a> https://github.com/someone/Alpha.git '
      + 'https://github.com/Someone?tab=repositories https://github.com/other/beta https://github.com/Someone/beta-2/releases';
    assert.deepEqual(linkedRepos(html, 'Someone'), ['alpha', 'beta-2']);
  });
  test('masks a term in an author, a committer or a message, and says where', () => {
    const hits = commitHits([{
      repo: 'alpha', sha: 'abcdef1234',
      author: { name: 'A', email: 'a@zorblax.example' },
      committer: { name: 'A', email: 'a@users.noreply.github.com' },
      message: 'fix the vex-mod path',
    }], compiled.all);
    assert.deepEqual(hits, [
      { where: 'repo alpha commit abcdef1 author', hint: mask('zorblax') },
      { where: 'repo alpha commit abcdef1 message', hint: mask('vex mod') },
    ]);
  });
  test('--repos needs an account name and the denylist (exit 2, before any request)', async () => {
    assert.equal(await main(['--repos', 'bad/name'], {}), 2);
    assert.equal(await main(['--repos', 'Someone'], {}), 2);
  });
});

describe('main()', () => {
  test('refuses a denylist inside the repository', async () => {
    assert.equal(await main(['--denylist', 'package.json'], {}), 2);
  });
  test('passes on this repository with a list of made-up terms kept outside it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'term-guard-'));
    try {
      const file = join(dir, 'list.txt');
      writeFileSync(file, `${['zorblaxian', 'quibfactor'].join('-')}\n`);
      assert.equal(await main(['--denylist', file], {}), 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  test('rejects an empty list and a missing file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'term-guard-'));
    try {
      const file = join(dir, 'empty.txt');
      writeFileSync(file, '# nothing\n');
      assert.equal(await main(['--denylist', file], {}), 2);
      assert.equal(await main(['--denylist', join(dir, 'missing.txt')], {}), 2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
