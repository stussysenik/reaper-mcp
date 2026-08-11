//! REAPER bridge. The boundary between the DAW-agnostic constructive core and REAPER.
//! This is the only module that knows REAPER exists. It parses REAPER's unstructured
//! state (track lists, MIDI items, FX chains) into constructive types, and emits
//! constructive types back to REAPER as actions (create track, add note, set FX).
//!
//! Transport: python-reapy distant API. The bridge sends JSON commands to a small
//! Python helper (scripts/reaper_bridge.py) that calls reapy. The bridge itself stays
//! pure and testable — command construction is separate from command execution.

import { type Pattern, type Note, parsePattern } from '../music/note.ts';
import { type MidiNote, parseMidiNote, pitchClassOf, octaveOf, type PitchClass } from '../music/pitch.ts';
import { type Duration, TICKS_PER_QUARTER } from '../music/duration.ts';

export interface ReaperCommand {
  readonly action: string;
  readonly payload: Record<string, unknown>;
}

export interface ReaperNote {
  readonly pitch: number;
  readonly start: number; // seconds
  readonly length: number; // seconds
  readonly velocity: number;
}

/** Convert a constructive Pattern (tick-based) to REAPER notes (second-based) at a tempo. Pure. */
export function patternToReaperNotes(pattern: Pattern, bpm: number): ReaperNote[] {
  const secPerTick = 60 / (bpm * TICKS_PER_QUARTER);
  return pattern.notes.map((n) => ({
    pitch: n.pitch,
    start: n.onset * secPerTick,
    length: n.duration * secPerTick,
    velocity: n.velocity,
  }));
}

/** Convert REAPER notes (second-based) back to a tick-based Pattern. Pure. */
export function reaperNotesToPattern(notes: readonly ReaperNote[], bpm: number, lengthTicks: Duration): Pattern | null {
  const tickPerSec = (bpm * TICKS_PER_QUARTER) / 60;
  const specs = notes.map((n) => ({
    pitch: parseMidiNote(n.pitch),
    duration: Math.round(n.length * tickPerSec),
    onset: Math.round(n.start * tickPerSec),
    velocity: n.velocity,
  }));
  const bad = specs.find((s) => !s.pitch.ok);
  if (bad) return null;
  const result = parsePattern(
    specs.map((s) => ({ pitch: s.pitch.value!, duration: Math.max(1, s.duration) as Duration, onset: Math.max(0, s.onset) as Duration, velocity: s.velocity })),
    { length: lengthTicks },
  );
  return result.ok ? result.value! : null;
}

/** Build a command to create a track. Pure. */
export function cmdCreateTrack(name: string): ReaperCommand {
  return { action: 'create_track', payload: { name } };
}

/** Build a command to add a MIDI item with notes to a track. Pure. */
export function cmdAddMidiItem(trackName: string, notes: ReaperNote[], bpm: number): ReaperCommand {
  return { action: 'add_midi_item', payload: { track: trackName, notes, bpm } };
}

/** Build a command to set track volume (dB). Pure. */
export function cmdSetVolume(trackName: string, db: number): ReaperCommand {
  return { action: 'set_volume', payload: { track: trackName, db } };
}

/** Build a command to add FX to a track. Pure. */
export function cmdAddFx(trackName: string, fxName: string): ReaperCommand {
  return { action: 'add_fx', payload: { track: trackName, fx: fxName } };
}

/** Build a command to set tempo. Pure. */
export function cmdSetTempo(bpm: number): ReaperCommand {
  return { action: 'set_tempo', payload: { bpm } };
}

/** Build a command to render the project. Pure. */
export function cmdRender(outputPath: string): ReaperCommand {
  return { action: 'render', payload: { output: outputPath } };
}

/** Serialize a command to JSON for the Python bridge. Pure. */
export function serializeCommand(cmd: ReaperCommand): string {
  return JSON.stringify(cmd);
}

/** Serialize a batch of commands. Pure. */
export function serializeBatch(cmds: readonly ReaperCommand[]): string {
  return JSON.stringify({ batch: cmds });
}
