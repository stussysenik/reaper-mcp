//! Muscle-memory engine. Repetition with measured progress, not hope. Drills are
//! deterministic given a seed, so a practice session is reproducible and progress is
//! comparable across sittings. The engine tracks tempo ramps, take comparison, and
//! pattern recall — the things that build production muscle memory.

import { Rng } from '../music/prng.ts';
import { type Pattern, parsePattern, type NoteSpec } from '../music/note.ts';
import { type Scale, scaleDegree, parseScale } from '../music/scale.ts';
import { type MidiNote, parseMidiNote, type PitchClass } from '../music/pitch.ts';
import { QUARTER_TICKS, type Duration } from '../music/duration.ts';
import { generate, type FactorySpec, makeSpec } from '../music/factory.ts';

export interface DrillResult {
  readonly pattern: Pattern;
  readonly tempoBpm: number;
  readonly seed: number;
  readonly notes: number;
}

/** A tempo-ramp drill: generate the same spec at increasing tempos. Pure. */
export function tempoRamp(spec: FactorySpec, steps: number, bpmStart: number, bpmEnd: number): DrillResult[] {
  const results: DrillResult[] = [];
  for (let i = 0; i < steps; i++) {
    const t = steps === 1 ? 0 : i / (steps - 1);
    const bpm = Math.round(bpmStart + (bpmEnd - bpmStart) * t);
    results.push({ pattern: generate(spec), tempoBpm: bpm, seed: typeof spec.seed === 'number' ? spec.seed : 0, notes: 0 });
  }
  return results;
}

/** A pattern-recall drill: reproduce a target pattern from memory. Pure generator. */
export function recallDrill(spec: FactorySpec): { target: Pattern; seed: FactorySpec['seed'] } {
  return { target: generate(spec), seed: spec.seed };
}

/** Compare a take against a target. Pure. Returns per-note accuracy. */
export function compareTake(target: Pattern, take: Pattern): {
  pitchAccuracy: number; // 0–1
  onsetAccuracy: number; // 0–1
  notesMatched: number;
  totalTarget: number;
} {
  if (target.notes.length === 0) return { pitchAccuracy: 1, onsetAccuracy: 1, notesMatched: 0, totalTarget: 0 };
  let matched = 0;
  let onsetErr = 0;
  for (const tn of target.notes) {
    const found = take.notes.find((n) => n.pitch === tn.pitch && Math.abs(n.onset - tn.onset) <= QUARTER_TICKS / 4);
    if (found) {
      matched++;
      onsetErr += Math.abs(found.onset - tn.onset);
    }
  }
  return {
    pitchAccuracy: matched / target.notes.length,
    onsetAccuracy: matched === 0 ? 0 : 1 - onsetErr / (matched * (target.length || 1)),
    notesMatched: matched,
    totalTarget: target.notes.length,
  };
}

/** A scale-run drill: ascend/descend a scale across octaves. Pure. */
export function scaleRun(scale: Scale, rootMidi: MidiNote, octaves: number, rhythmTicks: Duration): Pattern {
  const specs: NoteSpec[] = [];
  let tick: Duration = 0 as Duration;
  for (let oct = 0; oct < octaves; oct++) {
    for (let deg = 0; deg < scale.intervals.length; deg++) {
      const pc = scaleDegree(scale, deg);
      const pitch = parseMidiNote(rootMidi + oct * 12 + (pc - scale.root + 12) % 12);
      if (pitch.ok) {
        specs.push({ pitch: pitch.value!, duration: rhythmTicks, onset: tick, velocity: 90 });
        tick = (tick + rhythmTicks) as Duration;
      }
    }
  }
  return parsePattern(specs).value!;
}

/** Session progress: compare two sittings. Pure. */
export function progressBetween(a: DrillResult[], b: DrillResult[]): {
  tempoDelta: number;
  noteCountDelta: number;
  avgTempoA: number;
  avgTempoB: number;
} {
  const avgA = a.reduce((s, r) => s + r.tempoBpm, 0) / (a.length || 1);
  const avgB = b.reduce((s, r) => s + r.tempoBpm, 0) / (b.length || 1);
  return {
    tempoDelta: Math.round(avgB - avgA),
    noteCountDelta: (b.at(-1)?.notes ?? 0) - (a.at(-1)?.notes ?? 0),
    avgTempoA: Math.round(avgA),
    avgTempoB: Math.round(avgB),
  };
}
