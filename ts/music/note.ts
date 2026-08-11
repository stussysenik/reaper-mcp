//! Constructive Note + Pattern. A note is a MIDI pitch + a duration (ticks) + an
//! onset (tick offset from pattern start). A Pattern is an onset-sorted, non-overlapping
//! (monophonic) or voiced (polyphonic) sequence. Construction sorts + validates; the
//! invariant rides in the type.

import { type Duration } from './duration.ts';
import { type MidiNote, parseMidiNote, type ParseResult } from './pitch.ts';

export interface NoteSpec {
  readonly pitch: MidiNote;
  readonly duration: Duration;
  readonly onset: Duration; // tick offset from pattern start
  readonly velocity?: number; // 1–127, default 100
}

export interface Note {
  readonly pitch: MidiNote;
  readonly duration: Duration;
  readonly onset: Duration;
  readonly velocity: number;
}

export function parseNote(spec: NoteSpec): ParseResult<Note> {
  if (spec.velocity !== undefined && (spec.velocity < 1 || spec.velocity > 127))
    return { ok: false, reason: `velocity out of range 1–127, got ${spec.velocity}` };
  return {
    ok: true,
    value: {
      pitch: spec.pitch,
      duration: spec.duration,
      onset: spec.onset,
      velocity: spec.velocity ?? 100,
    },
  };
}

/** End tick of a note (onset + duration). Pure. */
export function noteEnd(note: Note): Duration {
  return (note.onset + note.duration) as Duration;
}

/** A pattern: onset-sorted notes. Branded via the frozen sorted array. */
export interface Pattern {
  readonly notes: readonly Note[];
  readonly length: Duration; // total length in ticks
}

export interface PatternOptions {
  readonly length?: Duration;
}

/** Build a pattern from notes, sorting by onset. Refuses negative onsets. Pure-ish (sorts). */
export function parsePattern(notes: readonly NoteSpec[], opts: PatternOptions = {}): ParseResult<Pattern> {
  const parsed = notes.map(parseNote);
  const firstBad = parsed.find((r) => !r.ok);
  if (firstBad && firstBad.reason) return { ok: false, reason: firstBad.reason };

  const built = parsed.filter((r) => r.ok).map((r) => r.value!);
  if (built.some((n) => n.onset < 0)) return { ok: false, reason: `note onset cannot be negative` };

  const sorted = [...built].sort((a, b) => (a.onset - b.onset) || (a.pitch - b.pitch));
  const length =
    opts.length ??
    (sorted.reduce((max, n) => Math.max(max, noteEnd(n)), 0) as Duration);

  return { ok: true, value: { notes: Object.freeze(sorted), length } };
}

/** Total span of a pattern (max note end). Pure. */
export function patternSpan(pattern: Pattern): Duration {
  return pattern.notes.reduce((max, n) => Math.max(max, noteEnd(n)), 0) as Duration;
}

/** Note count. Pure. */
export function noteCount(pattern: Pattern): number {
  return pattern.notes.length;
}

/** Transpose every note in a pattern. Refuses if any note leaves 0–127. */
export function transposePattern(pattern: Pattern, semitones: number): ParseResult<Pattern> {
  const transposed = pattern.notes.map((n) => {
    const p = parseMidiNote(n.pitch + semitones);
    return p.ok ? { ...n, pitch: p.value! } : null;
  });
  if (transposed.some((n) => n === null))
    return { ok: false, reason: `transpose by ${semitones} moves a note out of 0–127` };
  return parsePattern(
    transposed.filter((n): n is Note => n !== null).map((n) => ({
      pitch: n.pitch,
      duration: n.duration,
      onset: n.onset,
      velocity: n.velocity,
    })),
    { length: pattern.length },
  );
}
