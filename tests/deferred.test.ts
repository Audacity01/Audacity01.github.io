/**
 * Unit tests for src/scripts/core/deferred-policy.ts, the scheduling of the deferred-block release
 * (core/deferred.ts, docs/DESIGN_SPEC.md §8). Pure decisions, no DOM.
 * Run with `npm test` (node --test, native type stripping).
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  COMPILE_POLL, COMPILE_WAIT_MAX, IDLE_TIMEOUT, compiling, nextWait, type MastState, type Wait,
} from '../src/scripts/core/deferred-policy.ts';

const home = (over: Partial<MastState> = {}): MastState => ({ masthead: true, compile: true, done: false, ...over });
/** A page without a masthead (case study, 404): the head script still sets mast-compile, nothing sets mast-done. */
const sub = (over: Partial<MastState> = {}): MastState => ({ masthead: false, compile: true, done: false, ...over });

describe('compiling()', () => {
  test('the home masthead compiles between mast-compile and mast-done', () => {
    assert.equal(compiling(home(), 0), true);
    assert.equal(compiling(home({ done: true }), 0), false);
  });
  test('mast-skip (no mast-compile) never compiles', () => {
    assert.equal(compiling(home({ compile: false }), 0), false);
  });
  test('a page without a masthead never compiles, whatever its classes say (r2-24)', () => {
    assert.equal(compiling(sub(), 0), false);
    assert.equal(compiling(sub(), 10_000), false);
  });
  test('the compile counts for at most COMPILE_WAIT_MAX of waiting', () => {
    assert.equal(compiling(home(), COMPILE_WAIT_MAX - 1), true);
    assert.equal(compiling(home(), COMPILE_WAIT_MAX), false);
    assert.equal(compiling(home(), 60_000), false);
  });
});

describe('nextWait() with requestIdleCallback', () => {
  const wait = (state: MastState, waited = 0) => nextWait({ idleCallback: true, state, waited });
  test('during the compile: genuine idle time only (no timeout)', () => {
    assert.deepEqual(wait(home()), { kind: 'idle' });
  });
  test('after mast-done, after mast-skip and on pages without a masthead: idle with IDLE_TIMEOUT', () => {
    const expected: Wait = { kind: 'idle', timeout: IDLE_TIMEOUT };
    assert.deepEqual(wait(home({ done: true })), expected);
    assert.deepEqual(wait(home({ compile: false })), expected);
    assert.deepEqual(wait(sub()), expected);
  });
  test('past the cap the timeout comes back even without mast-done', () => {
    assert.deepEqual(wait(home(), COMPILE_WAIT_MAX), { kind: 'idle', timeout: IDLE_TIMEOUT });
  });
});

describe('nextWait() without requestIdleCallback (Safari)', () => {
  const wait = (state: MastState, waited = 0) => nextWait({ idleCallback: false, state, waited });
  test('a page without a masthead releases at once: no polling on mast-compile alone (r2-24)', () => {
    assert.deepEqual(wait(sub()), { kind: 'task' });
    assert.deepEqual(wait(sub({ compile: false })), { kind: 'task' });
  });
  test('the home page polls while the masthead compiles, then releases', () => {
    assert.deepEqual(wait(home()), { kind: 'poll', ms: COMPILE_POLL });
    assert.deepEqual(wait(home({ done: true })), { kind: 'task' });
    assert.deepEqual(wait(home({ compile: false })), { kind: 'task' });
  });
  test('the last poll lands on the cap, and the next decision releases', () => {
    assert.deepEqual(wait(home(), COMPILE_WAIT_MAX - 30), { kind: 'poll', ms: 30 });
    assert.deepEqual(wait(home(), COMPILE_WAIT_MAX), { kind: 'task' });
  });
  test('a masthead that never reports mast-done is released after at most COMPILE_WAIT_MAX + one poll', () => {
    // Simulate the poll loop on a clock: every poll advances time by its delay (plus a little timer slack).
    let waited = 0;
    let polls = 0;
    for (let w = wait(home(), waited); w.kind === 'poll'; w = wait(home(), waited)) {
      waited += w.ms + 4;
      polls += 1;
      assert.ok(polls < 1000, 'the poll loop must end');
    }
    assert.ok(waited >= COMPILE_WAIT_MAX && waited <= COMPILE_WAIT_MAX + COMPILE_POLL + 4, `released after ${waited} ms`);
  });
});
