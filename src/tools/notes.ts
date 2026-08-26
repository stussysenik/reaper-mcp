/** Pure music theory + pattern math. No REAPER, no I/O — trivially testable. */

const LETTERS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const ACCIDENTALS: Record<string, number> = { "#": 1, s: 1, b: -1, f: -1 };

export interface NoteSpec { pitch: string | number; startBeat: number; durBeats: number; vel?: number; chan?: number }

/** "C4" | "Db3" | "F#5" | 60 -> MIDI note number 0..127 */
export function toMidi(pitch: string | number): number {
  if (typeof pitch === "number") {
    if (!Number.isInteger(pitch) || pitch < 0 || pitch > 127) throw new Error(`bad midi note ${pitch}`);
    return pitch;
  }
  const m = /^([a-gA-G])([#sb])?(-?\d)$/.exec(pitch.trim());
  if (!m) throw new Error(`bad pitch '${pitch}' (use C4, Db3, F#5 …)`);
  const semi = LETTERS[m[1]!.toLowerCase()]! + (m[2] ? (ACCIDENTALS[m[2]!] ?? 0) : 0);
  const midi = 12 * (Number(m[3]) + 1) + semi;
  if (midi < 0 || midi > 127) throw new Error(`pitch out of range: ${pitch}`);
  return midi;
}

const CHORDS: Record<string, number[]> = {
  major: [0, 4, 7], minor: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8],
  sus2: [0, 2, 7], sus4: [0, 5, 7],
  maj7: [0, 4, 7, 11], min7: [0, 3, 7, 10], dom7: [0, 4, 7, 10], dim7: [0, 3, 6, 9],
};

export function chordIntervals(quality: keyof typeof CHORDS): number[] {
  return CHORDS[quality] ?? (() => { throw new Error(`unknown quality '${quality}'`); })();
}

/** Parse "Am7", "Cmaj7", "Fsus2", "Gdim", "Bb" into pitch class + intervals. */
export function parseChord(symbol: string): { root: number; intervals: number[] } {
  const m = /^([a-gA-G])([#b]?)(maj|min|m|dim|aug|sus2|sus4)?(7)?$/.exec(symbol.trim());
  if (!m) throw new Error(`bad chord symbol '${symbol}' (try Am7, Cmaj7, Fsus2, Gdim)`);
  const root = LETTERS[m[1]!.toLowerCase()]! + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
  let quality: keyof typeof CHORDS | "maj" | "min" = m[3] ?? "major";
  if (quality === "m") quality = "minor";
  if (m[4] === "7") {
    if (quality === "major") quality = "dom7";
    else if (quality === "maj") quality = "maj7";
    else if (quality === "minor" || quality === "min") quality = "min7";
    else if (quality === "dim") quality = "dim7";
  }
  return { root: ((root % 12) + 12) % 12, intervals: chordIntervals(quality as keyof typeof CHORDS) };
}

/** Euclidean rhythm (Bjorklund via bucket fill) — even pulse distribution over steps. */
export function euclid(steps: number, pulses: number, rotate = 0): boolean[] {
  if (steps < 1 || pulses < 0 || pulses > steps) throw new Error("need 0 <= pulses <= steps");
  return Array.from({ length: steps }, (_, i) => {
    const j = (((i + rotate) % steps) + steps) % steps;
    return (j * pulses) % steps < pulses;
  });
}

/** General MIDI percussion map — the names producers actually say. */
export const DRUMS: Record<string, number> = {
  kick: 36, snare: 38, clap: 39, rim: 37,
  hat_closed: 42, hat_open: 46, hat_pedal: 44, ride: 51, crash: 49,
  tom_low: 45, tom_mid: 47, tom_high: 50, shaker: 70, cowbell: 56,
};

/**
 * Expand a drum grid string like "kick x...x..x snare ....x...x" where each char
 * is x=hit or ./space=rest, aligned per 16th step.
 */
export function parseDrumGrid(grid: string): NoteSpec[] {
  const lines = grid.split("\n").map(l => l.trim()).filter(Boolean);
  const notes: NoteSpec[] = [];
  for (const line of lines) {
    const m = /^([a-z_]+)\s+(.+)$/.exec(line);
    if (!m) throw new Error(`grid line must be '<drum> <pattern>': ${line}`);
    const key = m[1]!;
    const pitch = DRUMS[key];
    if (!pitch) throw new Error(`unknown drum '${key}' (knows: ${Object.keys(DRUMS).join(", ")})`);
    const pattern = m[2]!.replace(/\s+/g, "");
    for (let step = 0; step < pattern.length; step++) {
      if (pattern[step] === "x") {
        notes.push({ pitch, startBeat: step * 0.25, durBeats: 0.25, vel: key === "kick" ? 110 : 96 });
      }
    }
  }
  if (!notes.length) throw new Error("empty drum grid");
  return notes;
}
