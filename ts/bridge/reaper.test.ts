import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  patternToReaperNotes,
  cmdCreateTrack,
  cmdAddMidiItem,
  cmdSetVolume,
  cmdSetTempo,
  cmdRender,
  serializeCommand,
  serializeBatch,
} from './reaper.ts';
import { parsePattern } from '../music/note.ts';
import { parseMidiNote } from '../music/pitch.ts';
import { QUARTER_TICKS, type Duration } from '../music/duration.ts';

const c4 = parseMidiNote(60).value!;
const note = (pitch: any, onset: number, dur: number) => ({ pitch, duration: dur as Duration, onset: onset as Duration, velocity: 100 });

test('patternToReaperNotes converts ticks to seconds at a tempo', () => {
  const p = parsePattern([note(c4, 0, QUARTER_TICKS), note(c4, QUARTER_TICKS, QUARTER_TICKS)]).value!;
  const rn = patternToReaperNotes(p, 120);
  assert.equal(rn.length, 2);
  // at 120bpm, quarter note = 0.5s
  assert.ok(Math.abs(rn[0]!.start - 0) < 1e-9);
  assert.ok(Math.abs(rn[1]!.start - 0.5) < 1e-9);
  assert.ok(Math.abs(rn[0]!.length - 0.5) < 1e-9);
});

test('commands serialize to valid JSON', () => {
  const c = cmdCreateTrack('Bass');
  const s = serializeCommand(c);
  const parsed = JSON.parse(s);
  assert.equal(parsed.action, 'create_track');
  assert.equal(parsed.payload.name, 'Bass');
});

test('serializeBatch wraps commands', () => {
  const batch = serializeBatch([cmdSetTempo(120), cmdRender('/tmp/out.wav')]);
  const parsed = JSON.parse(batch);
  assert.equal(parsed.batch.length, 2);
});

test('cmdSetVolume and cmdRender build correct payloads', () => {
  assert.deepEqual(cmdSetVolume('Lead', -6), { action: 'set_volume', payload: { track: 'Lead', db: -6 } });
  assert.deepEqual(cmdRender('/tmp/stem.wav'), { action: 'render', payload: { output: '/tmp/stem.wav' } });
});
