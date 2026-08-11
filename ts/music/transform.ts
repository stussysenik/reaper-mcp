//! Pure transforms over constructive patterns. Every function is total over valid input
//! and deterministic. These are the operations whose invariants Lean4 proves:
//!   - quantize preserves note count
//!   - merge preserves total-duration bounds
//!   - transpose preserves pitch validity (refusing otherwise)

import { type Duration, TICKS_PER_QUARTER } from './duration.ts';
import { type Pattern, type Note, type NoteSpec, parsePattern, noteEnd } from './note.ts';
import { type MidiNote, parseMidiNote } from './pitch.ts';
import type { ParseResult } from './pitch.ts';

/** Quantize every note onset to the nearest multiple of `grid` ticks. Preserves note count. Pure. */
export function quantize(pattern: Pattern, grid: Duration): ParseResult<Pattern> {
  if (grid <= 0) return { ok: false, reason: `quantize grid must be positive, got ${grid}` };
  const quantized = pattern.notes.map((n) => ({
    ...n,
    onset: (Math.round(n.onset / grid) * grid) as Duration,
  }));
  return parsePattern(
    quantized.map((n) => ({ pitch: n.pitch, duration: n.duration, onset: n.onset, velocity: n.velocity })),
    { length: pattern.length },
  );
}

/** Snap a duration to the nearest multiple of `grid`. Pure. */
export function quantizeDuration(d: Duration, grid: Duration): Duration {
  return (Math.round(d / grid) * grid) as Duration;
}

/** Merge two patterns into one, preserving both note sets. onset offsets pattern2 by `offset`. Pure. */
export function merge(a: Pattern, b: Pattern, offset: Duration = 0 as Duration): ParseResult<Pattern> {
  const shifted = b.notes.map((n) => ({
    pitch: n.pitch,
    duration: n.duration,
    onset: (n.onset + offset) as Duration,
    velocity: n.velocity,
  }));
  return parsePattern(
    [...a.notes, ...shifted].map((n) => ({ pitch: n.pitch, duration: n.duration, onset: n.onset, velocity: n.velocity })),
  );
}

/** Concatenate: pattern b starts after pattern a ends. Pure. */
export function concat(a: Pattern, b: Pattern): ParseResult<Pattern> {
  return merge(a, b, a.length);
}

/** Reverse a pattern within its length (mirror onsets). Pure. */
export function reverse(pattern: Pattern): ParseResult<Pattern> {
  const span = pattern.length;
  const reversed = pattern.notes.map((n) => {
    const end = noteEnd(n);
    const newOnset = (span - end) as Duration;
    return { pitch: n.pitch, duration: n.duration, onset: newOnset, velocity: n.velocity };
  });
  return parsePattern(reversed, { length: pattern.length });
}

/** Invert a pattern around a pivot pitch. Refuses if inversion leaves 0–127. Pure. */
export function invert(pattern: Pattern, pivot: MidiNote): ParseResult<Pattern> {
  const inverted = pattern.notes.map((n) => {
    const delta = n.pitch - pivot;
    return { pitch: (pivot - delta) as MidiNote, duration: n.duration, onset: n.onset, velocity: n.velocity };
  });
  if (inverted.some((n) => n.pitch < 0 || n.pitch > 127))
    return { ok: false, reason: `inversion around ${pivot} moves a note out of 0–127` };
  return parsePattern(
    inverted.map((n) => ({ pitch: n.pitch, duration: n.duration, onset: n.onset, velocity: n.velocity })),
    { length: pattern.length },
  );
}

/** Repeat a pattern `times`, each copy offset by the pattern length. Pure. */
export function repeat(pattern: Pattern, times: number): ParseResult<Pattern> {
  if (times < 1 || !Number.isInteger(times))
    return { ok: false, reason: `repeat times must be a positive integer, got ${times}` };
  const specs: NoteSpec[] = [];
  for (let i = 0; i < times; i++) {
    for (const n of pattern.notes) {
      specs.push({
        pitch: n.pitch,
        duration: n.duration,
        onset: (n.onset + i * pattern.length) as Duration,
        velocity: n.velocity,
      });
    }
  }
  return parsePattern(specs, { length: (pattern.length * times) as Duration });
}

/** A whole-note rest of the given length. Pure. */
export function rest(length: Duration): ParseResult<Pattern> {
  return parsePattern([], { length });
}

export { TICKS_PER_QUARTER };
