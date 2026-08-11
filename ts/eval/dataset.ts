//! Eval dataset — the "data evals". Each case is a producer's prose paired with
//! the outcome predicates the result must satisfy. This is data, not code: a
//! new musical requirement is a new row, not a new branch. The runner applies
//! every check to every case; a case passes only if all its checks pass.

import type { OutcomeCheck } from './outcome.ts';
import {
  expectOk,
  expectRefusal,
  deterministic,
  notesInScale,
  allNotesValidMidi,
  patternLengthMatchesBars,
  noteCountPositive,
  scaleListsOctave,
  tempoRampMonotonic,
  scaleRunNoteCount,
} from './outcome.ts';

export interface EvalCase {
  readonly id: string;
  readonly prose: string;
  readonly checks: readonly OutcomeCheck[];
}

export const EVAL_DATASET: readonly EvalCase[] = [
  {
    id: 'gen-c-minor-pentatonic',
    prose: 'generate a C minor pentatonic, 4 bars, sparse',
    checks: [expectOk, deterministic, notesInScale, allNotesValidMidi, patternLengthMatchesBars, noteCountPositive],
  },
  {
    id: 'gen-fsharp-dorian',
    prose: 'make a 16 bar F# dorian groove',
    checks: [expectOk, deterministic, notesInScale, patternLengthMatchesBars],
  },
  {
    id: 'gen-bb-blues-dense',
    prose: 'create 8 bar Bb blues dense seed 7',
    checks: [expectOk, deterministic, notesInScale, noteCountPositive],
  },
  {
    id: 'transpose-g-mixolydian',
    prose: 'transpose up 5 semitones in G mixolydian',
    checks: [expectOk, deterministic, allNotesValidMidi, noteCountPositive],
  },
  {
    id: 'merge-a-minor',
    prose: 'merge in A minor',
    checks: [expectOk, deterministic, notesInScale, noteCountPositive],
  },
  {
    id: 'scale-run-bb-blues',
    prose: 'run a 2 octave Bb blues scale in sixteenths',
    checks: [expectOk, deterministic, scaleRunNoteCount, allNotesValidMidi],
  },
  {
    id: 'tempo-ramp-c-major',
    prose: 'tempo ramp from 80 to 160 in 5 steps in C major',
    checks: [expectOk, deterministic, tempoRampMonotonic],
  },
  {
    id: 'scale-d-harmonic-minor',
    prose: 'show me the D harmonic minor scale',
    checks: [expectOk, deterministic, scaleListsOctave],
  },
  {
    id: 'scale-c-ionian',
    prose: 'show C ionian scale',
    checks: [expectOk, deterministic, scaleListsOctave],
  },
  {
    id: 'quantize-d-dorian',
    prose: 'quantize to the eighth note grid in D dorian',
    checks: [expectOk, deterministic, notesInScale, noteCountPositive],
  },
  {
    id: 'refuse-empty',
    prose: '   ',
    checks: [expectRefusal],
  },
  {
    id: 'refuse-gibberish',
    prose: 'flurb the baznizzle',
    checks: [expectRefusal],
  },
];
