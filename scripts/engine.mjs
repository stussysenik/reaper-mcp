//! In-browser engine port (verified standalone). The same deterministic math as
//! ts/music + ts/intent, ported to plain JS so the static artifact executes a
//! producer's English in real time. Verified against the TS pipeline output.

// ── PRNG (splitmix64) ──────────────────────────────────────────────────────
function seedFromInt(seed) {
  let lo = seed >>> 0;
  let hi = (seed * 0x9e3779b9) >>> 0;
  if (lo === 0 && hi === 0) hi = 0x9e3779b9;
  return { hi, lo };
}
function nextU32(state) {
  const lo = (state.lo + 0x9e3779b9) >>> 0;
  const hi = (state.hi + 0x6c078965 + (lo < state.lo ? 1 : 0)) >>> 0;
  let z = lo;
  z = (z ^ (z >>> 16)) >>> 0;
  z = Math.imul(z, 0x85ebca6b) >>> 0;
  z = (z ^ (z >>> 13)) >>> 0;
  z = Math.imul(z, 0xc2b2ae35) >>> 0;
  z = (z ^ (z >>> 16)) >>> 0;
  return { value: z >>> 0, state: { hi, lo } };
}
const Rng = class {
  constructor(seed) { this.s = seedFromInt(seed); }
  nextU32() { const r = nextU32(this.s); this.s = r.state; return r.value; }
  nextFloat() { return this.nextU32() / 0x100000000; }
  nextInt(max) { return this.nextU32() % max; }
};

// ── Pitch / scale ───────────────────────────────────────────────────────────
const PITCH_NAME = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const QUARTER = 48, EIGHTH = 24, SIXTEENTH = 12;
const MODE_INTERVALS = {
  ionian: [2, 2, 1, 2, 2, 2, 1], dorian: [2, 1, 2, 2, 2, 1, 2], phrygian: [1, 2, 2, 2, 1, 2, 2],
  lydian: [2, 2, 2, 1, 2, 2, 1], mixolydian: [2, 2, 1, 2, 2, 1, 2], aeolian: [2, 1, 2, 2, 1, 2, 2],
  locrian: [1, 2, 2, 1, 2, 2, 2], majorPentatonic: [2, 2, 3, 2, 3], minorPentatonic: [3, 2, 2, 3, 2],
  blues: [3, 2, 1, 1, 3, 2], harmonicMinor: [2, 1, 2, 2, 1, 3, 1], melodicMinor: [2, 1, 2, 2, 2, 2, 1],
};
function scalePitchClasses(intervals, root) {
  const out = [root];
  let acc = root;
  for (const iv of intervals) { acc = (acc + iv) % 12; out.push(acc); }
  return out;
}
function degreeToMidi(scale, degree, rootNote) {
  const pcs = scalePitchClasses(scale.intervals, scale.root);
  const pc = pcs[((degree % pcs.length) + pcs.length) % pcs.length];
  const rootPc = rootNote % 12;
  const delta = (pc - rootPc + 12) % 12;
  return rootNote + delta;
}

// ── Factory ─────────────────────────────────────────────────────────────────
const DENSITY_CHANCE = { sparse: 0.35, medium: 0.6, dense: 0.85 };
const RHYTHM_TICKS = { quarter: QUARTER, eighth: EIGHTH, sixteenth: SIXTEENTH };
function generate(spec) {
  const rng = new Rng(spec.seed >>> 0);
  const totalTicks = spec.bars * spec.beatsPerBar * QUARTER;
  const grid = RHYTHM_TICKS[spec.rhythmUnit];
  const chance = DENSITY_CHANCE[spec.density];
  const notes = [];
  let tick = 0;
  while (tick < totalTicks) {
    if (rng.nextFloat() < chance) {
      const degree = rng.nextInt(spec.intervals.length);
      const pitch = degreeToMidi(spec, degree, spec.rootNote);
      let dur = grid;
      const roll = rng.nextFloat();
      if (roll > 0.8) dur = grid * 2; else if (roll > 0.7) dur = grid / 2;
      notes.push({ pitch, duration: dur, onset: tick, velocity: 80 + rng.nextInt(40) });
    }
    tick += grid;
  }
  return { notes, length: totalTicks };
}
function scaleRun(scale, rootMidi, octaves, rhythmTicks) {
  const notes = [];
  let tick = 0;
  const pcs = scalePitchClasses(scale.intervals, scale.root);
  for (let oct = 0; oct < octaves; oct++) {
    for (let deg = 0; deg < scale.intervals.length; deg++) {
      const pc = pcs[deg];
      const pitch = rootMidi + oct * 12 + ((pc - scale.root + 12) % 12);
      notes.push({ pitch, duration: rhythmTicks, onset: tick, velocity: 90 });
      tick += rhythmTicks;
    }
  }
  return { notes, length: tick };
}
function tempoRamp(spec, steps, bpmStart, bpmEnd) {
  const out = [];
  for (let i = 0; i < steps; i++) {
    const t = steps === 1 ? 0 : i / (steps - 1);
    const bpm = Math.round(bpmStart + (bpmEnd - bpmStart) * t);
    out.push({ tempoBpm: bpm, notes: generate(spec).notes.length });
  }
  return out;
}
function quantize(notes, grid) {
  return notes.map((n) => ({ ...n, onset: Math.round(n.onset / grid) * grid }));
}
function transpose(notes, semitones, length) {
  return { notes: notes.map((n) => ({ ...n, pitch: n.pitch + semitones })), length };
}

// ── Intent parser (deterministic English → params) ──────────────────────────
const NOTE_CLASS = { c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5, 'f#': 6, gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11 };
const MODE_ALIASES = { ionian: 'ionian', major: 'ionian', dorian: 'dorian', phrygian: 'phrygian', lydian: 'lydian', mixolydian: 'mixolydian', aeolian: 'aeolian', minor: 'aeolian', locrian: 'locrian', majorpentatonic: 'majorPentatonic', minorpentatonic: 'minorPentatonic', blues: 'blues', harmonicminor: 'harmonicMinor', melodicminor: 'melodicMinor' };
const GRID_WORDS = new Set(['quarter', 'eighth', 'sixteenth']);
const DENSITY_MAP = { sparse: 'sparse', medium: 'medium', dense: 'dense' };

function normalize(t) { return t.toLowerCase().replace(/[^a-z0-9#.\s]/g, ' ').replace(/\s+/g, ' ').trim(); }
function tokenize(prose) {
  const t = normalize(prose);
  const j = t.replace(/major pentatonic/g, 'majorpentatonic').replace(/minor pentatonic/g, 'minorpentatonic').replace(/harmonic minor/g, 'harmonicminor').replace(/melodic minor/g, 'melodicminor');
  return j.split(' ').filter((x) => x.length > 0);
}
function readNote(tokens, i) {
  const t = tokens[i];
  if (t === undefined) return null;
  if (t === 'a') {
    const next = tokens[i + 1];
    const introduces = next !== undefined && (NOTE_CLASS[next] !== undefined || Number.isInteger(Number(next)));
    if (introduces) return readNote(tokens, i + 1);
    return { pc: NOTE_CLASS['a'], next: i + 1 };
  }
  if (t === 'an' || t === 'the') return readNote(tokens, i + 1);
  const pc = NOTE_CLASS[t];
  if (pc !== undefined) return { pc, next: i + 1 };
  return null;
}
function readInt(tokens, i) { const t = tokens[i]; if (t === undefined) return null; const n = Number(t); return Number.isInteger(n) ? { value: n, next: i + 1 } : null; }
function readMode(tokens, i) { const m = MODE_ALIASES[tokens[i]]; return m ? { mode: m, next: i + 1 } : null; }
function leadingVerb(tokens) {
  const t = tokens[0];
  if (['generate', 'make', 'create', 'build'].includes(t)) return 'generate';
  if (t === 'quantize' || t === 'quantise') return 'quantize';
  if (['transpose', 'shift', 'pitch'].includes(t)) return 'transpose';
  if (['merge', 'combine', 'mix'].includes(t)) return 'merge';
  if (t === 'run' || t === 'play') return 'scale_run';
  if (t === 'tempo') return 'tempo_ramp';
  if (['show', 'list', 'what', 'give'].includes(t)) return 'scale';
  return null;
}
function findNoteAnywhere(tokens) { for (let k = 0; k < tokens.length; k++) { const r = readNote(tokens, k); if (r) return { pc: r.pc }; } return null; }
function findModeAnywhere(tokens) { for (let k = 0; k < tokens.length; k++) { const r = readMode(tokens, k); if (r) return r.mode; } return null; }

function parseIntent(prose) {
  if (typeof prose !== 'string' || prose.trim().length === 0) return { ok: false, rule: 'empty_input' };
  const tokens = tokenize(prose);
  if (tokens.length === 0) return { ok: false, rule: 'no_tokens' };
  const verb = leadingVerb(tokens);
  const params = {};
  let op = verb;
  let confidence = verb ? 1 : 0.6;
  const rest = tokens.slice(verb ? 1 : 0);
  for (let k = 0; k < rest.length; k++) {
    const t = rest[k];
    if (t === 'bar' || t === 'bars') { const p = readInt(rest, k - 1); if (p && k > 0) params.bars = p.value; }
    else if (t === 'beat' || t === 'beats') { const p = readInt(rest, k - 1); if (p && k > 0) params.beatsPerBar = p.value; }
    else if (t === 'seed') { const n = readInt(rest, k + 1); if (n) params.seed = n.value; }
    else if (DENSITY_MAP[t]) params.density = DENSITY_MAP[t];
    else if (GRID_WORDS.has(t) || GRID_WORDS.has(t.replace(/s$/, ''))) params.grid = t.replace(/s$/, '');
    else if (t === 'octave' || t === 'octaves') { const p = readInt(rest, k - 1); if (p && k > 0) params.octaves = p.value; }
  }
  const makeSpecFromParams = (overrides = {}) => {
    const root = params.root, mode = params.mode || 'ionian';
    if (MODE_INTERVALS[mode] === undefined) return { ok: false, reason: 'unknown mode' };
    return { ok: true, spec: { seed: params.seed ?? 0, root, intervals: MODE_INTERVALS[mode], bars: params.bars ?? 4, beatsPerBar: params.beatsPerBar ?? 4, density: params.density || 'medium', rootNote: 60, rhythmUnit: params.rhythmUnit || 'eighth', ...overrides } };
  };

  if (op === 'transpose') {
    let dir = 1, i = 0;
    if (rest[0] === 'down') { dir = -1; i = 1; } else if (rest[0] === 'up') { i = 1; }
    const semi = readInt(rest, i);
    if (!semi) return { ok: false, rule: 'transpose_needed_semitones' };
    const note = findNoteAnywhere(tokens), mode = findModeAnywhere(tokens);
    if (!note) return { ok: false, rule: 'transpose_needed_root' };
    params.root = note.pc; params.mode = mode ?? 'ionian'; params.semitones = dir * semi.value;
    return { ok: true, intent: { kernel: 'music', operation: 'transpose', params, prose, confidence } };
  }
  if (op === 'merge') {
    const note = findNoteAnywhere(tokens), mode = findModeAnywhere(tokens);
    if (!note) return { ok: false, rule: 'merge_needed_root' };
    params.root = note.pc; params.mode = mode ?? 'ionian';
    return { ok: true, intent: { kernel: 'music', operation: 'merge', params, prose, confidence } };
  }
  if (op === 'tempo_ramp') {
    let bpmStart = 80, bpmEnd = 160;
    for (let k = 0; k < rest.length; k++) {
      if (rest[k] === 'from') { const n = readInt(rest, k + 1); if (n) bpmStart = n.value; }
      if (rest[k] === 'to') { const n = readInt(rest, k + 1); if (n) bpmEnd = n.value; }
      if (rest[k] === 'in' && rest[k + 2] === 'steps') { const n = readInt(rest, k + 1); if (n) params.steps = n.value; }
    }
    const note = findNoteAnywhere(tokens), mode = findModeAnywhere(tokens);
    if (!note) return { ok: false, rule: 'tempo_ramp_needed_root' };
    params.root = note.pc; params.mode = mode ?? 'ionian'; params.bpmStart = bpmStart; params.bpmEnd = bpmEnd;
    return { ok: true, intent: { kernel: 'music', operation: 'tempo_ramp', params, prose, confidence } };
  }
  if (op === 'scale_run') {
    const note = findNoteAnywhere(tokens), mode = findModeAnywhere(tokens);
    if (!note) return { ok: false, rule: 'scale_run_needed_root' };
    params.root = note.pc; params.mode = mode ?? 'ionian';
    return { ok: true, intent: { kernel: 'music', operation: 'scale_run', params, prose, confidence } };
  }
  if (op === 'scale') {
    const note = findNoteAnywhere(tokens), mode = findModeAnywhere(tokens);
    if (!note) return { ok: false, rule: 'scale_needed_root' };
    params.root = note.pc; params.mode = mode ?? 'ionian';
    return { ok: true, intent: { kernel: 'music', operation: 'scale', params, prose, confidence } };
  }
  if (op === 'quantize') {
    const grid = rest.find((t) => GRID_WORDS.has(t));
    if (!grid) return { ok: false, rule: 'quantize_needed_grid' };
    params.grid = grid;
    const note = findNoteAnywhere(tokens), mode = findModeAnywhere(tokens);
    if (!note) return { ok: false, rule: 'quantize_needed_root' };
    params.root = note.pc; params.mode = mode ?? 'ionian';
    return { ok: true, intent: { kernel: 'music', operation: 'quantize', params, prose, confidence } };
  }
  if (op === 'generate' || op === null) {
    const note = findNoteAnywhere(tokens), mode = findModeAnywhere(tokens);
    if (!note) return { ok: false, rule: 'generate_needed_root' };
    params.root = note.pc; params.mode = mode ?? 'ionian';
    if (!op) confidence = 0.7;
    return { ok: true, intent: { kernel: 'music', operation: 'generate', params, prose, confidence } };
  }
  return { ok: false, rule: 'unhandled_intent' };
}

// ── Execute an intent through the factory ────────────────────────────────────
function executeIntent(intent) {
  const { operation, params } = intent;
  const scale = { root: params.root, intervals: MODE_INTERVALS[params.mode || 'ionian'] };
  const spec = { seed: params.seed ?? 0, root: params.root, intervals: MODE_INTERVALS[params.mode || 'ionian'], bars: params.bars ?? 4, beatsPerBar: params.beatsPerBar ?? 4, density: params.density || 'medium', rootNote: 60, rhythmUnit: params.rhythmUnit || 'eighth' };
  switch (operation) {
    case 'generate': {
      const p = generate(spec);
      return ok({ notes: p.notes.map(n => ({ ...n, pitchName: PITCH_NAME[n.pitch % 12] })), length: p.length });
    }
    case 'scale_run': {
      const rhythm = RHYTHM_TICKS[params.rhythmUnit || 'eighth'];
      const p = scaleRun(scale, 60, params.octaves ?? 2, rhythm);
      return ok({ notes: p.notes.map(n => ({ ...n, pitchName: PITCH_NAME[n.pitch % 12] })), length: p.length });
    }
    case 'tempo_ramp':
      return ok(tempoRamp(spec, params.steps ?? 5, params.bpmStart ?? 80, params.bpmEnd ?? 160));
    case 'scale':
      return ok({ pitchClasses: scalePitchClasses(scale.intervals, scale.root), names: scalePitchClasses(scale.intervals, scale.root).map(pc => PITCH_NAME[pc]) });
    case 'quantize': {
      const p = generate(spec);
      const q = quantize(p.notes, RHYTHM_TICKS[params.grid || 'eighth']);
      return ok({ notes: q.map(n => ({ ...n, pitchName: PITCH_NAME[n.pitch % 12] })), length: p.length });
    }
    case 'transpose': {
      const p = generate(spec);
      const t = transpose(p.notes, params.semitones, p.length);
      return ok({ notes: t.notes.map(n => ({ ...n, pitchName: PITCH_NAME[n.pitch % 12] })), length: t.length });
    }
    case 'merge': {
      const a = generate({ ...spec, seed: params.seedA ?? 1 });
      const b = generate({ ...spec, seed: (params.seedB ?? 2) });
      return ok({ notes: [...a.notes, ...b.notes].map(n => ({ ...n, pitchName: PITCH_NAME[n.pitch % 12] })), length: Math.max(a.length, b.length) });
    }
    default:
      return { ok: false, rule: 'unknown_operation', msg: operation };
  }
}
function ok(value) { return { ok: true, value }; }

export function runProse(prose) {
  const parsed = parseIntent(prose);
  if (!parsed.ok) return { ok: false, refusal: { rule: parsed.rule, msg: parsed.msg || '' } };
  return executeIntent(parsed.intent);
}

// Self-test when run directly: reproduce the embedded generate step.
if (import.meta.url === `file://${process.argv[1]}`) {
  const r = runProse('generate a C minor pentatonic, 4 bars, sparse');
  console.log('notes:', r.value.notes.length, 'length:', r.value.length, 'first:', JSON.stringify(r.value.notes[0]));
}
