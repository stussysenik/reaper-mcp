//! Constructive duration. A duration is an integer tick count; the factory never
//! carries a fractional-beat primitive downstream. TICKS_PER_QUARTER = 48 covers
//! whole/half/quarter/eighth/sixteenth and their dotted + triplet variants as integers.

export const TICKS_PER_QUARTER = 48;
export const WHOLE_TICKS = TICKS_PER_QUARTER * 4; // 192
export const HALF_TICKS = TICKS_PER_QUARTER * 2; // 96
export const QUARTER_TICKS = TICKS_PER_QUARTER; // 48
export const EIGHTH_TICKS = TICKS_PER_QUARTER / 2; // 24
export const SIXTEENTH_TICKS = TICKS_PER_QUARTER / 4; // 12

export interface ParseResult<T> {
  readonly ok: boolean;
  readonly value?: T;
  readonly reason?: string;
}

/** Duration as integer ticks. Branded. */
export type Duration = number & { readonly __brand: 'Duration' };

export function parseDuration(raw: number): ParseResult<Duration> {
  if (!Number.isInteger(raw) || raw <= 0)
    return { ok: false, reason: `duration must be a positive integer tick count, got ${raw}` };
  return { ok: true, value: raw as Duration };
}

/** Build a duration from a number of whole-note fractions (e.g. 1 = whole, 4 = quarter). */
export function fromDenominator(denominator: number): ParseResult<Duration> {
  if (!Number.isInteger(denominator) || denominator <= 0)
    return { ok: false, reason: `denominator must be positive integer, got ${denominator}` };
  const ticks = WHOLE_TICKS / denominator;
  if (!Number.isInteger(ticks))
    return { ok: false, reason: `denominator ${denominator} does not divide a whole note evenly` };
  return parseDuration(ticks);
}

/** Dotted duration = 1.5×. Pure over constructive input. */
export function dotted(d: Duration): Duration {
  return Math.trunc(d + d / 2) as Duration;
}

/** Triplet duration = 2/3×. Pure over constructive input. */
export function triplet(d: Duration): Duration {
  return Math.trunc((d * 2) / 3) as Duration;
}

/** Duration as a fraction of a whole note (for display). Pure. */
export function toWholeNoteFraction(d: Duration): number {
  return d / WHOLE_TICKS;
}

/** Duration in beats (quarter notes). Pure. */
export function toBeats(d: Duration): number {
  return d / TICKS_PER_QUARTER;
}

/** Add two durations. Pure. */
export function addDurations(a: Duration, b: Duration): Duration {
  return (a + b) as Duration;
}

/** Common named durations. */
export const DURATIONS = {
  whole: WHOLE_TICKS as Duration,
  dottedHalf: dotted(HALF_TICKS as Duration),
  half: HALF_TICKS as Duration,
  dottedQuarter: dotted(QUARTER_TICKS as Duration),
  tripletQuarter: triplet(QUARTER_TICKS as Duration),
  quarter: QUARTER_TICKS as Duration,
  tripletEighth: triplet(EIGHTH_TICKS as Duration),
  eighth: EIGHTH_TICKS as Duration,
  sixteenth: SIXTEENTH_TICKS as Duration,
} as const satisfies Record<string, Duration>;
