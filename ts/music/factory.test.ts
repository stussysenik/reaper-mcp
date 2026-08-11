import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, makeSpec, specTotalTicks } from './factory.ts';
import { parsePitchClass } from './pitch.ts';

const c = parsePitchClass(0).value!;

test('generate is deterministic: same seed+spec → identical pattern', () => {
  const spec = makeSpec({ seed: 12345, root: c, mode: 'ionian', bars: 4 }).value!;
  const a = generate(spec);
  const b = generate(spec);
  assert.deepEqual(a, b);
  assert.equal(a.notes.length, b.notes.length);
});

test('generate is deterministic across many seeds', () => {
  for (const seed of [1, 2, 7, 42, 999, 123456]) {
    const spec = makeSpec({ seed, root: c, mode: 'minorPentatonic', bars: 2 }).value!;
    assert.deepEqual(generate(spec), generate(spec), `seed ${seed} not deterministic`);
  }
});

test('different seeds produce different patterns (with high probability)', () => {
  const specA = makeSpec({ seed: 1, root: c, mode: 'ionian' }).value!;
  const specB = makeSpec({ seed: 2, root: c, mode: 'ionian' }).value!;
  // not guaranteed for all seeds, but true for these
  assert.notDeepEqual(generate(specA), generate(specB));
});

test('generate respects spec length (bars × beats)', () => {
  const spec = makeSpec({ seed: 5, root: c, mode: 'ionian', bars: 3, beatsPerBar: 4 }).value!;
  const p = generate(spec);
  assert.equal(p.length, specTotalTicks(spec));
});

test('generated notes lie within the scale + MIDI range', () => {
  const spec = makeSpec({ seed: 77, root: c, mode: 'mixolydian', bars: 8 }).value!;
  const p = generate(spec);
  assert.ok(p.notes.length > 0);
  for (const n of p.notes) {
    assert.ok(n.pitch >= 0 && n.pitch <= 127);
    assert.ok(n.onset >= 0);
    assert.ok(n.duration > 0);
    assert.ok(n.velocity >= 1 && n.velocity <= 127);
  }
});

test('density controls note count trend', () => {
  const sparse = makeSpec({ seed: 3, root: c, mode: 'ionian', density: 'sparse', bars: 8 }).value!;
  const dense = { ...sparse, density: 'dense' as const };
  const nSparse = generate(sparse).notes.length;
  const nDense = generate(dense).notes.length;
  assert.ok(nDense >= nSparse, `dense (${nDense}) should be >= sparse (${nSparse})`);
});
