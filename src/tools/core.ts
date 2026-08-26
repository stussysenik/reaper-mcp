import { z } from "zod";
import { evalLua } from "../bridge.js";
import { ToolDef, runLua } from "./util.js";

export const coreTools: ToolDef[] = [
  {
    name: "reaper_ping",
    description:
      "Health check. Verifies REAPER is open and bridge/ReaperBridge.lua is running. Call first when unsure why a session feels dead.",
    schema: {},
    run: async () => runLua({ evalLua },
      "local _, fn = reaper.EnumProjects(-1)\nreturn { version = reaper.GetAppVersion(), project = fn, playing = reaper.GetPlayState() ~= 0 }"),
  },

  {
    name: "reaper_eval",
    description:
      `Universal escape hatch: run any REAPER API Lua and get the result back as JSON.
End with 'return <value>'. Tables become JSON objects/arrays.
Examples:
  return reaper.CountTracks(0)
  local tr = reaper.GetTrack(0,0); return select(2, reaper.GetTrackName(tr))
  reaper.Main_OnCommand(40769, 0) -- select all items
Use when no curated tool fits; prefer curated tools for common intents.`,
    schema: { code: z.string().describe("Lua source; end with return"), timeoutMs: z.number().int().optional() },
    run: async ({ code, timeoutMs }) =>
      runLua({ evalLua }, code as string, typeof timeoutMs === "number" ? timeoutMs : undefined),
  },

  {
    name: "transport",
    description:
      "Drive playback like hitting spacebar: play, stop, pause, toggle_record, cycle_repeat, or jump the edit cursor to a bar.",
    schema: {
      action: z.enum(["play", "stop", "pause", "toggle_record", "cycle_repeat", "goto_bar"]),
      bar: z.number().int().min(1).optional().describe("1-based bar, for goto_bar"),
    },
    run: async ({ action, bar }) => {
      const cmds: Record<string, string> = {
        play: "reaper.CSurf_OnPlay()", stop: "reaper.CSurf_OnStop()", pause: "reaper.CSurf_OnPause()",
        toggle_record: "reaper.CSurf_OnRecord()", cycle_repeat: "reaper.CSurf_OnRepeat()",
      };
      const body: string = action === "goto_bar"
        ? `reaper.SetEditCurPos(reaper.TimeMap2_beatsToTime(0, 0, ${Number(bar) - 1}), true, true)\nreturn true`
        : cmds[action as string]!;
      return runLua({ evalLua }, body);
    },
  },

  {
    name: "session_state",
    description:
      `Snapshot of the whole writing session: tempo, playhead, loop range, and every track
(name, index, volume dB, pan, mute/solo/arm, FX count). Read this before arranging — it is your ears.`,
    schema: {},
    run: async () => runLua({ evalLua }, `
local tracks = {}
for i = 0, reaper.CountTracks(0) - 1 do
  local tr = reaper.GetTrack(0, i)
  local _, nm = reaper.GetTrackName(tr)
  tracks[#tracks + 1] = {
    index = i, name = nm,
    volDb = math.log(math.max(reaper.GetMediaTrackInfo_Value(tr, "D_VOL"), 1e-6)) / math.log(10) * 20,
    pan = reaper.GetMediaTrackInfo_Value(tr, "D_PAN"),
    mute = reaper.GetMediaTrackInfo_Value(tr, "B_MUTE") == 1,
    solo = reaper.GetMediaTrackInfo_Value(tr, "I_SOLO") > 0,
    armed = reaper.GetMediaTrackInfo_Value(tr, "I_RECARM") == 1,
    fx = reaper.TrackFX_GetCount(tr),
  }
end
local s, e = reaper.GetSet_LoopTimeRange(false, false, 0, 0, false)
local _, projfn = reaper.EnumProjects(-1)
return {
  project = projfn,
  bpm = tonumber(reaper.GetSetProjectInfo(0, "TEMPO", 0, false)),
  play_state = reaper.GetPlayState(),
  cursor_seconds = reaper.GetCursorPosition(),
  loop_start = s, loop_end = e,
  tracks = tracks,
}`),
  },
];
