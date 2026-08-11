import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIntent } from './parse.ts';
import { validateIntent } from './validate.ts';
import { executeProse, executeIntent } from './execute.ts';
import { NOTE_CLASS, MODE_ALIASES } from './intent.ts';

test('NOTE_CLASS maps all 12 pitch classes', () => {
  assert.equal(NOTE_CLASS['c'], 0);
  assert.equal(NOTE_CLASS['c#'], 1);
  assert.equal(NOTE_CLASS['db'], 1);
  assert.equal(NOTE_CLASS['a'], 9);
  assert.equal(NOTE_CLASS['b'], 11);
});

test('MODE_ALIASES flatten common names', () => {
  assert.equal(MODE_ALIASES['major'], 'ionian');
  assert.equal(MODE_ALIASES['minor'], 'aeolian');
  assert.equal(MODE_ALIASES['minor pentatonic'], 'minorPentatonic');
});

test('parse: generate a C minor pentatonic, 4 bars, sparse', () => {
  const r = parseIntent('generate a C minor pentatonic bassline, 4 bars, sparse');
  assert.equal(r.ok, true);
  const intent = r.intent!;
  assert.equal(intent.kernel, 'music');
  assert.equal(intent.operation, 'generate');
  assert.equal(intent.params.root, 0);
  assert.equal(intent.params.mode, 'minorPentatonic');
  assert.equal(intent.params.bars, 4);
  assert.equal(intent.params.density, 'sparse');
});

test('parse: make a 16 bar F# dorian groove', () => {
  const r = parseIntent('make a 16 bar F# dorian groove');
  assert.equal(r.ok, true);
  assert.equal(r.intent!.params.root, 6); // F#
  assert.equal(r.intent!.params.mode, 'dorian');
  assert.equal(r.intent!.params.bars, 16);
});

test('parse: quantize to the eighth note grid', () => {
  const r = parseIntent('quantize to the eighth note grid in D dorian');
  assert.equal(r.ok, true);
  assert.equal(r.intent!.operation, 'quantize');
  assert.equal(r.intent!.params.grid, 'eighth');
  assert.equal(r.intent!.params.root, 2); // D
  assert.equal(r.intent!.params.mode, 'dorian');
});

test('parse: transpose up 5 semitones in G mixolydian', () => {
  const r = parseIntent('transpose up 5 semitones in G mixolydian');
  assert.equal(r.ok, true);
  assert.equal(r.intent!.operation, 'transpose');
  assert.equal(r.intent!.params.semitones, 5);
  assert.equal(r.intent!.params.root, 7); // G
  assert.equal(r.intent!.params.mode, 'mixolydian');
});

test('parse: transpose down 3 semitones', () => {
  const r = parseIntent('transpose down 3 semitones in C ionian');
  assert.equal(r.ok, true);
  assert.equal(r.intent!.params.semitones, -3);
  assert.equal(r.intent!.params.root, 0);
});

test('parse: merge in A minor', () => {
  const r = parseIntent('merge in A minor');
  assert.equal(r.ok, true);
  assert.equal(r.intent!.operation, 'merge');
  assert.equal(r.intent!.params.root, 9); // A
  assert.equal(r.intent!.params.mode, 'aeolian');
});

test('parse: run a 2 octave Bb blues scale in sixteenths', () => {
  const r = parseIntent('run a 2 octave Bb blues scale in sixteenths');
  assert.equal(r.ok, true);
  assert.equal(r.intent!.operation, 'scale_run');
  assert.equal(r.intent!.params.root, 10); // Bb
  assert.equal(r.intent!.params.mode, 'blues');
  assert.equal(r.intent!.params.octaves, 2);
  assert.equal(r.intent!.params.rhythm, 'sixteenth');
});

test('parse: tempo ramp from 80 to 160 in 5 steps in C major', () => {
  const r = parseIntent('tempo ramp from 80 to 160 in 5 steps in C major');
  assert.equal(r.ok, true);
  assert.equal(r.intent!.operation, 'tempo_ramp');
  assert.equal(r.intent!.params.bpmStart, 80);
  assert.equal(r.intent!.params.bpmEnd, 160);
  assert.equal(r.intent!.params.steps, 5);
  assert.equal(r.intent!.params.root, 0);
  assert.equal(r.intent!.params.mode, 'ionian');
});

test('parse: show me the D harmonic minor scale', () => {
  const r = parseIntent('show me the D harmonic minor scale');
  assert.equal(r.ok, true);
  assert.equal(r.intent!.operation, 'scale');
  assert.equal(r.intent!.params.root, 2); // D
  assert.equal(r.intent!.params.mode, 'harmonicMinor');
});

test('parse: seed is captured', () => {
  const r = parseIntent('generate seed 42 in E phrygian, 8 bars, dense');
  assert.equal(r.ok, true);
  assert.equal(r.intent!.params.seed, 42);
  assert.equal(r.intent!.params.root, 4); // E
  assert.equal(r.intent!.params.density, 'dense');
});

test('parse: empty input refuses', () => {
  const r = parseIntent('   ');
  assert.equal(r.ok, false);
  assert.equal(r.refusal!.rule, 'empty_input');
});

test('parse: unknown command without a note refuses', () => {
  const r = parseIntent('flurb the baznizzle');
  assert.equal(r.ok, false);
  assert.equal(r.refusal!.rule, 'generate_needed_root');
});

test('parse: quantize without a grid refuses', () => {
  const r = parseIntent('quantize in C major');
  assert.equal(r.ok, false);
  assert.equal(r.refusal!.rule, 'quantize_needed_grid');
});

test('parse is deterministic: same prose → equal intent', () => {
  const prose = 'generate a 4 bar C minor pentatonic, sparse, seed 7';
  const a = parseIntent(prose);
  const b = parseIntent(prose);
  assert.deepEqual(a, b);
});

test('parse: order-independent modifiers', () => {
  const a = parseIntent('sparse 4 bar C minor pentatonic generate');
  const b = parseIntent('generate C minor pentatonic 4 bars sparse');
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.equal(a.intent!.params.root, b.intent!.params.root);
  assert.equal(a.intent!.params.bars, b.intent!.params.bars);
  assert.equal(a.intent!.params.density, b.intent!.params.density);
});

test('validate: accepts a well-formed generate intent', () => {
  const r = parseIntent('generate 4 bar C ionian');
  const v = validateIntent(r.intent!);
  assert.equal(v.ok, true);
});

test('validate: refuses an unknown kernel', () => {
  const r = validateIntent({
    kernel: 'blender',
    operation: 'generate',
    params: { root: 0 },
    prose: 'x',
    confidence: 1,
  });
  assert.equal(r.ok, false);
  assert.equal(r.refusal!.rule, 'unknown_kernel');
});

test('validate: refuses an unknown operation', () => {
  const r = parseIntent('generate 4 bar C ionian');
  const bad = { ...r.intent!, operation: 'teleport' };
  const v = validateIntent(bad);
  assert.equal(v.ok, false);
  assert.equal(v.refusal!.rule, 'unknown_operation');
});

test('validate: refuses params the kernel rejects (bad root)', () => {
  const v = validateIntent({
    kernel: 'music',
    operation: 'generate',
    params: { root: 12 },
    prose: 'x',
    confidence: 1,
  });
  assert.equal(v.ok, false);
  assert.equal(v.refusal!.rule, 'params_rejected');
});

test('executeProse: end-to-end generate', () => {
  const r = executeProse('generate 2 bar A minor pentatonic, seed 11');
  assert.equal(r.ok, true);
  assert.ok(r.value);
  const notes = (r.value as { notes: unknown[] }).notes;
  assert.ok(notes.length > 0);
});

test('executeProse: end-to-end scale', () => {
  const r = executeProse('show C ionian scale');
  assert.equal(r.ok, true);
  const value = r.value as { names: string[] };
  assert.deepEqual(value.names, ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C']);
});

test('executeProse: refuses unparseable prose', () => {
  const r = executeProse('flurb');
  assert.equal(r.ok, false);
  assert.ok(r.refusal);
});

test('executeIntent: replay is deterministic', () => {
  const r = parseIntent('generate 3 bar D dorian, seed 99');
  const a = executeIntent(r.intent!);
  const b = executeIntent(r.intent!);
  assert.equal(a.ok, true);
  assert.deepEqual(a.value, b.value);
});

test('executeProse: full pipeline is deterministic end-to-end', () => {
  const prose = 'make 4 bar F# dorian dense seed 5';
  assert.deepEqual(executeProse(prose), executeProse(prose));
});
