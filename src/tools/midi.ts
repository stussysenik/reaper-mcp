import { z } from "zod";
import { evalLua, luaVal, q, undo, withResolve } from "../bridge.js";
import { ToolDef, runLua, trackSel } from "./util.js";
import { NoteSpec, euclid, parseChord, parseDrumGrid, toMidi } from "./notes.js";

const noteSchema = z.object({
  pitch: z.union([z.string(), z.number()]).describe("'C4'/'Db3'/'F#5' or MIDI 0-127"),
  startBeat: z.number().min(0).describe("beats from the clip start (quarter-note beats)"),
  durBeats: z.number().positive(),
  vel: z.number().int().min(1).max(127).optional(),
  chan: z.number().int().min(0).max(15).optional(),
});

const INSERT = `
local t0 = reaper.TimeMap2_beatsToTime(0, 0, BAR - 1)
local q0 = reaper.TimeMap2_timeToQN(0, t0)
local item = reaper.CreateNewMIDIItemInProj(tr, t0, reaper.TimeMap2_QNToTime(0, q0 + LEN), false)
local take = reaper.GetActiveTake(item)
for _, nt in ipairs(NOTES) do
  reaper.MIDI_InsertNote(take, false, false,
    reaper.MIDI_GetPPQPosFromProjQN(take, q0 + nt.startBeat),
    reaper.MIDI_GetPPQPosFromProjQN(take, q0 + nt.startBeat + nt.durBeats),
    nt.chan or 0, nt.pitch, nt.vel or 96, true)
end
reaper.MIDI_Sort(take)
return { bar = BAR, notes = #NOTES }`;

function insertCode(track: string | number, atBar: number, lengthBeats: number, notes: NoteSpec[]): string {
  const specs = notes.map(n => ({ ...n, pitch: toMidi(n.pitch as string | number) }));
  return undo(`write midi ${track}`,
    withResolve(`local tr = resolve(${q(String(track))})
if not tr then
  local idx = reaper.CountTracks(0)
  reaper.InsertTrackAtIndex(idx, false)
  tr = reaper.GetTrack(0, idx)
end
local BAR = ${atBar}
local LEN = ${lengthBeats}
local NOTES = ${luaVal(specs)}
${INSERT}`));
}

export const midiTools: ToolDef[] = [
  {
    name: "midi_write",
    description:
      `The composer's pen: drop a MIDI clip of exact notes onto a track.
Notes are quarter-note beats from the clip start; clip begins at "atBar" (1-based).
Track is auto-created if missing. Use for basslines, toplines, anything specific.`,
    schema: {
      track: trackSel,
      atBar: z.number().int().min(1).default(1),
      lengthBeats: z.number().positive().optional().describe("clip length; defaults to last note end"),
      notes: z.array(noteSchema).min(1),
    },
    run: async ({ track, atBar, lengthBeats, notes }) => {
      const specs = notes as unknown as NoteSpec[];
      const len = typeof lengthBeats === "number"
        ? lengthBeats
        : Math.max(...specs.map(n => n.startBeat + n.durBeats));
      return runLua({ evalLua }, insertCode(track as string | number, atBar as number, len, specs));
    },
  },

  {
    name: "chord_write",
    description:
      `Harmony in one gesture: write chord symbols as stacked clips ("Am7", "Cmaj7", "Fsus2", "Gdim").
Each symbol lasts durationBeats; voicing starts at octave. The bedrock of progressions.`,
    schema: {
      track: trackSel,
      atBar: z.number().int().min(1).default(1),
      symbols: z.array(z.string()).min(1),
      durationBeats: z.number().positive().default(4),
      octave: z.number().int().min(1).max(6).default(4),
      vel: z.number().int().min(1).max(127).optional(),
    },
    run: async ({ track, atBar, symbols, durationBeats, octave, vel }) => {
      const dur = durationBeats as number;
      const notes: NoteSpec[] = [];
      (symbols as string[]).forEach((sym, i) => {
        const parsed = parseChord(sym);
        const rootMidi = toMidi(`${symbolToLetter(parsed.root)}${octave as number}`);
        for (const iv of parsed.intervals) {
          notes.push({
            pitch: Math.min(rootMidi + iv, 127),
            startBeat: i * dur,
            durBeats: dur * 0.98,
            vel: (vel as number) ?? 88,
          });
        }
      });
      return runLua({ evalLua },
        insertCode(track as string, atBar as number, (symbols as string[]).length * dur, notes));
    },
  },

  {
    name: "drums_write",
    description:
      `Program a beat from grid strings — one line per drum, 'x' hits on 16th steps:
"kick x...x...x..x.... snare ....x.......x... hat_closed x.x.x.x.x.x.x.x."
Knows: kick snare clap rim hat_open hat_closed ride crash tom_low/mid/high shaker cowbell.`,
    schema: {
      track: trackSel.default("Drums"),
      atBar: z.number().int().min(1).default(1),
      bars: z.number().int().min(1).max(64).default(2),
      grid: z.string().describe("<drum> <16-step pattern>, newline per drum"),
    },
    run: async ({ track, atBar, bars, grid }) => {
      let pattern: NoteSpec[];
      try { pattern = parseDrumGrid(grid as string); } catch (e) { return `error: ${(e as Error).message}`; }
      const bpb = 4;
      const allNotes: NoteSpec[] = [];
      for (let r = 0; r < (bars as number); r++) {
        for (const n of pattern) allNotes.push({ ...n, startBeat: n.startBeat + r * bpb });
      }
      return runLua({ evalLua }, insertCode(track as string, atBar as number, (bars as number) * bpb, allNotes));
    },
  },

  {
    name: "arp_write",
    description:
      `Motion and texture: arpeggiate a chord euclidean-style. Picks steps of the bar,
cycles through chord tones upward. Instant Fred Again-style pulsing beds.`,
    schema: {
      track: trackSel,
      atBar: z.number().int().min(1).default(1),
      bars: z.number().int().min(1).max(64).default(4).optional(),
      symbol: z.string().describe("e.g. 'Am7'"),
      steps: z.number().int().min(2).max(32).default(8).optional().describe("divisions per bar"),
      pulses: z.number().int().min(1).max(31).default(5).optional(),
      octave: z.number().int().min(1).max(6).default(3).optional(),
      vel: z.number().int().min(1).max(127).default(80).optional(),
    },
    run: async ({ track, atBar, bars, symbol, steps, pulses, octave, vel }) => {
      const st = (steps as number) ?? 8;
      const pl = (pulses as number) ?? 5;
      const oc = (octave as number) ?? 3;
      const v = (vel as number) ?? 80;
      const reps = (bars as number) ?? 4;
      const mask = euclid(st, pl);
      const parsed = parseChord(symbol as string);
      const stepBeats = 4 / st;
      const tones = parsed.intervals.map(iv => toMidi(`${symbolToLetter(parsed.root)}${oc}`) + iv);
      const notes: NoteSpec[] = [];
      for (let bar = 0; bar < reps; bar++) {
        let k = 0;
        for (let s = 0; s < st; s++) {
          if (!mask[s]) continue;
          notes.push({
            pitch: tones[k % tones.length]! + 12 * Math.floor(k / tones.length),
            startBeat: bar * 4 + s * stepBeats,
            durBeats: stepBeats * 0.9,
            vel: v + (s === 0 ? 12 : 0),
          });
          k++;
        }
      }
      return runLua({ evalLua }, insertCode(track as string, atBar as number, reps * 4, notes));
    },
  },
];

function symbolToLetter(root: number): string {
  const names = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
  return names[((root % 12) + 12) % 12]!;
}
