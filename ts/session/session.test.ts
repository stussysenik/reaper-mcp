import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  say,
  replay,
  verifyChain,
  branchAt,
  transcript,
  fold,
} from './session.ts';
import { makeStep } from './step.ts';
import { executeProse } from '../intent/execute.ts';

const exec = (prose: string): ReturnType<typeof executeProse> => executeProse(prose);

test('session starts empty', () => {
  const s = createSession();
  assert.equal(s.state.stepCount, 0);
  assert.equal(s.state.head, null);
  assert.equal(verifyChain(s), -1);
});

test('say appends an immutable, hashed step and grows the ledger', () => {
  const s = say(createSession(), 'generate 2 bar C ionian seed 1', exec);
  assert.equal(s.state.stepCount, 1);
  assert.equal(s.state.ledger.length, 1);
  assert.equal(s.state.head, s.state.ledger[0]!.hash);
  assert.equal(s.state.ledger[0]!.parent, null);
  assert.equal(s.state.okCount, 1);
  assert.equal(verifyChain(s), -1);
});

test('say never mutates the input session (append-only)', () => {
  const s0 = createSession();
  const s1 = say(s0, 'generate 2 bar C ionian seed 1', exec);
  assert.equal(s0.state.stepCount, 0, 'original untouched');
  assert.equal(s1.state.stepCount, 1);
  assert.notEqual(s0.state.head, s1.state.head);
});

test('ledger links form a hash chain (parent = prev.hash)', () => {
  let s = createSession();
  s = say(s, 'generate 2 bar C ionian seed 1', exec);
  s = say(s, 'show D dorian scale', exec);
  s = say(s, 'make 4 bar F# dorian dense seed 5', exec);
  const a = s.state.ledger[0]!;
  const b = s.state.ledger[1]!;
  const c = s.state.ledger[2]!;
  assert.equal(a.parent, null);
  assert.equal(b.parent, a.hash);
  assert.equal(c.parent, b.hash);
  assert.equal(verifyChain(s), -1);
});

test('refusals are recorded as steps and count as errors', () => {
  const s = say(createSession(), '   ', exec);
  assert.equal(s.state.stepCount, 1);
  assert.equal(s.state.errorCount, 1);
  assert.equal(s.state.okCount, 0);
  assert.equal(s.state.ledger[0]!.result.ok, false);
  assert.equal(s.state.ledger[0]!.intent, null);
  assert.equal(verifyChain(s), -1);
});

test('replay(ledger) reproduces byte-identical state (deterministic replay)', () => {
  let s = createSession();
  for (const p of ['generate 2 bar C ionian seed 1', 'show D dorian scale', 'run a 2 octave Bb blues scale in sixteenths']) {
    s = say(s, p, exec);
  }
  const replayed = replay(s);
  assert.deepEqual(replayed, s.state);
  assert.equal(replayed.head, s.state.head);
});

test('fold from scratch equals incremental fold', () => {
  let s = createSession();
  s = say(s, 'generate 2 bar C ionian seed 1', exec);
  s = say(s, 'show D dorian scale', exec);
  const rebuilt = fold(s.state.ledger);
  assert.deepEqual(rebuilt, s.state);
});

test('a tampered ledger fails verifyChain at the break', () => {
  let s = createSession();
  s = say(s, 'generate 2 bar C ionian seed 1', exec);
  s = say(s, 'show D dorian scale', exec);
  // Tamper: rewrite step 0's prose in-place (bypassing immutability via a cast).
  const ledger = s.state.ledger as Array<ReturnType<typeof makeStep>>;
  const tampered = makeStep(
    ledger[0]!.seq,
    ledger[0]!.parent,
    'TAMPERED',
    ledger[0]!.intent,
    ledger[0]!.result,
  );
  const fake = fold([tampered, ledger[1]!]); // step1.parent still points to original hash
  // Build a session object around the tampered ledger to test verifyChain.
  const tamperedSession = { state: { ...s.state, ledger: [tampered, ledger[1]!], head: fake.head } };
  assert.equal(verifyChain(tamperedSession), 1);
});

test('branchAt forks history deterministically', () => {
  let s = createSession();
  s = say(s, 'generate 2 bar C ionian seed 1', exec);
  s = say(s, 'show D dorian scale', exec);
  s = say(s, 'make 4 bar F# dorian dense seed 5', exec);
  const branch = branchAt(s, 2);
  assert.equal(branch.state.stepCount, 2);
  assert.equal(branch.state.ledger.length, 2);
  assert.equal(branch.state.head, s.state.ledger[1]!.hash);
  assert.equal(verifyChain(branch), -1);
  // branch is independent: appending to it does not affect the original.
  const extended = say(branch, 'show C ionian scale', exec);
  assert.equal(extended.state.stepCount, 3);
  assert.equal(s.state.stepCount, 3); // original unchanged in count, different head
  assert.notEqual(extended.state.head, s.state.head);
});

test('transcript is a flat, serializable view for the UI', () => {
  let s = createSession();
  s = say(s, 'generate 2 bar C ionian seed 1', exec);
  s = say(s, '   ', exec);
  const t = transcript(s);
  assert.equal(t.length, 2);
  assert.equal(t[0]!.operation, 'generate');
  assert.equal(t[0]!.ok, true);
  assert.equal(t[1]!.ok, false);
  assert.equal(t[1]!.operation, null);
  assert.deepEqual(t, JSON.parse(JSON.stringify(t)), 'fully JSON-serializable');
});

test('session is deterministic: same utterances → identical ledger + head', () => {
  const utterances = ['generate 2 bar C ionian seed 1', 'show D dorian scale', 'make 4 bar F# dorian dense seed 5'];
  const build = () => utterances.reduce((acc, p) => say(acc, p, exec), createSession());
  assert.deepEqual(build().state, build().state);
  assert.equal(build().state.head, build().state.head);
});
