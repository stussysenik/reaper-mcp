import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePattern } from './note.ts';
import { quantize, merge, concat, reverse, invert, repeat } from './transform.ts';
import { parseMidiNote, parsePitchClass } from './pitch.ts';
import { QUARTER_TICKS, EIGHTH_TICKS } from './duration.ts';

const c4 = parseMidiNote(60).value!;
const e4 = parseMidiNote(64).value!;
const g4 = parseMidiNote(67).value!;

function note(pitch: any, onset: number, duration: number) {
  return { pitch, duration: duration as any, onset: onset as any, velocity: 100 };
}

test('quantize preserves note count', () => {
  const p = parsePattern([note(c4, 0, QUARTER_TICKS), note(e4, 50, QUARTER_TICKS), note(g4, 96, QUARTER_TICKS)]).value!;
  const q = quantize(p, EIGHTH_TICKS as any).value!;
  assert.equal(q.notes.length, p.notes.length);
  // every onset is a multiple of the grid
  for (const n of q.notes) assert.equal(n.onset % EIGHTH_TICKS, 0);
});

test('merge preserves total note count', () => {
  const a = parsePattern([note(c4, 0, QUARTER_TICKS)]).value!;
  const b = parsePattern([note(e4, 0, QUARTER_TICKS)]).value!;
  const m = merge(a, b).value!;
  assert.equal(m.notes.length, 2);
});

test('concat places b after a', () => {
  const a = parsePattern([note(c4, 0, QUARTER_TICKS)]).value!;
  const b = parsePattern([note(e4, 0, QUARTER_TICKS)]).value!;
  const c = concat(a, b).value!;
  assert.equal(c.notes.length, 2);
  assert.equal(c.length, QUARTER_TICKS * 2);
});

test('reverse mirrors onsets within length', () => {
  const p = parsePattern([note(c4, 0, QUARTER_TICKS), note(g4, QUARTER_TICKS, QUARTER_TICKS)]).value!;
  const r = reverse(p).value!;
  assert.equal(r.notes.length, 2);
  // original first note c4 (onset 0, end quarter) -> reversed onset = length - end = quarter
  const cNote = r.notes.find((n) => n.pitch === c4)!;
  assert.equal(cNote.onset, QUARTER_TICKS);
  // original last note g4 (onset quarter, end half) -> reversed onset = 0
  const gNote = r.notes.find((n) => n.pitch === g4)!;
  assert.equal(gNote.onset, 0);
});

test('invert around pivot reflects pitches', () => {
  const p = parsePattern([note(c4, 0, QUARTER_TICKS), note(g4, QUARTER_TICKS, QUARTER_TICKS)]).value!;
  const i = invert(p, e4).value!;
  // c4 (60) inverted around e4 (64): 64 + (64-60) = 68
  assert.equal(i.notes[0]!.pitch, 68);
  // g4 (67) inverted around e4 (64): 64 - (67-64) = 61
  assert.equal(i.notes[1]!.pitch, 61);
});

test('invert refuses out-of-range result', () => {
  const high = parseMidiNote(126).value!;
  const p = parsePattern([note(high, 0, QUARTER_TICKS)]).value!;
  assert.equal(invert(p, c4).ok, false);
});

test('repeat multiplies note count', () => {
  const p = parsePattern([note(c4, 0, QUARTER_TICKS)]).value!;
  const r = repeat(p, 4).value!;
  assert.equal(r.notes.length, 4);
});
