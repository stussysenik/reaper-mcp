//! The music kernel — the first verified domain. Wraps the constructive music
//! core (factory, transforms, memory) behind the universal Kernel interface so
//! the intent/session/eval layers can drive music tech-agnostically.
//!
//! Every operation here maps to an existing pure function in ts/music/. The
//! kernel adds Gate 1 (parse raw params into constructive input) and a closed
//! operation set. No new music logic lives here — this is an adapter.

import { generate, makeSpec, type FactorySpec } from '../music/factory.ts';
import { quantize, merge } from '../music/transform.ts';
import { transposePattern, type Pattern } from '../music/note.ts';
import { parseScale, scalePitchClasses, mode, type Scale, type ModeName } from '../music/scale.ts';
import { parseMidiNote, parsePitchClass, pitchClassName, type PitchClass, type MidiNote } from '../music/pitch.ts';
import { QUARTER_TICKS, EIGHTH_TICKS, SIXTEENTH_TICKS, type Duration } from '../music/duration.ts';
import { tempoRamp, scaleRun } from '../memory/drill.ts';
import type { ParseResult } from '../music/pitch.ts';
import { type Kernel, type KernelResult, okResult, failResult } from './kernel.ts';

/**
 * Lift a refusal from one ParseResult shape to another. Under
 * `exactOptionalPropertyTypes`, `ParseResult<A>` is not assignable to
 * `ParseResult<B>` even in the error branch, so an early `return spec;` is
 * illegal. This builds a fresh refusal of the right shape, naming the reason.
 */
function failOf<T>(reason: string | undefined): ParseResult<T> {
  return { ok: false, reason: reason ?? 'unknown error' };
}

const GRID: Record<string, Duration> = {
  quarter: QUARTER_TICKS as Duration,
  eighth: EIGHTH_TICKS as Duration,
  sixteenth: SIXTEENTH_TICKS as Duration,
};

/** Serialize a Pattern to a plain, JSON-safe shape for transport/ledger. */
export function serializePattern(p: Pattern): unknown {
  return {
    notes: p.notes.map((n) => ({
      pitch: n.pitch,
      pitchName: pitchClassName(parsePitchClass(n.pitch % 12).value!),
      onset: n.onset,
      duration: n.duration,
      velocity: n.velocity,
    })),
    length: p.length,
  };
}

function parseGrid(raw: unknown): ParseResult<Duration> {
  const g = typeof raw === 'string' ? GRID[raw] : undefined;
  return g === undefined
    ? { ok: false, reason: `unknown grid '${raw}'; expected one of quarter, eighth, sixteenth` }
    : { ok: true, value: g };
}

/** Build a FactorySpec from raw params, or refuse. Gate 1 for spec-driven ops. */
function parseSpec(raw: Record<string, unknown>): ParseResult<FactorySpec> {
  if (typeof raw.root !== 'number') return { ok: false, reason: `root is required (pitch class 0–11)` };
  const rootMidi: MidiNote | undefined =
    typeof raw.rootMidi === 'number' ? parseMidiNote(raw.rootMidi).value : undefined;
  if (typeof raw.rootMidi === 'number' && rootMidi === undefined) {
    return { ok: false, reason: `rootMidi out of range 0–127, got ${raw.rootMidi}` };
  }
  const base = {
    seed: (raw.seed ?? 0) as number | string,
    root: raw.root as PitchClass,
    mode: (raw.mode ?? 'ionian') as ModeName,
    bars: (raw.bars ?? 4) as number,
    beatsPerBar: (raw.beatsPerBar ?? 4) as number,
    density: raw.density as FactorySpec['density'],
    rhythmUnit: raw.rhythmUnit as FactorySpec['rhythmUnit'],
  };
  const spec = rootMidi === undefined ? makeSpec(base) : makeSpec({ ...base, rootMidi });
  return spec;
}

/** Build a Scale from raw params, or refuse. Gate 1 for scale-driven ops. */
function parseScaleReq(raw: Record<string, unknown>): ParseResult<Scale> {
  if (typeof raw.root !== 'number') return { ok: false, reason: `root is required (pitch class 0–11)` };
  return mode(raw.root as PitchClass, (raw.mode ?? 'ionian') as ModeName);
}

/** A spec plus a semitones shift — input to the transpose op. */
interface TransposeInput {
  readonly spec: FactorySpec;
  readonly semitones: number;
}

function parseTranspose(raw: Record<string, unknown>): ParseResult<TransposeInput> {
  const spec = parseSpec(raw);
  if (!spec.ok) return failOf<TransposeInput>(spec.reason);
  if (typeof raw.semitones !== 'number') return { ok: false, reason: `semitones is required` };
  return { ok: true, value: { spec: spec.value!, semitones: raw.semitones } };
}

/** Two specs — input to the merge op. */
interface MergeInput {
  readonly a: FactorySpec;
  readonly b: FactorySpec;
}

function parseMerge(raw: Record<string, unknown>): ParseResult<MergeInput> {
  const root = typeof raw.root === 'number' ? raw.root : undefined;
  if (root === undefined) return { ok: false, reason: `root is required` };
  const rootPc = parsePitchClass(root);
  if (!rootPc.ok) return failOf<MergeInput>(rootPc.reason);
  const make = (seed: unknown) =>
    makeSpec({ seed: (seed ?? 0) as number, root: rootPc.value!, mode: (raw.mode ?? 'ionian') as ModeName });
  const a = make(raw.seedA);
  if (!a.ok) return failOf<MergeInput>(a.reason);
  const b = make(raw.seedB);
  if (!b.ok) return failOf<MergeInput>(b.reason);
  return { ok: true, value: { a: a.value!, b: b.value! } };
}

interface ScaleRunInput {
  readonly scale: Scale;
  readonly octaves: number;
  readonly rhythm: Duration;
}

function parseScaleRun(raw: Record<string, unknown>): ParseResult<ScaleRunInput> {
  const scale = parseScaleReq(raw);
  if (!scale.ok) return failOf<ScaleRunInput>(scale.reason);
  const rhythm = parseGrid(raw.rhythm ?? 'eighth');
  if (!rhythm.ok) return failOf<ScaleRunInput>(rhythm.reason);
  return { ok: true, value: { scale: scale.value!, octaves: (raw.octaves ?? 2) as number, rhythm: rhythm.value! } };
}

interface TempoRampInput {
  readonly spec: FactorySpec;
  readonly steps: number;
  readonly bpmStart: number;
  readonly bpmEnd: number;
}

function parseTempoRamp(raw: Record<string, unknown>): ParseResult<TempoRampInput> {
  const spec = parseSpec(raw);
  if (!spec.ok) return failOf<TempoRampInput>(spec.reason);
  return {
    ok: true,
    value: {
      spec: spec.value!,
      steps: (raw.steps ?? 5) as number,
      bpmStart: (raw.bpmStart ?? 80) as number,
      bpmEnd: (raw.bpmEnd ?? 160) as number,
    },
  };
}

interface QuantizeInput {
  readonly spec: FactorySpec;
  readonly grid: Duration;
}

function parseQuantize(raw: Record<string, unknown>): ParseResult<QuantizeInput> {
  const spec = parseSpec(raw);
  if (!spec.ok) return failOf<QuantizeInput>(spec.reason);
  const grid = parseGrid(raw.grid ?? 'eighth');
  if (!grid.ok) return failOf<QuantizeInput>(grid.reason);
  return { ok: true, value: { spec: spec.value!, grid: grid.value! } };
}

// ── Operation table. Closed set — the only extension point for this kernel. ──

function runGenerate(spec: FactorySpec): KernelResult {
  return okResult(serializePattern(generate(spec)));
}

function runQuantize(args: QuantizeInput): KernelResult {
  const p = generate(args.spec);
  const q = quantize(p, args.grid);
  return q.ok ? okResult(serializePattern(q.value!)) : failResult(q.reason!);
}

function runTranspose(input: TransposeInput): KernelResult {
  const p = generate(input.spec);
  const t = transposePattern(p, input.semitones);
  return t.ok ? okResult(serializePattern(t.value!)) : failResult(t.reason!);
}

function runMerge(input: MergeInput): KernelResult {
  const m = merge(generate(input.a), generate(input.b));
  return m.ok ? okResult(serializePattern(m.value!)) : failResult(m.reason!);
}

function runScaleRun(input: ScaleRunInput): KernelResult {
  const c4 = parseMidiNote(60).value!;
  return okResult(serializePattern(scaleRun(input.scale, c4, input.octaves, input.rhythm)));
}

function runTempoRamp(input: TempoRampInput): KernelResult {
  const ramp = tempoRamp(input.spec, input.steps, input.bpmStart, input.bpmEnd);
  return okResult(ramp.map((r) => ({ tempoBpm: r.tempoBpm, notes: r.pattern.notes.length })));
}

function runScale(scale: Scale): KernelResult {
  const pcs = scalePitchClasses(scale);
  return okResult({ pitchClasses: pcs, names: pcs.map((pc) => pitchClassName(pc)) });
}

/**
 * The music kernel. One verified domain behind the universal interface.
 * `parse` validates the shared bits (root/mode); each operation re-validates
 * its own shape. Determinism is inherited from the underlying pure core.
 */
export const musicKernel: Kernel = {
  name: 'music',
  description:
    'Deterministic music factory: constructive music-theory core (scales, patterns, transforms, muscle-memory drills).',

  operations: [
    { name: 'generate', description: 'Generate a deterministic pattern from a seed + scale spec.' },
    { name: 'quantize', description: 'Generate then quantize to a grid. Preserves note count.' },
    { name: 'transpose', description: 'Generate then transpose by semitones. Refuses out-of-range.' },
    { name: 'merge', description: 'Merge two generated patterns into one.' },
    { name: 'scale_run', description: 'Ascending scale run across octaves.' },
    { name: 'tempo_ramp', description: 'Tempo-ramp drill: same spec at increasing BPM.' },
    { name: 'scale', description: 'List the pitch classes of a named scale.' },
  ],

  parse(raw: unknown): ParseResult<unknown> {
    const p = (raw ?? {}) as Record<string, unknown>;
    if (p.root !== undefined) {
      const r = parsePitchClass(p.root as number);
      if (!r.ok) return r;
    }
    if (p.mode !== undefined) {
      const spec = makeSpec({ seed: 0, root: (p.root ?? 0) as PitchClass, mode: p.mode as ModeName });
      if (!spec.ok) return failOf<unknown>(spec.reason);
    }
    return { ok: true, value: p };
  },

  run(operation: string, raw: unknown): KernelResult {
    const p = (raw ?? {}) as Record<string, unknown>;
    switch (operation) {
      case 'generate': {
        const s = parseSpec(p);
        return s.ok ? runGenerate(s.value!) : failResult(s.reason!);
      }
      case 'quantize': {
        const s = parseQuantize(p);
        return s.ok ? runQuantize(s.value!) : failResult(s.reason!);
      }
      case 'transpose': {
        const s = parseTranspose(p);
        return s.ok ? runTranspose(s.value!) : failResult(s.reason!);
      }
      case 'merge': {
        const s = parseMerge(p);
        return s.ok ? runMerge(s.value!) : failResult(s.reason!);
      }
      case 'scale_run': {
        const s = parseScaleRun(p);
        return s.ok ? runScaleRun(s.value!) : failResult(s.reason!);
      }
      case 'tempo_ramp': {
        const s = parseTempoRamp(p);
        return s.ok ? runTempoRamp(s.value!) : failResult(s.reason!);
      }
      case 'scale': {
        const s = parseScaleReq(p);
        return s.ok ? runScale(s.value!) : failResult(s.reason!);
      }
      default:
        return failResult(`unknown operation '${operation}' on kernel 'music'`);
    }
  },
};
