import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseScale, scalePitchClasses, transposeScale, scaleDegree, mode, MODES } from './scale.ts';
import { parsePitchClass } from './pitch.ts';

const c = parsePitchClass(0).value!;

test('parseScale accepts a valid major scale (sums to 12)', () => {
  const s = parseScale({ root: c, intervals: [2, 2, 1, 2, 2, 2, 1] as any });
  assert.equal(s.ok, true);
});

test('parseScale refuses intervals that do not sum to 12', () => {
  const bad = parseScale({ root: c, intervals: [2, 2, 2, 2, 2, 2] as any }); // sum 12
  assert.equal(bad.ok, true);
  const reallyBad = parseScale({ root: c, intervals: [2, 2, 2, 2, 2] as any }); // sum 10
  assert.equal(reallyBad.ok, false);
});

test('parseScale refuses empty intervals', () => {
  assert.equal(parseScale({ root: c, intervals: [] }).ok, false);
});

test('scalePitchClasses includes the octave', () => {
  const s = mode(c, 'ionian').value!;
  const classes = scalePitchClasses(s);
  assert.equal(classes.length, 8); // 7 degrees + octave
  assert.equal(classes[0], 0);
  assert.equal(classes[7], 0); // octave
});

test('transposeScale preserves interval sum invariant', () => {
  const s = mode(c, 'ionian').value!;
  const d = parsePitchClass(2).value!;
  const transposed = transposeScale(s, d);
  // invariant: intervals still sum to 12
  const sum = transposed.intervals.reduce((a, b) => a + b, 0);
  assert.equal(sum, 12);
  assert.equal(transposed.root, 2);
  // and it re-parses successfully
  assert.equal(parseScale(transposed).ok, true);
});

test('every built-in mode sums to 12', () => {
  for (const name of Object.keys(MODES) as (keyof typeof MODES)[]) {
    const s = mode(c, name);
    assert.equal(s.ok, true, `mode ${name} should parse`);
    const sum = s.value!.intervals.reduce((a, b) => a + b, 0);
    assert.equal(sum, 12, `mode ${name} intervals should sum to 12`);
  }
});

test('scaleDegree wraps correctly', () => {
  const s = mode(c, 'ionian').value!;
  assert.equal(scaleDegree(s, 0), 0); // C
  assert.equal(scaleDegree(s, 1), 2); // D
  assert.equal(scaleDegree(s, 7), 0); // wraps to octave
});
