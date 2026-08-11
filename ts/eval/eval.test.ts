import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVAL_DATASET } from './dataset.ts';
import { evaluate, runEval } from './runner.ts';
import { serializeReport } from './telemetry.ts';
import {
  notesInScale,
  allNotesValidMidi,
  patternLengthMatchesBars,
  scaleListsOctave,
  tempoRampMonotonic,
  scaleRunNoteCount,
  expectOk,
  expectRefusal,
} from './outcome.ts';
import { executeProse } from '../intent/execute.ts';

test('every dataset case passes all its outcome checks', () => {
  const report = evaluate(EVAL_DATASET);
  for (const c of report.cases) {
    assert.equal(c.ok, true, `case '${c.id}' failed: ${JSON.stringify(c.checks)}`);
  }
  assert.equal(report.allPassed, true);
  assert.equal(report.passed, report.total);
});

test('notesInScale: C minor pentatonic output is scale-bound', () => {
  const res = executeProse('generate 4 bar C minor pentatonic seed 3');
  const r = notesInScale.run({ prose: '', intent: res.intent, value: res.value, refused: !res.ok });
  assert.equal(r.ok, true, r.detail);
});

test('notesInScale: refuses a result with a pitch outside the scale', () => {
  // A value object with a note not in C ionian (pitch 1 = C#) must fail the check.
  const r = notesInScale.run({
    prose: 'x',
    intent: { kernel: 'music', operation: 'generate', params: { root: 0, mode: 'ionian' }, prose: 'x', confidence: 1 },
    value: { notes: [{ pitch: 1 }], length: 0 },
    refused: false,
  });
  assert.equal(r.ok, false);
});

test('allNotesValidMidi: rejects an out-of-range pitch', () => {
  const r = allNotesValidMidi.run({
    prose: 'x',
    intent: undefined,
    value: { notes: [{ pitch: 128 }], length: 0 },
    refused: false,
  });
  assert.equal(r.ok, false);
});

test('patternLengthMatchesBars: 4 bars == 4*4*48 ticks', () => {
  const res = executeProse('generate 4 bar C ionian seed 1');
  const r = patternLengthMatchesBars.run({ prose: '', intent: res.intent, value: res.value, refused: !res.ok });
  assert.equal(r.ok, true, r.detail);
});

test('scaleListsOctave: D harmonic minor lists 8 pitch classes from degree 0', () => {
  const res = executeProse('show me the D harmonic minor scale');
  const r = scaleListsOctave.run({ prose: '', intent: res.intent, value: res.value, refused: !res.ok });
  assert.equal(r.ok, true, r.detail);
});

test('tempoRampMonotonic: 80→160 over 5 steps is monotonic and spans', () => {
  const res = executeProse('tempo ramp from 80 to 160 in 5 steps in C major');
  const r = tempoRampMonotonic.run({ prose: '', intent: res.intent, value: res.value, refused: !res.ok });
  assert.equal(r.ok, true, r.detail);
});

test('scaleRunNoteCount: 2 octave Bb blues == 2×6 notes', () => {
  const res = executeProse('run a 2 octave Bb blues scale in sixteenths');
  const r = scaleRunNoteCount.run({ prose: '', intent: res.intent, value: res.value, refused: !res.ok });
  assert.equal(r.ok, true, r.detail);
});

test('expectOk passes a real result; expectRefusal passes a refusal', () => {
  const good = executeProse('generate 2 bar C ionian seed 1');
  assert.equal(expectOk.run({ prose: '', intent: good.intent, value: good.value, refused: false }).ok, true);
  const bad = executeProse('   ');
  assert.equal(
    expectRefusal.run({ prose: '', intent: undefined, value: undefined, refused: true, ...(bad.refusal?.rule ? { refusalRule: bad.refusal.rule } : {}) }).ok,
    true,
  );
});

test('eval is deterministic: same dataset → byte-identical telemetry', () => {
  const a = runEval(EVAL_DATASET);
  const b = runEval(EVAL_DATASET);
  assert.deepEqual(a, b);
  assert.equal(serializeReport(evaluate(EVAL_DATASET)), serializeReport(evaluate(EVAL_DATASET)));
});
