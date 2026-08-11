import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePitchClass,
  parseMidiNote,
  parseInterval,
  pitchClassOf,
  octaveOf,
  midiNote,
  transposePitchClass,
  transposeMidiNote,
  intervalBetween,
  MAX_PITCH_CLASS,
  MAX_INTERVAL,
  MAX_MIDI_NOTE,
} from './pitch.ts';

test('parsePitchClass accepts 0–11', () => {
  for (let i = 0; i <= MAX_PITCH_CLASS; i++) {
    assert.equal(parsePitchClass(i).ok, true);
  }
});

test('parsePitchClass refuses out-of-range and non-integer', () => {
  assert.equal(parsePitchClass(-1).ok, false);
  assert.equal(parsePitchClass(12).ok, false);
  assert.equal(parsePitchClass(128).ok, false);
  assert.equal(parsePitchClass(1.5).ok, false);
});

test('parseMidiNote accepts 0–127', () => {
  assert.equal(parseMidiNote(0).ok, true);
  assert.equal(parseMidiNote(127).ok, true);
  assert.equal(parseMidiNote(60).ok, true);
});

test('parseMidiNote refuses out-of-range', () => {
  assert.equal(parseMidiNote(-1).ok, false);
  assert.equal(parseMidiNote(128).ok, false);
});

test('parseInterval accepts 0–11', () => {
  for (let i = 0; i <= MAX_INTERVAL; i++) assert.equal(parseInterval(i).ok, true);
  assert.equal(parseInterval(12).ok, false);
});

test('pitchClassOf and octaveOf are consistent', () => {
  // MIDI 60 = C4
  const n = parseMidiNote(60).value!;
  assert.equal(pitchClassOf(n), 0);
  assert.equal(octaveOf(n), 4);
});

test('midiNote round-trips pitchClass + octave', () => {
  const n = midiNote(0 as any, 4);
  assert.equal(n.ok, true);
  assert.equal(n.value!, 60);
});

test('transposePitchClass wraps within octave', () => {
  // B (11) + 2 = C# (1)
  const b = parsePitchClass(11).value!;
  const two = parseInterval(2).value!;
  assert.equal(transposePitchClass(b, two), 1);
});

test('transposeMidiNote refuses out-of-range result', () => {
  const high = parseMidiNote(126).value!;
  assert.equal(transposeMidiNote(high, 2).ok, false);
  assert.equal(transposeMidiNote(high, 1).ok, true);
});

test('intervalBetween is normalized 0–11', () => {
  const c = parsePitchClass(0).value!;
  const g = parsePitchClass(7).value!;
  assert.equal(intervalBetween(c, g), 7);
  assert.equal(intervalBetween(g, c), 5);
});
