//! Deterministic English → Intent parser. The gate that turns a producer's
//! prose into a verifiable Intent. No LLM, no randomness: a closed set of lexical
//! rules over a normalized token stream. Same prose always yields the same Intent
//! (the determinism property the eval layer locks down).
//!
//! Vocabulary it understands (producer-style, order-independent):
//!   "generate / make / create / build"  +  "<note> <mode> ..."  → music.generate
//!   "quantize (to) (the) <grid>"                                  → music.quantize
//!   "transpose (up/down) <n> (semitones|steps)"                   → music.transpose
//!   "merge"                                                        → music.merge
//!   "run (a) <n> octave <note> <mode> scale"                      → music.scale_run
//!   "tempo ramp (from <a>) (to <b>) (in <steps> steps)"           → music.tempo_ramp
//!   "show / list (the) <note> <mode> scale"                       → music.scale
//!
//! Modifiers: "<n> bars", "sparse|medium|dense", "quarter|eighth|sixteenth",
//! "seed <n>". Unknown tokens are ignored; a missing required piece refuses with
//! a named rule and path.

import { NOTE_CLASS, MODE_ALIASES, type Intent, type IntentParseResult, refusal } from './intent.ts';

const GRID_WORDS = new Set(['quarter', 'eighth', 'sixteenth']);
const DENSITY_MAP: Record<string, 'sparse' | 'medium' | 'dense'> = {
  sparse: 'sparse',
  medium: 'medium',
  dense: 'dense',
};

/** Normalize: lowercase, collapse whitespace, strip punctuation except #, b, digits. */
function normalize(prose: string): string {
  return prose
    .toLowerCase()
    .replace(/[^a-z0-9#.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Flatten "major pentatonic" → "majorpentatonic" style bigrams so aliases match. */
function tokenize(prose: string): string[] {
  const text = normalize(prose);
  // join known multi-word grids/modes so they tokenize as one unit
  const joined = text
    .replace(/major pentatonic/g, 'majorpentatonic')
    .replace(/minor pentatonic/g, 'minorpentatonic')
    .replace(/harmonic minor/g, 'harmonicminor')
    .replace(/melodic minor/g, 'melodicminor');
  return joined.split(' ').filter((t) => t.length > 0);
}

/** Pull a note name (possibly with #/b) starting at index i; return {pc, nexti}.
 *  'a' is ambiguous: pitch class 9 AND an English article. It is an article only
 *  when the next token is a note name or a cardinal ("a C", "a 16 bar", "a 2
 *  octave"); otherwise it resolves as the note A ("in A minor"). 'an'/'the' are
 *  always articles. This ordering is load-bearing — the generic NOTE_CLASS lookup
 *  must NOT run before the article test, or "generate a C" resolves A. */
function readNote(tokens: string[], i: number): { pc: number; next: number } | null {
  const t = tokens[i];
  if (t === undefined) return null;
  if (t === 'a') {
    const next = tokens[i + 1];
    const introduces = next !== undefined && (NOTE_CLASS[next] !== undefined || Number.isInteger(Number(next)));
    if (introduces) return readNote(tokens, i + 1);
    return { pc: NOTE_CLASS['a']!, next: i + 1 };
  }
  if (t === 'an' || t === 'the') return readNote(tokens, i + 1);
  const pc = NOTE_CLASS[t];
  if (pc !== undefined) return { pc, next: i + 1 };
  return null;
}

/** Read an integer (or word) at index i. */
function readInt(tokens: string[], i: number): { value: number; next: number } | null {
  const t = tokens[i];
  if (t === undefined) return null;
  const n = Number(t);
  if (Number.isInteger(n)) return { value: n, next: i + 1 };
  return null;
}

/** Resolve a mode name from a token, or null. */
function readMode(tokens: string[], i: number): { mode: string; next: number } | null {
  const t = tokens[i];
  if (t === undefined) return null;
  const mode = MODE_ALIASES[t];
  if (mode === undefined) return null;
  return { mode, next: i + 1 };
}

/** Detect the operation from leading verb keywords, if any. */
function leadingVerb(tokens: string[]): string | null {
  const t0 = tokens[0];
  if (t0 === 'generate' || t0 === 'make' || t0 === 'create' || t0 === 'build') return 'generate';
  if (t0 === 'quantize' || t0 === 'quantise') return 'quantize';
  if (t0 === 'transpose' || t0 === 'shift' || t0 === 'pitch') return 'transpose';
  if (t0 === 'merge' || t0 === 'combine' || t0 === 'mix') return 'merge';
  if (t0 === 'run' || t0 === 'play') return 'scale_run';
  if (t0 === 'tempo') return 'tempo_ramp';
  if (t0 === 'show' || t0 === 'list' || t0 === 'what' || t0 === 'give') return 'scale';
  return null;
}

/** Default param bags per operation, filled by the rule that matches. */
function emptyParams(): Record<string, unknown> {
  return {};
}

/**
 * Parse prose into an Intent. Pure function of `prose` — deterministic.
 * Returns a refusal (named rule + path) when a required piece is missing.
 */
export function parseIntent(prose: string): IntentParseResult {
  if (typeof prose !== 'string' || prose.trim().length === 0) {
    return refusal('empty_input', 'prose', 'empty or non-string input');
  }
  const tokens = tokenize(prose);
  if (tokens.length === 0) {
    return refusal('no_tokens', 'prose', 'input contained no usable tokens');
  }

  const verb = leadingVerb(tokens);
  const params = emptyParams();
  let op = verb;
  let i = verb === null ? 0 : 1;
  let confidence = verb === null ? 0.6 : 1;

  // ── Common modifiers (order-independent), consumed anywhere ──────────────
  const rest = tokens.slice(i);
  for (let k = 0; k < rest.length; k++) {
    const t = rest[k]!;
    if (t === 'bar' || t === 'bars') {
      const prev = readInt(rest, k - 1);
      if (prev && k > 0) params.bars = prev.value;
    } else if (t === 'beat' || t === 'beats') {
      const prev = readInt(rest, k - 1);
      if (prev && k > 0) params.beatsPerBar = prev.value;
    } else if (t === 'seed') {
      const n = readInt(rest, k + 1);
      if (n) params.seed = n.value;
    } else if (DENSITY_MAP[t]) {
      params.density = DENSITY_MAP[t];
    } else if (GRID_WORDS.has(t) || GRID_WORDS.has(t.replace(/s$/, ''))) {
      params.grid = t.replace(/s$/, '');
    } else if (t === 'octave' || t === 'octaves') {
      const prev = readInt(rest, k - 1);
      if (prev && k > 0) params.octaves = prev.value;
    } else if (t === 'bpm' || t === 'steps') {
      // handled by specific rules below; ignore in the generic sweep
    }
  }

  // ── Operation-specific rules ─────────────────────────────────────────────

  // TRANSPOSE: "transpose [up|down] <n> [semitones|steps]"
  if (op === 'transpose') {
    let dir = 1;
    if (rest[0] === 'down') {
      dir = -1;
      i = 1;
    } else if (rest[0] === 'up') {
      i = 1;
    }
    const n = dir === -1 || rest[0] === 'up' ? readInt(rest, 1) : readInt(rest, 0);
    const semitonesIdx = dir === 1 && rest[0] !== 'up' ? 0 : 1;
    const semitones = readInt(rest, semitonesIdx);
    if (!semitones) {
      return refusal('transpose_needed_semitones', 'semitones', 'transpose needs a number of semitones');
    }
    params.semitones = (rest[0] === 'down' ? -1 : 1) * semitones.value;
    // transpose still needs a root+mode to generate from
    const note = readNote(tokens, 0) || findNoteAnywhere(tokens);
    const mode = findModeAnywhere(tokens);
    if (!note) return refusal('transpose_needed_root', 'root', 'transpose needs a root note');
    params.root = note.pc;
    params.mode = mode ?? 'ionian';
    return finish('music', 'transpose', params, prose, confidence);
  }

  // MERGE: "merge" — needs a root+mode; seeds default
  if (op === 'merge') {
    const note = findNoteAnywhere(tokens);
    const mode = findModeAnywhere(tokens);
    if (!note) return refusal('merge_needed_root', 'root', 'merge needs a root note');
    params.root = note.pc;
    params.mode = mode ?? 'ionian';
    params.seedA = (params.seed as number) ?? 1;
    params.seedB = ((params.seed as number) ?? 1) + 1;
    return finish('music', 'merge', params, prose, confidence);
  }

  // TEMPO RAMP: "tempo ramp [from <a>] [to <b>] [in <steps> steps]"
  if (op === 'tempo_ramp') {
    // tokens like: tempo, ramp, from, 80, to, 160, in, 5, steps
    let bpmStart = 80,
      bpmEnd = 160;
    for (let k = 0; k < rest.length; k++) {
      if (rest[k] === 'from') {
        const n = readInt(rest, k + 1);
        if (n) bpmStart = n.value;
      }
      if (rest[k] === 'to') {
        const n = readInt(rest, k + 1);
        if (n) bpmEnd = n.value;
      }
      if (rest[k] === 'in' && rest[k + 2] === 'steps') {
        const n = readInt(rest, k + 1);
        if (n) params.steps = n.value;
      }
    }
    params.bpmStart = bpmStart;
    params.bpmEnd = bpmEnd;
    const note = findNoteAnywhere(tokens);
    const mode = findModeAnywhere(tokens);
    if (!note) return refusal('tempo_ramp_needed_root', 'root', 'tempo ramp needs a root note');
    params.root = note.pc;
    params.mode = mode ?? 'ionian';
    params.seed = (params.seed as number) ?? 42;
    return finish('music', 'tempo_ramp', params, prose, confidence);
  }

  // SCALE RUN: "run [a] <n> octave <note> <mode> scale"
  if (op === 'scale_run') {
    const note = findNoteAnywhere(tokens);
    const mode = findModeAnywhere(tokens);
    if (!note) return refusal('scale_run_needed_root', 'root', 'scale run needs a root note');
    params.root = note.pc;
    params.mode = mode ?? 'ionian';
    params.rhythm = (params.grid as string) ?? 'eighth';
    return finish('music', 'scale_run', params, prose, confidence);
  }

  // SCALE (info): "show <note> <mode> scale"
  if (op === 'scale') {
    const note = findNoteAnywhere(tokens);
    const mode = findModeAnywhere(tokens);
    if (!note) return refusal('scale_needed_root', 'root', 'scale needs a root note');
    params.root = note.pc;
    params.mode = mode ?? 'ionian';
    return finish('music', 'scale', params, prose, confidence);
  }

  // QUANTIZE: "quantize [to] [the] <grid> [generate ...]"
  if (op === 'quantize') {
    const grid = rest.find((t) => GRID_WORDS.has(t));
    if (!grid) return refusal('quantize_needed_grid', 'grid', 'quantize needs a grid (quarter/eighth/sixteenth)');
    params.grid = grid;
    const note = findNoteAnywhere(tokens);
    const mode = findModeAnywhere(tokens);
    if (!note) return refusal('quantize_needed_root', 'root', 'quantize needs a root note');
    params.root = note.pc;
    params.mode = mode ?? 'ionian';
    return finish('music', 'quantize', params, prose, confidence);
  }

  // GENERATE (default): "<verb> [a] <n> bar <note> <mode> [density] [grid] [seed]"
  // If no verb matched, still try to infer a generate from a note+mode anywhere.
  if (op === 'generate' || op === null) {
    const note = findNoteAnywhere(tokens);
    const mode = findModeAnywhere(tokens);
    if (!note) {
      return refusal('generate_needed_root', 'root', 'could not find a root note or recognized command');
    }
    params.root = note.pc;
    params.mode = mode ?? 'ionian';
    if (!op) confidence = 0.7; // inferred, not commanded
    return finish('music', 'generate', params, prose, confidence);
  }

  return refusal('unhandled_intent', 'operation', `no rule produced an operation from: "${prose}"`);
}

/** Scan the whole token stream for the first recognizable note. */
function findNoteAnywhere(tokens: string[]): { pc: number } | null {
  for (let k = 0; k < tokens.length; k++) {
    const r = readNote(tokens, k);
    if (r) return { pc: r.pc };
  }
  return null;
}

/** Scan the whole token stream for the first recognizable mode. */
function findModeAnywhere(tokens: string[]): string | null {
  for (let k = 0; k < tokens.length; k++) {
    const r = readMode(tokens, k);
    if (r) return r.mode;
  }
  return null;
}

function finish(
  kernel: string,
  operation: string,
  params: Record<string, unknown>,
  prose: string,
  confidence: number,
): IntentParseResult {
  return {
    ok: true,
    intent: { kernel, operation, params, prose, confidence: clamp01(confidence) },
  };
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}
