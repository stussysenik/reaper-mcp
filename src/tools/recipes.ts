export interface Recipe {
  name: string;
  title: string;
  description: string;
  body: string;
}

/** Producer workflows as MCP prompts — the high-level intent layer. */
export const recipes: Recipe[] = [
  {
    name: "finneas_bedroom_loop",
    title: "Finneas-style bedroom loop",
    description: "Sketch a moody 8-bar loop from nothing: tempo, chords, bass, drums, markers.",
    body: `We're writing like FINNEAS: minimal, moody, one idea done well.
1. session_set bpm 92, metronome on.
2. track_create "Keys" then chord_write Am7 Fmaj7 Cmaj7 G at bar 1, durationBeats 8.
3. midi_write on "Bass": root notes following the same progression, half notes, vel 100.
4. drums_write grid: kick x.......x....... snare ....x.......x... hat_closed ..x...x...x...x..
5. loop_set bars 1-9 so it cycles.
6. session_state to confirm everything landed.
Keep it sparse. Ask me which part to develop before adding more layers.`,
  },
  {
    name: "fred_again_flip",
    title: "Fred Again..-style flip",
    description: "Turn a loop into an evolving arrangement: euclidean arps, section regions, builds.",
    body: `We're arranging like FRED AGAIN..: loops become songs through subtraction and surprise.
1. session_state to read what exists.
2. arp_write on "Texture" with a chord from the current harmony, steps 16 pulses 11, octave 3.
3. Duplicate energy across sections: marker_add "intro"/"build"/"drop" every 8 bars.
4. In the build, use reaper_eval to automate: e.g.
   local tr = select track; ramp TrackFX param over time selection.
5. Drop section = remove hats + open filter via fx_add params.
6. project_save.
Suggest one unexpected twist (a cut, a silence, a key change) before we continue.`,
  },
];
