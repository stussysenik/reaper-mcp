//! Constructive pitch types. Invalid states (pitch class 12, midi note 128) are
//! unrepresentable: the only way to build one from a raw number is the parser, and
//! the parser refuses anything outside the closed interval. Downstream code assumes
//! structural correctness — no re-validation, no carried primitives.

export const MIN_MIDI_NOTE = 0;
export const MAX_MIDI_NOTE = 127;
export const OCTAVE_SEMITONES = 12;
export const MAX_PITCH_CLASS = 11;
export const MAX_INTERVAL = 11;

export interface ParseResult<T> {
  readonly ok: boolean;
  readonly value?: T;
  readonly reason?: string;
}

/** A pitch class: 0–11 (C, C#, …, B). Branded so it cannot collide with a raw number. */
export type PitchClass = number & { readonly __brand: 'PitchClass' };

export function parsePitchClass(raw: number): ParseResult<PitchClass> {
  if (!Number.isInteger(raw)) return { ok: false, reason: `pitch class must be integer, got ${raw}` };
  if (raw < 0 || raw > MAX_PITCH_CLASS)
    return { ok: false, reason: `pitch class out of range 0–${MAX_PITCH_CLASS}, got ${raw}` };
  return { ok: true, value: raw as PitchClass };
}

/** An interval in semitones within a single octave: 0–11. */
export type Interval = number & { readonly __brand: 'Interval' };

export function parseInterval(raw: number): ParseResult<Interval> {
  if (!Number.isInteger(raw)) return { ok: false, reason: `interval must be integer, got ${raw}` };
  if (raw < 0 || raw > MAX_INTERVAL)
    return { ok: false, reason: `interval out of range 0–${MAX_INTERVAL}, got ${raw}` };
  return { ok: true, value: raw as Interval };
}

/** A MIDI note number: 0–127. */
export type MidiNote = number & { readonly __brand: 'MidiNote' };

export function parseMidiNote(raw: number): ParseResult<MidiNote> {
  if (!Number.isInteger(raw)) return { ok: false, reason: `midi note must be integer, got ${raw}` };
  if (raw < MIN_MIDI_NOTE || raw > MAX_MIDI_NOTE)
    return { ok: false, reason: `midi note out of range ${MIN_MIDI_NOTE}–${MAX_MIDI_NOTE}, got ${raw}` };
  return { ok: true, value: raw as MidiNote };
}

/** Pitch class of a MIDI note. Pure, total over constructive input. */
export function pitchClassOf(note: MidiNote): PitchClass {
  return (note % OCTAVE_SEMITONES) as PitchClass;
}

/** Octave number (MIDI convention: note 60 = C4). */
export function octaveOf(note: MidiNote): number {
  return Math.floor(note / OCTAVE_SEMITONES) - 1;
}

/** Reconstruct a MIDI note from pitch class + octave. Refuses if out of 0–127. */
export function midiNote(pc: PitchClass, octave: number): ParseResult<MidiNote> {
  return parseMidiNote((octave + 1) * OCTAVE_SEMITONES + pc);
}

/** Interval between two pitch classes, normalized to 0–11. Pure. */
export function intervalBetween(a: PitchClass, b: PitchClass): Interval {
  return ((b - a + OCTAVE_SEMITONES) % OCTAVE_SEMITONES) as Interval;
}

/** Transpose a pitch class by an interval, wrapping within the octave. Pure. */
export function transposePitchClass(pc: PitchClass, interval: Interval): PitchClass {
  return ((pc + interval) % OCTAVE_SEMITONES) as PitchClass;
}

/** Transpose a MIDI note by semitones. Refuses if the result leaves 0–127. */
export function transposeMidiNote(note: MidiNote, semitones: number): ParseResult<MidiNote> {
  return parseMidiNote(note + semitones);
}

export const PITCH_CLASS_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export function pitchClassName(pc: PitchClass): string {
  return PITCH_CLASS_NAMES[pc]!;
}
