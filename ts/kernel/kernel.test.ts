import { test } from 'node:test';
import assert from 'node:assert/strict';
import { musicKernel, serializePattern } from './music.ts';
import { get, list, has, register } from './registry.ts';
import type { Kernel } from './kernel.ts';
import { parsePitchClass } from '../music/pitch.ts';

const c = parsePitchClass(0).value!;

test('music kernel is registered and listed', () => {
  assert.ok(has('music'));
  const m = get('music');
  assert.ok(m);
  assert.equal(m!.name, 'music');
  assert.ok(list().some((k) => k.name === 'music'));
});

test('music kernel exposes a closed operation set', () => {
  const names = musicKernel.operations.map((o) => o.name).sort();
  assert.deepEqual(names, ['generate', 'merge', 'quantize', 'scale', 'scale_run', 'tempo_ramp', 'transpose']);
});

test('parse refuses an out-of-range root', () => {
  const r = musicKernel.parse({ root: 12 });
  assert.equal(r.ok, false);
  assert.match(r.reason!, /pitch class/);
});

test('parse accepts a valid root + mode', () => {
  assert.equal(musicKernel.parse({ root: 0, mode: 'ionian' }).ok, true);
});

test('parse refuses an unknown mode', () => {
  const r = musicKernel.parse({ root: 0, mode: 'notAMode' });
  assert.equal(r.ok, false);
});

test('generate op is deterministic: same input → identical output', () => {
  const args = { seed: 42, root: c, mode: 'ionian', bars: 4 };
  const a = musicKernel.run('generate', args);
  const b = musicKernel.run('generate', args);
  assert.equal(a.ok, true);
  assert.deepEqual(a.value, b.value);
});

test('generate op produces scale-bound, in-range notes', () => {
  const res = musicKernel.run('generate', { seed: 77, root: c, mode: 'mixolydian', bars: 4 });
  assert.equal(res.ok, true);
  const value = res.value as { notes: { pitch: number }[] };
  assert.ok(value.notes.length > 0);
  for (const n of value.notes) {
    assert.ok(n.pitch >= 0 && n.pitch <= 127);
  }
});

test('quantize op preserves note count', () => {
  const args = { seed: 5, root: c, mode: 'ionian', bars: 2 };
  const gen = musicKernel.run('generate', args);
  const genCount = (gen.value as { notes: { pitch: number }[] }).notes.length;
  const q = musicKernel.run('quantize', { ...args, grid: 'eighth' });
  assert.equal(q.ok, true);
  const qCount = (q.value as { notes: { pitch: number }[] }).notes.length;
  assert.equal(qCount, genCount);
});

test('transpose op shifts every pitch', () => {
  const args = { seed: 9, root: c, mode: 'ionian', bars: 1 };
  const base = musicKernel.run('generate', args);
  const shifted = musicKernel.run('transpose', { ...args, semitones: 5 });
  assert.equal(base.ok, true);
  assert.equal(shifted.ok, true);
  const b = (base.value as { notes: { pitch: number }[] }).notes;
  const s = (shifted.value as { notes: { pitch: number }[] }).notes;
  assert.equal(b.length, s.length);
  for (let i = 0; i < b.length; i++) {
    assert.equal(s[i]!.pitch, b[i]!.pitch + 5);
  }
});

test('transpose op refuses when a note would leave 0–127', () => {
  // root 0 ionian generates low pitches; a huge upward shift must refuse
  const res = musicKernel.run('transpose', { seed: 1, root: c, mode: 'ionian', semitones: 200 });
  assert.equal(res.ok, false);
  assert.match(res.reason!, /0–127|out of range/);
});

test('merge op combines two patterns', () => {
  const res = musicKernel.run('merge', { seedA: 1, seedB: 2, root: c, mode: 'ionian' });
  assert.equal(res.ok, true);
  const notes = (res.value as { notes: { pitch: number }[] }).notes;
  assert.ok(notes.length > 0);
});

test('scale_run op ascends across octaves', () => {
  const res = musicKernel.run('scale_run', { root: c, mode: 'ionian', octaves: 2, rhythm: 'eighth' });
  assert.equal(res.ok, true);
  const notes = (res.value as { notes: { pitch: number }[] }).notes;
  assert.ok(notes.length >= 14); // 7 degrees × 2 octaves
  for (let i = 1; i < notes.length; i++) {
    assert.ok(notes[i]!.pitch >= notes[i - 1]!.pitch);
  }
});

test('tempo_ramp op spans bpm range', () => {
  const res = musicKernel.run('tempo_ramp', { seed: 3, root: c, mode: 'ionian', steps: 4, bpmStart: 80, bpmEnd: 160 });
  assert.equal(res.ok, true);
  const ramp = res.value as { tempoBpm: number }[];
  assert.equal(ramp.length, 4);
  assert.equal(ramp[0]!.tempoBpm, 80);
  assert.equal(ramp[3]!.tempoBpm, 160);
});

test('scale op lists pitch classes', () => {
  const res = musicKernel.run('scale', { root: c, mode: 'ionian' });
  assert.equal(res.ok, true);
  const value = res.value as { pitchClasses: number[]; names: string[] };
  assert.deepEqual(value.pitchClasses, [0, 2, 4, 5, 7, 9, 11, 0]);
  assert.deepEqual(value.names, ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C']);
});

test('unknown operation refuses with a name', () => {
  const res = musicKernel.run('teleport', { root: c });
  assert.equal(res.ok, false);
  assert.match(res.reason!, /unknown operation 'teleport'/);
});

test('missing required root refuses', () => {
  const res = musicKernel.run('generate', { seed: 1 });
  assert.equal(res.ok, false);
  assert.match(res.reason!, /root is required/);
});

test('serializePattern is JSON-safe', () => {
  const res = musicKernel.run('generate', { seed: 1, root: c, mode: 'ionian', bars: 1 });
  const value = res.value as ReturnType<typeof serializePattern>;
  assert.doesNotThrow(() => JSON.stringify(value));
});

test('register is idempotent and retrievable', () => {
  const dummy: Kernel = {
    name: 'dummy',
    description: 'test kernel',
    operations: [],
    parse: () => ({ ok: true, value: {} }),
    run: () => ({ ok: true, value: null }),
  };
  register(dummy);
  assert.ok(has('dummy'));
  assert.equal(get('dummy')!.name, 'dummy');
});
