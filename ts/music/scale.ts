//! Constructive Scale. A scale is a root (PitchClass) + an ordered interval set that
//! sums to exactly one octave (12). The constructor refuses any set that does not —
//! a "scale" with the wrong interval sum does not exist. This is the invariant Lean4
//! proves transpose preserves.

import { type Interval, type PitchClass, parseInterval, transposePitchClass, type ParseResult } from './pitch.ts';
import { OCTAVE_SEMITONES } from './pitch.ts';

export interface ScaleSpec {
  readonly root: PitchClass;
  readonly intervals: readonly Interval[];
}

/** A scale: root + interval set summing to 12. Branded. */
export interface Scale {
  readonly readonly: true;
  readonly root: PitchClass;
  readonly intervals: readonly Interval[];
}

/** Sum of intervals must equal one octave. This is the gate every Scale passes. */
export function parseScale(spec: ScaleSpec): ParseResult<Scale> {
  const sum = spec.intervals.reduce((a, b) => a + b, 0);
  if (sum !== OCTAVE_SEMITONES)
    return {
      ok: false,
      reason: `scale intervals must sum to ${OCTAVE_SEMITONES} (one octave), got ${sum}`,
    };
  if (spec.intervals.length === 0) return { ok: false, reason: `scale must have at least one interval` };
  return {
    ok: true,
    value: { readonly: true, root: spec.root, intervals: [...spec.intervals] },
  };
}

/** The pitch classes of the scale, including the octave. Pure. */
export function scalePitchClasses(scale: Scale): PitchClass[] {
  const classes: PitchClass[] = [scale.root];
  let acc = scale.root;
  for (const interval of scale.intervals) {
    acc = transposePitchClass(acc, interval);
    classes.push(acc);
  }
  return classes;
}

/** Number of distinct pitch classes (excludes the octave duplication). Pure. */
export function scaleDegreeCount(scale: Scale): number {
  return scale.intervals.length;
}

/** Transpose a scale to a new root. Pure, total, preserves the sum-to-12 invariant. */
export function transposeScale(scale: Scale, toRoot: PitchClass): Scale {
  return { readonly: true, root: toRoot, intervals: [...scale.intervals] };
}

/** The Nth scale degree as a pitch class (0-indexed, wraps). Pure. */
export function scaleDegree(scale: Scale, degree: number): PitchClass {
  const classes = scalePitchClasses(scale);
  return classes[((degree % classes.length) + classes.length) % classes.length]!;
}

// Canonical mode interval patterns (all sum to 12).
export const MODES = {
  ionian: [2, 2, 1, 2, 2, 2, 1],
  dorian: [2, 1, 2, 2, 2, 1, 2],
  phrygian: [1, 2, 2, 2, 1, 2, 2],
  lydian: [2, 2, 2, 1, 2, 2, 1],
  mixolydian: [2, 2, 1, 2, 2, 1, 2],
  aeolian: [2, 1, 2, 2, 1, 2, 2],
  locrian: [1, 2, 2, 1, 2, 2, 2],
  majorPentatonic: [2, 2, 3, 2, 3],
  minorPentatonic: [3, 2, 2, 3, 2],
  blues: [3, 2, 1, 1, 3, 2],
  harmonicMinor: [2, 1, 2, 2, 1, 3, 1],
  melodicMinor: [2, 1, 2, 2, 2, 2, 1],
} as const satisfies Record<string, readonly number[]>;

export type ModeName = keyof typeof MODES;

/** Build a scale from a root + mode name. Refuses unknown modes or invalid roots. */
export function mode(root: PitchClass, name: ModeName): ParseResult<Scale> {
  const intervals = MODES[name];
  const parsed = intervals.map(parseInterval);
  const firstBad = parsed.find((r) => !r.ok);
  if (firstBad && firstBad.reason) return { ok: false, reason: firstBad.reason };
  return parseScale({
    root,
    intervals: parsed.filter((r) => r.ok).map((r) => r.value!),
  });
}
