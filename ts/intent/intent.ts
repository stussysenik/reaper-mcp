//! Intent — the interlingua between English and the kernel layer. The LLM (or a
//! typing producer) proposes *prose*; the intent parser is the gate that turns
//! it into a constructive, verifiable Intent. This is the "intentions of english
//! via truth" boundary: the proposer is demoted behind a parse gate, so a failed
//! generation cannot exist and cannot be billed (valoric's "two gates" law).
//!
//! An Intent names a kernel + operation + params. It is validated against the
//! registry (Gate 2) before execution. The renderer, the session ledger, and the
//! eval layer all read this one shape.

/** A note-name → pitch-class table. # = sharp, b = flat. Case-insensitive. */
export const NOTE_CLASS: Record<string, number> = {
  c: 0,
  'c#': 1,
  db: 1,
  d: 2,
  'd#': 3,
  eb: 3,
  e: 4,
  f: 5,
  'f#': 6,
  gb: 6,
  g: 7,
  'g#': 8,
  ab: 8,
  a: 9,
  'a#': 10,
  bb: 10,
  b: 11,
};

/** A recognized musical mode, with common aliases flattened to the canonical name. */
export const MODE_ALIASES: Record<string, string> = {
  ionian: 'ionian',
  major: 'ionian',
  dorian: 'dorian',
  phrygian: 'phrygian',
  lydian: 'lydian',
  mixolydian: 'mixolydian',
  aeolian: 'aeolian',
  minor: 'aeolian',
  locrian: 'locrian',
  majorpentatonic: 'majorPentatonic',
  'major pentatonic': 'majorPentatonic',
  minorpentatonic: 'minorPentatonic',
  'minor pentatonic': 'minorPentatonic',
  blues: 'blues',
  harmonicminor: 'harmonicMinor',
  'harmonic minor': 'harmonicMinor',
  melodicminor: 'melodicMinor',
  'melodic minor': 'melodicMinor',
};

export interface Intent {
  readonly kernel: string;
  readonly operation: string;
  readonly params: Record<string, unknown>;
  readonly prose: string;
  /** 0–1. 1 = a keyword matched cleanly; lower = inferred/ambiguous. */
  readonly confidence: number;
}

export interface IntentParseResult {
  readonly ok: boolean;
  readonly intent?: Intent;
  readonly refusal?: { readonly rule: string; readonly path: string; readonly msg: string };
}

/** A named refusal. Invalid work never touches the result. */
export function refusal(rule: string, path: string, msg: string): {
  ok: false;
  refusal: { rule: string; path: string; msg: string };
} {
  return { ok: false, refusal: { rule, path, msg } };
}
