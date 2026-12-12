/**
 * Unit tests for scripts/lib/publish-guard.mjs: which e-mail addresses may be published with the repository and the
 * site, and which commit messages may not be (docs/DEPLOY.md, "The commit identity"). Run with `npm test`.
 *
 * This file is published too, so it holds no address the guard refuses: every refused one is assembled at run time
 * (`mail()`), and the literal ones are allowed (the contact address, noreply, reserved example domains). The end-to-end
 * tests write their commits into a temporary object directory (GIT_OBJECT_DIRECTORY, with this repository's objects
 * as an alternate), so they leave no object, ref or file behind in the repository.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { profile } from '../src/data/profile.ts';
import { allowedSet, attributionIn, disallowedIn, isAllowed, isBinary, isLegacyMention } from '../scripts/lib/publish-guard.mjs';

const allowed = allowedSet(profile.email);
/** An address assembled at run time, so this source never contains it. */
const mail = (local: string, domain: string) => [local, domain].join('@');
const work = mail('first.last', 'corp-mail.io');
const old = mail('old.name', 'mail.co.uk');
/** Anthropic's noreply address, which the guard allowed as a commit trailer's until 2026-12-12. */
const assistant = mail('noreply', ['anthropic', 'com'].join('.'));
/** A blob of tests/publish-guard.test.ts published before that day (scripts/lib/publish-guard.mjs LEGACY_BLOBS). */
const LEGACY_TEST_BLOB = '4d7f4b675815d047fa3621b7ba2099003ec1d008';

describe('isAllowed()', () => {
  test('the contact address, in any case', () => {
    assert.ok(isAllowed(profile.email, allowed));
    assert.ok(isAllowed(profile.email.toUpperCase(), allowed));
  });
  test("GitHub's noreply addresses", () => {
    assert.ok(isAllowed('12345678+Audacity01@users.noreply.github.com', allowed));
    assert.ok(isAllowed('Audacity01@users.noreply.github.com', allowed));
  });
  test("Anthropic's noreply address is no longer allowed (an AI assistant is never credited)", () => {
    assert.ok(!isAllowed(assistant, allowed));
    assert.ok(!isAllowed(assistant.toUpperCase(), allowed));
  });
  test('addresses at domains reserved for examples (RFC 2606, RFC 6761)', () => {
    for (const a of ['someone@example.com', 'a@mail.example.org', 'b@example.net', 'c@corp.example', 'd@x.test', 'e@x.invalid']) {
      assert.ok(isAllowed(a, allowed), a);
    }
  });
  test('any other address, a work domain or another personal one, is refused', () => {
    assert.ok(!isAllowed(work, allowed));
    assert.ok(!isAllowed(old, allowed));
    assert.ok(!isAllowed(mail('someone', 'example.com.evil.io'), allowed));
    assert.ok(!isAllowed(mail('users.noreply.github.com', 'corp-mail.io'), allowed));
  });
  test('PUBLISH_ALLOWED_EMAILS adds addresses (comma-separated, trimmed, any case)', () => {
    const extra = allowedSet(profile.email, ` ${work}, ${old.toUpperCase()} ,`);
    assert.ok(isAllowed(work, extra) && isAllowed(old, extra));
    assert.ok(!isAllowed(mail('third', 'corp-mail.io'), extra));
  });
});

describe('disallowedIn()', () => {
  test('lists each refused address once, never the allowed ones', () => {
    const text = `email: '${profile.email}'\nmailto:${old} and again ${old}\nAuthor: someone@example.com\n`;
    assert.deepEqual(disallowedIn(text, allowed), [old]);
  });
  test("a co-author trailer's Anthropic address is refused like any other", () => {
    assert.deepEqual(disallowedIn(`fix: a thing\n\nCo-Authored-By: Claude <${assistant}>\n`, allowed), [assistant]);
  });
  test('finds addresses inside JSON, attributes and URLs', () => {
    assert.deepEqual(disallowedIn(`{"email":"mailto:${old}"}`, allowed), [old]);
    assert.deepEqual(disallowedIn(`<a href="mailto:${work}">`, allowed), [work]);
  });
  test('strings that are no address (a domain without a dot) are not matched', () => {
    assert.deepEqual(disallowedIn('icon@2x and a@b and user@localhost', allowed), []);
  });
});

describe('isLegacyMention()', () => {
  test('tolerates the address at anthropic.com only inside a blob published before the rule', () => {
    assert.ok(isLegacyMention(assistant, LEGACY_TEST_BLOB));
    assert.ok(!isLegacyMention(assistant, '0123456789abcdef0123456789abcdef01234567'));
    assert.ok(!isLegacyMention(old, LEGACY_TEST_BLOB));
  });
});

describe('attributionIn()', () => {
  test('finds a Co-Authored-By trailer that names Claude or Anthropic, in any case and spacing', () => {
    const lines = [
      `Co-Authored-By: Claude Opus 5.5 <${assistant}>`,
      'co-authored-by:   claude <someone@example.com>',
      `Co-authored-by: Someone <${assistant}>`,
    ];
    assert.deepEqual(attributionIn(['feat: add the code page', '', 'Body text.', '', ...lines].join('\n')), lines);
  });
  test('finds the "Generated with Claude Code" footer, plain or as a Markdown link, with CRLF line ends', () => {
    const footer = 'Generated with [Claude Code](https://claude.com/claude-code)';
    assert.deepEqual(attributionIn(`fix: x\r\n\r\n${footer}\r\n`), [footer]);
    assert.deepEqual(attributionIn(`fix: x\n\n\u{1F916} ${footer}`), [`\u{1F916} ${footer}`]);
    assert.deepEqual(attributionIn('  Generated with Claude Code'), ['Generated with Claude Code']);
  });
  test('leaves human co-authors and ordinary mentions alone', () => {
    assert.deepEqual(attributionIn('feat: x\n\nCo-Authored-By: Vaibhav Joshi <12345678+Audacity01@users.noreply.github.com>'), []);
    assert.deepEqual(attributionIn('docs: explain why the guard refuses Claude co-author lines'), []);
    assert.deepEqual(attributionIn('feat: x\n\nIt refuses a Co-Authored-By line, or the "Generated with Claude Code" footer,\nin any message.'), []);
    assert.deepEqual(attributionIn('Co-Authored-By: Claudette Smith <claudette@example.com>'), []);
    assert.deepEqual(attributionIn(''), []);
    assert.deepEqual(attributionIn(undefined), []);
  });
});

describe('isBinary()', () => {
  test('a NUL in the first 8000 bytes, as git decides', () => {
    assert.ok(isBinary(Buffer.from([0x77, 0x4f, 0x46, 0x32, 0x00, 0x01])));
    assert.ok(!isBinary(Buffer.from('plain text, no NUL')));
    assert.ok(!isBinary(Buffer.concat([Buffer.alloc(8000, 0x61), Buffer.from([0])])));
  });
});

/**
 * End to end: the guard run on commits that exist only in a temporary object directory, children of HEAD, so it
 * checks only what they add (`<sha> ^HEAD`, as the pre-push hook does). The identities are at a reserved example
 * domain, so the e-mail check passes and only the message or the added file can fail.
 */
describe('publish-guard.mjs on a commit (deploy.sh and the pre-push hook)', () => {
  const ROOT = fileURLToPath(new URL('..', import.meta.url));
  const GUARD = join(ROOT, 'scripts', 'lib', 'publish-guard.mjs');
  const objects = resolve(ROOT, spawnSync('git', ['rev-parse', '--git-path', 'objects'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim());
  const scratch = mkdtempSync(join(tmpdir(), 'publish-guard-'));
  after(() => rmSync(scratch, { recursive: true, force: true }));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_OBJECT_DIRECTORY: scratch,
    GIT_ALTERNATE_OBJECT_DIRECTORIES: objects,
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
  };
  const git = (args: string[], input?: string) => {
    const r = spawnSync('git', args, { cwd: ROOT, env, input, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  /** A child of HEAD with HEAD's tree (or `tree`) and this message, written to the scratch object directory only. */
  const commit = (message: string, tree = git(['rev-parse', 'HEAD^{tree}'])) => git(['commit-tree', tree, '-p', 'HEAD', '-F', '-'], message);
  const guard = (sha: string) => spawnSync(process.execPath, [GUARD, sha, '^HEAD', '--no-identity'], { cwd: ROOT, env, encoding: 'utf8' });

  test('a clean message passes', () => {
    const r = guard(commit('docs: a clean message\n'));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /publish-guard: OK \(1 commit/);
  });
  test('a Claude co-author trailer is refused, naming the commit and the line', () => {
    const sha = commit(`feat: something\n\nCo-Authored-By: Claude <${assistant}>\n`);
    const r = guard(sha);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /credit an AI assistant/);
    assert.ok(r.stderr.includes(`message of ${sha.slice(0, 7)}`), r.stderr);
    assert.ok(r.stderr.includes('Co-Authored-By: Claude'), r.stderr);
  });
  test('a co-author line naming Claude at another address is refused too', () => {
    assert.equal(guard(commit('fix: x\n\nCo-authored-by: Claude <bot@example.com>\n')).status, 1);
  });
  test('a new file that names the Anthropic address is refused (it is no longer allow-listed)', () => {
    const blob = git(['hash-object', '-w', '--stdin'], `contact: ${assistant}\n`);
    const tree = git(['mktree'], `100644 blob ${blob}\tnote.txt\n`);
    const r = guard(commit('docs: a note\n', tree));
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes(assistant) && r.stderr.includes('note.txt'), r.stderr);
  });
});
