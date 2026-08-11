//! Outcome predicates — the "outcome engineering" layer. Each is a pure,
//! total function over an EvalContext that checks a *musical* property of the
//! result (not merely "did it run"). A result can execute without error and
//! still fail an outcome check — that is the difference between a runtime gate
//! and an eval. Predicates reconstruct scales through the constructive core
//! (parse, don't validate) so an invalid root/mode is itself a failed check.

import { parsePitchClass, type PitchClass } from '../music/pitch.ts';
import { mode, scalePitchClasses, type ModeName } from '../music/scale.ts';
import { isValidMode } from '../music/factory.ts';
import { QUARTER_TICKS } from '../music/duration.ts';
import type { Intent } from '../intent/intent.ts';
import { executeProse } from '../intent/execute.ts';

export interface OutcomeResult {
  readonly ok: boolean;
  readonly detail: string;
}

export interface EvalContext {
  readonly prose: string;
  readonly intent: Intent | undefined;
  readonly value: unknown;
  readonly refused: boolean;
  readonly refusalRule?: string;
}

export interface OutcomeCheck {
  readonly name: string;
  readonly run: (c: EvalContext) => OutcomeResult;
}

function ok(name: string, detail: string): OutcomeResult {
  return { ok: true, detail };
}
function fail(name: string, detail: string): OutcomeResult {
  return { ok: false, detail };
}

/** The basic execution gate: did the pipeline produce a result at all. */
export const expectOk: OutcomeCheck = {
  name: 'expectOk',
  run: (c) => (c.refused ? fail('expectOk', `refused: ${c.refusalRule ?? 'unknown'}`) : ok('expectOk', 'produced a result')),
};

/** Negative case: the pipeline correctly refused. */
export const expectRefusal: OutcomeCheck = {
  name: 'expectRefusal',
  run: (c) => (c.refused ? ok('expectRefusal', `refused: ${c.refusalRule ?? 'unknown'}`) : fail('expectRefusal', 'expected refusal, got a result')),
};

/** Determinism: two runs of the same prose yield equal results. Re-runs the
 *  pipeline, so it is the check that locks down the determinism property. */
export const deterministic: OutcomeCheck = {
  name: 'deterministic',
  run: (c) => {
    // Local re-execution keeps this pure (executeProse is a pure function of prose).
    // Imported lazily to avoid a cycle: outcome → runner → executeProse.
    return runDeterminism(c.prose);
  },
};

function runDeterminism(prose: string): OutcomeResult {
  const a = executeProse(prose);
  const b = executeProse(prose);
  const same = a.ok === b.ok && JSON.stringify(a.value) === JSON.stringify(b.value);
  return same ? ok('deterministic', 'two runs equal') : fail('deterministic', 'runs differ');
}

function reconstructScale(c: EvalContext) {
  const root = c.intent?.params.root;
  const m = c.intent?.params.mode;
  if (typeof root !== 'number' || typeof m !== 'string') return null;
  const rootPc = parsePitchClass(root);
  if (!rootPc.ok) return null;
  if (!isValidMode(m)) return null;
  return mode(rootPc.value!, m as ModeName);
}

function notesArray(value: unknown): { pitch: number }[] | null {
  const v = value as { notes?: unknown } | undefined;
  if (!Array.isArray(v?.notes)) return null;
  // narrow each entry defensively; non-numeric pitches are filtered as invalid
  return v.notes.filter((n): n is { pitch: number } => typeof (n as { pitch?: number })?.pitch === 'number');
}

/** Every generated note's pitch class belongs to the named scale. */
export const notesInScale: OutcomeCheck = {
  name: 'notesInScale',
  run: (c) => {
    if (c.refused) return ok('notesInScale', 'n/a (refused)');
    const built = reconstructScale(c);
    if (!built || !built.ok) return fail('notesInScale', 'cannot reconstruct scale from intent');
    const pcs = new Set(scalePitchClasses(built.value!).map((pc) => pc % 12));
    const notes = notesArray(c.value);
    if (notes === null) return fail('notesInScale', 'result has no notes array');
    const bad = notes.find((n) => !pcs.has(((n.pitch % 12) + 12) % 12));
    return bad === undefined
      ? ok('notesInScale', `all ${notes.length} notes in scale`)
      : fail('notesInScale', `note pitch ${bad.pitch} not in scale [${[...pcs].join(',')}]`);
  },
};

/** All MIDI pitches lie in 0–127. */
export const allNotesValidMidi: OutcomeCheck = {
  name: 'allNotesValidMidi',
  run: (c) => {
    if (c.refused) return ok('allNotesValidMidi', 'n/a (refused)');
    const notes = notesArray(c.value);
    if (notes === null) return fail('allNotesValidMidi', 'result has no notes array');
    const bad = notes.find((n) => n.pitch < 0 || n.pitch > 127);
    return bad === undefined
      ? ok('allNotesValidMidi', `all ${notes.length} pitches in 0–127`)
      : fail('allNotesValidMidi', `pitch ${bad.pitch} out of range`);
  },
};

/** Pattern length equals bars × beatsPerBar × QUARTER_TICKS. */
export const patternLengthMatchesBars: OutcomeCheck = {
  name: 'patternLengthMatchesBars',
  run: (c) => {
    if (c.refused) return ok('patternLengthMatchesBars', 'n/a (refused)');
    const v = c.value as { length?: number } | undefined;
    if (typeof v?.length !== 'number') return fail('patternLengthMatchesBars', 'result has no numeric length');
    const bars = typeof c.intent?.params.bars === 'number' ? c.intent.params.bars : 4;
    const bpb = typeof c.intent?.params.beatsPerBar === 'number' ? c.intent.params.beatsPerBar : 4;
    const expected = bars * bpb * QUARTER_TICKS;
    return v.length === expected
      ? ok('patternLengthMatchesBars', `length ${v.length} == ${bars}×${bpb}×${QUARTER_TICKS}`)
      : fail('patternLengthMatchesBars', `length ${v.length} != expected ${expected}`);
  },
};

/** At least one note was produced. */
export const noteCountPositive: OutcomeCheck = {
  name: 'noteCountPositive',
  run: (c) => {
    if (c.refused) return ok('noteCountPositive', 'n/a (refused)');
    const notes = notesArray(c.value);
    if (notes === null) return fail('noteCountPositive', 'result has no notes array');
    return notes.length > 0 ? ok('noteCountPositive', `${notes.length} notes`) : fail('noteCountPositive', 'no notes generated');
  },
};

/** A `scale` op lists (degrees + 1) pitch classes starting at the root. */
export const scaleListsOctave: OutcomeCheck = {
  name: 'scaleListsOctave',
  run: (c) => {
    if (c.refused) return ok('scaleListsOctave', 'n/a (refused)');
    const v = c.value as { pitchClasses?: unknown } | undefined;
    if (!Array.isArray(v?.pitchClasses)) return fail('scaleListsOctave', 'result has no pitchClasses array');
    const pcs = v.pitchClasses.filter((p): p is number => typeof p === 'number');
    const built = reconstructScale(c);
    if (!built || !built.ok) return fail('scaleListsOctave', 'cannot reconstruct scale');
    const expected = scalePitchClasses(built.value!);
    const sameLen = pcs.length === expected.length;
    const sameStart = pcs[0] === expected[0];
    return sameLen && sameStart
      ? ok('scaleListsOctave', `lists ${pcs.length} pcs from ${pcs[0]}`)
      : fail('scaleListsOctave', `expected ${expected.length} pcs from ${expected[0]}, got ${pcs.length} from ${pcs[0]}`);
  },
};

/** A `tempo_ramp` result is monotonic start→end and spans the requested bpms. */
export const tempoRampMonotonic: OutcomeCheck = {
  name: 'tempoRampMonotonic',
  run: (c) => {
    if (c.refused) return ok('tempoRampMonotonic', 'n/a (refused)');
    const v = c.value as unknown[] | undefined;
    if (!Array.isArray(v)) return fail('tempoRampMonotonic', 'result is not an array');
    const bpms = v.map((r) => (r as { tempoBpm?: number })?.tempoBpm).filter((b): b is number => typeof b === 'number');
    if (bpms.length === 0) return fail('tempoRampMonotonic', 'no tempoBpm entries');
    const monotonic = bpms.every((b, i) => i === 0 || b >= bpms[i - 1]!);
    const startOk = bpms[0] === (c.intent?.params.bpmStart ?? bpms[0]);
    const endOk = bpms[bpms.length - 1] === (c.intent?.params.bpmEnd ?? bpms[bpms.length - 1]);
    return monotonic && startOk && endOk
      ? ok('tempoRampMonotonic', `bpms ${bpms.join('→')}`)
      : fail('tempoRampMonotonic', `mono=${monotonic} start=${startOk} end=${endOk} bpms=${bpms.join(',')}`);
  },
};

/** A `scale_run` produces octaves × degrees notes. */
export const scaleRunNoteCount: OutcomeCheck = {
  name: 'scaleRunNoteCount',
  run: (c) => {
    if (c.refused) return ok('scaleRunNoteCount', 'n/a (refused)');
    const notes = notesArray(c.value);
    if (notes === null) return fail('scaleRunNoteCount', 'result has no notes array');
    const built = reconstructScale(c);
    if (!built || !built.ok) return fail('scaleRunNoteCount', 'cannot reconstruct scale');
    const octaves = typeof c.intent?.params.octaves === 'number' ? c.intent.params.octaves : 2;
    const expected = octaves * built.value!.intervals.length;
    return notes.length === expected
      ? ok('scaleRunNoteCount', `${notes.length} == ${octaves}×${built.value!.intervals.length}`)
      : fail('scaleRunNoteCount', `got ${notes.length}, expected ${expected}`);
  },
};
