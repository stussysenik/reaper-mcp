//! Agentic outcome-driven loop. An agent that works toward a named musical goal using
//! the factory + memory tools. Evidence-driven planning, named refusals, deterministic
//! steps. The agent never invents — every action traces to a tool outcome, every refusal
//! names its rule and path.

import { type FactorySpec, generate, makeSpec } from '../music/factory.ts';
import { type Pattern, parsePattern } from '../music/note.ts';
import { quantize, merge } from '../music/transform.ts';
import { transposePattern } from '../music/note.ts';
import { type Scale, parseScale } from '../music/scale.ts';
import { type MidiNote, parseMidiNote, type PitchClass } from '../music/pitch.ts';
import { type Duration } from '../music/duration.ts';

export type Goal =
  | { kind: 'generate'; seed: number | string; root: PitchClass; mode: string; bars: number }
  | { kind: 'quantize'; seed: number | string; root: PitchClass; mode: string; grid: Duration }
  | { kind: 'merge'; seedA: number; seedB: number; root: PitchClass; mode: string }
  | { kind: 'transpose'; seed: number | string; root: PitchClass; mode: string; semitones: number };

export interface AgentStep {
  readonly action: string;
  readonly input: unknown;
  readonly output: unknown;
}

export interface AgentResult {
  readonly goal: Goal;
  readonly ok: boolean;
  readonly steps: readonly AgentStep[];
  readonly result?: Pattern;
  readonly refusal?: { rule: string; path: string };
}

/** A named refusal. Invalid work never touches the result; the refusal is returned. */
function refusal(rule: string, path: string): { rule: string; path: string } {
  return { rule, path };
}

/** Resolve a goal into a FactorySpec, or refuse. Pure-ish (spec construction). */
function resolveSpec(seed: number | string, root: PitchClass, mode: string, bars: number = 4): { spec?: FactorySpec; refusal?: { rule: string; path: string } } {
  const spec = makeSpec({ seed, root, mode: mode as any, bars });
  if (!spec.ok) return { refusal: refusal('invalid_spec', spec.reason ?? 'unknown') };
  return { spec: spec.value! };
}

/** Execute a goal deterministically. Each step is a pure tool application. Pure. */
export function runGoal(goal: Goal): AgentResult {
  const steps: AgentStep[] = [];
  const record = (action: string, input: unknown, output: unknown) => steps.push({ action, input, output });

  switch (goal.kind) {
    case 'generate': {
      const r = resolveSpec(goal.seed, goal.root, goal.mode, goal.bars);
      if (r.refusal) return { goal, ok: false, steps, refusal: r.refusal };
      const spec = r.spec!;
      const p = generate(spec);
      record('generate', { seed: goal.seed, root: goal.root, mode: goal.mode, bars: goal.bars }, { notes: p.notes.length });
      return { goal, ok: true, steps, result: p };
    }

    case 'quantize': {
      const r = resolveSpec(goal.seed, goal.root, goal.mode);
      if (r.refusal) return { goal, ok: false, steps, refusal: r.refusal };
      const p = generate(r.spec!);
      record('generate', { seed: goal.seed }, { notes: p.notes.length });
      const q = quantize(p, goal.grid);
      if (!q.ok) return { goal, ok: false, steps, refusal: refusal('quantize_failed', q.reason!) };
      record('quantize', { grid: goal.grid }, { notes: q.value!.notes.length });
      return { goal, ok: true, steps, result: q.value! };
    }

    case 'merge': {
      const ra = resolveSpec(goal.seedA, goal.root, goal.mode);
      if (ra.refusal) return { goal, ok: false, steps, refusal: ra.refusal };
      const rb = resolveSpec(goal.seedB, goal.root, goal.mode);
      if (rb.refusal) return { goal, ok: false, steps, refusal: rb.refusal };
      const pa = generate(ra.spec!);
      const pb = generate(rb.spec!);
      record('generate', { seedA: goal.seedA, seedB: goal.seedB }, { notesA: pa.notes.length, notesB: pb.notes.length });
      const m = merge(pa, pb);
      if (!m.ok) return { goal, ok: false, steps, refusal: refusal('merge_failed', m.reason!) };
      record('merge', {}, { notes: m.value!.notes.length });
      return { goal, ok: true, steps, result: m.value! };
    }

    case 'transpose': {
      const r = resolveSpec(goal.seed, goal.root, goal.mode);
      if (r.refusal) return { goal, ok: false, steps, refusal: r.refusal };
      const p = generate(r.spec!);
      record('generate', { seed: goal.seed }, { notes: p.notes.length });
      const t = transposePattern(p, goal.semitones);
      if (!t.ok) return { goal, ok: false, steps, refusal: refusal('transpose_refused', t.reason!) };
      record('transpose', { semitones: goal.semitones }, { notes: t.value!.notes.length });
      return { goal, ok: true, steps, result: t.value! };
    }
  }
}
