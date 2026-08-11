//! Deterministic music factory. A pure function of (seed, spec) → Pattern. Same seed +
//! same spec → byte-identical output, always. No Date.now, no Math.random, no I/O inside
//! the generator. The model proposes; the type system and the gate dispose.
//!
//! This is the runtime the Lean4 specs in lean4/src model and prove deterministic.

import { Rng } from './prng.ts';
import { type Scale, scalePitchClasses, scaleDegree, type ModeName, parseScale } from './scale.ts';
import { type Duration, QUARTER_TICKS, EIGHTH_TICKS, SIXTEENTH_TICKS, fromDenominator, type ParseResult } from './duration.ts';
import { type Pattern, type NoteSpec, parsePattern } from './note.ts';
import { type MidiNote, parseMidiNote, type PitchClass, type Interval } from './pitch.ts';

export interface FactorySpec {
  readonly seed: number | string;
  readonly scale: Scale;
  readonly bars: number;
  readonly beatsPerBar: number;
  readonly density: 'sparse' | 'medium' | 'dense';
  readonly rootNote: MidiNote; // base octave for generated pitches
  readonly rhythmUnit: 'quarter' | 'eighth' | 'sixteenth';
}

const DENSITY_CHANCE: Record<FactorySpec['density'], number> = {
  sparse: 0.35,
  medium: 0.6,
  dense: 0.85,
};

const RHYTHM_TICKS: Record<FactorySpec['rhythmUnit'], Duration> = {
  quarter: QUARTER_TICKS as Duration,
  eighth: EIGHTH_TICKS as Duration,
  sixteenth: SIXTEENTH_TICKS as Duration,
};

/** Ticks per the whole spec length. Pure. */
export function specTotalTicks(spec: FactorySpec): Duration {
  const beats = spec.bars * spec.beatsPerBar;
  return (beats * QUARTER_TICKS) as Duration;
}

/** Convert a scale degree to an absolute MIDI note in the spec's octave. Pure. */
function degreeToMidi(scale: Scale, degree: number, rootNote: MidiNote): MidiNote {
  const pc = scaleDegree(scale, degree);
  const rootPc = rootNote % 12;
  const delta = (pc - rootPc + 12) % 12;
  return (rootNote + delta) as MidiNote;
}

/**
 * Generate a pattern from a seed + spec. Pure — the deterministic core of the factory.
 * Same (seed, spec) always yields the same pattern. This is the function the Lean4
 * `generate_deterministic` theorem models.
 */
export function generate(spec: FactorySpec): Pattern {
  const rng = new Rng(spec.seed);
  const totalTicks = specTotalTicks(spec);
  const grid = RHYTHM_TICKS[spec.rhythmUnit];
  const chance = DENSITY_CHANCE[spec.density];

  const notes: NoteSpec[] = [];
  let tick: Duration = 0 as Duration;

  while (tick < totalTicks) {
    if (rng.nextFloat() < chance) {
      const degree = rng.nextInt(scaleDegreeCount(spec.scale));
      const pitch = degreeToMidi(spec.scale, degree, spec.rootNote);
      // duration: mostly the grid unit, sometimes longer
      let dur = grid;
      const roll = rng.nextFloat();
      if (roll > 0.8) dur = (grid * 2) as Duration;
      else if (roll > 0.7) dur = (grid / 2) as Duration;
      notes.push({ pitch, duration: dur, onset: tick, velocity: 80 + rng.nextInt(40) });
    }
    tick = (tick + grid) as Duration;
  }

  // length is always the full spec span (rests fill the gaps)
  return parsePattern(notes, { length: totalTicks }).value!;
}

/** Number of scale degrees (helper). Pure. */
function scaleDegreeCount(scale: Scale): number {
  return scale.intervals.length;
}

/** Convenience: build a factory spec with named mode + validation. */
export function makeSpec(input: {
  seed: number | string;
  root: PitchClass;
  mode: ModeName;
  bars?: number;
  beatsPerBar?: number;
  density?: FactorySpec['density'];
  rootMidi?: MidiNote;
  rhythmUnit?: FactorySpec['rhythmUnit'];
}): ParseResult<FactorySpec> {
  if (!isValidMode(input.mode)) return { ok: false, reason: `unknown mode: ${input.mode}` };
  const scale = parseScale({ root: input.root, intervals: modeIntervals(input.mode) });
  if (!scale.ok) return { ok: false, reason: scale.reason ?? 'unknown scale error' };
  return {
    ok: true,
    value: {
      seed: input.seed,
      scale: scale.value!,
      bars: input.bars ?? 4,
      beatsPerBar: input.beatsPerBar ?? 4,
      density: input.density ?? 'medium',
      rootNote: input.rootMidi ?? (parseMidiNote(60).value!),
      rhythmUnit: input.rhythmUnit ?? 'eighth',
    },
  };
}

/** All known mode names (closed set). */
const KNOWN_MODES = new Set<string>([
  'ionian', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'aeolian', 'locrian',
  'majorPentatonic', 'minorPentatonic', 'blues', 'harmonicMinor', 'melodicMinor',
]);

export function isValidMode(mode: string): mode is ModeName {
  return KNOWN_MODES.has(mode);
}

/** Interval list for a mode name (mirrors scale.ts MODES). Refuses unknown modes. */
function modeIntervals(mode: ModeName): Interval[] {
  const modes: Record<ModeName, readonly number[]> = {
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
  };
  return modes[mode].map((i) => i as Interval);
}
