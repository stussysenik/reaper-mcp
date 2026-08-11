import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempoRamp, compareTake, scaleRun, recallDrill } from './drill.ts';
import { makeSpec } from '../music/factory.ts';
import { parseScale } from '../music/scale.ts';
import { parsePitchClass, parseMidiNote } from '../music/pitch.ts';
import { EIGHTH_TICKS, type Duration } from '../music/duration.ts';

const c = parsePitchClass(0).value!;
const spec = makeSpec({ seed: 42, root: c, mode: 'ionian', bars: 2 }).value!;

test('tempoRamp produces steps from bpmStart to bpmEnd', () => {
  const ramp = tempoRamp(spec, 5, 80, 160);
  assert.equal(ramp.length, 5);
  assert.equal(ramp[0]!.tempoBpm, 80);
  assert.equal(ramp[4]!.tempoBpm, 160);
});

test('tempoRamp is deterministic for a fixed spec', () => {
  const a = tempoRamp(spec, 4, 60, 120);
  const b = tempoRamp(spec, 4, 60, 120);
  assert.deepEqual(a, b);
});

test('compareTake: identical patterns score 1.0', () => {
  const r = recallDrill(spec);
  const res = compareTake(r.target, r.target);
  assert.equal(res.pitchAccuracy, 1);
  assert.equal(res.notesMatched, res.totalTarget);
});

test('compareTake: empty take scores 0', () => {
  const r = recallDrill(spec);
  const empty = { notes: [] as any, length: r.target.length };
  const res = compareTake(r.target, empty);
  assert.equal(res.pitchAccuracy, 0);
});

test('scaleRun produces ascending notes', () => {
  const scale = parseScale({ root: c, intervals: [2, 2, 1, 2, 2, 2, 1] as any }).value!;
  const c4 = parseMidiNote(60).value!;
  const run = scaleRun(scale, c4, 2, EIGHTH_TICKS as Duration);
  assert.ok(run.notes.length >= 14); // 7 degrees × 2 octaves
  // ascending
  for (let i = 1; i < run.notes.length; i++) {
    assert.ok(run.notes[i]!.pitch >= run.notes[i - 1]!.pitch);
  }
});
