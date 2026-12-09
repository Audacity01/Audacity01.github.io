/**
 * Unit tests for scripts/lib/publish-guard.mjs: which e-mail addresses may be published with the repository and the
 * site (docs/DEPLOY.md, "Before the first push"). Run with `npm test`.
 *
 * This file is published too, so it holds no address the guard refuses: every refused one is assembled at run time
 * (`mail()`), and the literal ones are allowed (the contact address, noreply, reserved example domains).
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { profile } from '../src/data/profile.ts';
import { allowedSet, disallowedIn, isAllowed, isBinary } from '../scripts/lib/publish-guard.mjs';

const allowed = allowedSet(profile.email);
/** An address assembled at run time, so this source never contains it. */
const mail = (local: string, domain: string) => [local, domain].join('@');
const work = mail('first.last', 'corp-mail.io');
const old = mail('old.name', 'mail.co.uk');

describe('isAllowed()', () => {
  test('the contact address, in any case', () => {
    assert.ok(isAllowed(profile.email, allowed));
    assert.ok(isAllowed(profile.email.toUpperCase(), allowed));
  });
  test("GitHub's noreply addresses and the Co-Authored-By trailer's address", () => {
    assert.ok(isAllowed('12345678+Audacity01@users.noreply.github.com', allowed));
    assert.ok(isAllowed('Audacity01@users.noreply.github.com', allowed));
    assert.ok(isAllowed('noreply@anthropic.com', allowed));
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
    const text = `email: '${profile.email}'\nmailto:${old} and again ${old}\nCo-Authored-By: Claude <noreply@anthropic.com>\n`;
    assert.deepEqual(disallowedIn(text, allowed), [old]);
  });
  test('finds addresses inside JSON, attributes and URLs', () => {
    assert.deepEqual(disallowedIn(`{"email":"mailto:${old}"}`, allowed), [old]);
    assert.deepEqual(disallowedIn(`<a href="mailto:${work}">`, allowed), [work]);
  });
  test('strings that are no address (a domain without a dot) are not matched', () => {
    assert.deepEqual(disallowedIn('icon@2x and a@b and user@localhost', allowed), []);
  });
});

describe('isBinary()', () => {
  test('a NUL in the first 8000 bytes, as git decides', () => {
    assert.ok(isBinary(Buffer.from([0x77, 0x4f, 0x46, 0x32, 0x00, 0x01])));
    assert.ok(!isBinary(Buffer.from('plain text, no NUL')));
    assert.ok(!isBinary(Buffer.concat([Buffer.alloc(8000, 0x61), Buffer.from([0])])));
  });
});
