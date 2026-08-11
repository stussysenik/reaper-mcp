import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rng, seedFromInt, nextU32, seedFromString } from './prng.ts';

test('same seed produces identical stream', () => {
  const a = new Rng(42);
  const b = new Rng(42);
  for (let i = 0; i < 1000; i++) {
    assert.equal(a.nextU32(), b.nextU32());
  }
});

test('different seeds produce different streams', () => {
  const a = new Rng(1);
  const b = new Rng(2);
  assert.notEqual(a.nextU32(), b.nextU32());
});

test('nextU32 is deterministic (pure function of state)', () => {
  const s0 = seedFromInt(99);
  const r1 = nextU32(s0);
  const r2 = nextU32(s0);
  assert.equal(r1.value, r2.value);
  assert.deepEqual(r1.state, r2.state);
});

test('nextFloat is in [0, 1)', () => {
  const rng = new Rng(7);
  for (let i = 0; i < 1000; i++) {
    const f = rng.nextFloat();
    assert.ok(f >= 0 && f < 1);
  }
});

test('nextInt is in [0, max)', () => {
  const rng = new Rng(7);
  for (let i = 0; i < 1000; i++) {
    const v = rng.nextInt(13);
    assert.ok(v >= 0 && v < 13);
    assert.equal(v % 1, 0);
  }
});

test('string seed is deterministic', () => {
  const a = new Rng('hello-world');
  const b = new Rng('hello-world');
  for (let i = 0; i < 100; i++) assert.equal(a.nextU32(), b.nextU32());
});

test('pick always returns an element from the array', () => {
  const rng = new Rng(3);
  const arr = [10, 20, 30, 40];
  for (let i = 0; i < 100; i++) {
    assert.ok(arr.includes(rng.pick(arr)));
  }
});
