import { z } from "zod";
import { evalLua, q, undo, withResolve } from "../bridge.js";
import { ToolDef, runLua, trackSel } from "./util.js";

const SETTERS = {
  volumeDb: (v: number) => `reaper.SetMediaTrackInfo_Value(tr, "D_VOL", ${Math.pow(10, v / 20)})`,
  pan: (v: number) => `reaper.SetMediaTrackInfo_Value(tr, "D_PAN", ${v})`,
  mute: (v: boolean) => `reaper.SetMediaTrackInfo_Value(tr, "B_MUTE", ${v ? 1 : 0})`,
  solo: (v: boolean) => `reaper.SetMediaTrackInfo_Value(tr, "I_SOLO", ${v ? 1 : 0})`,
  arm: (v: boolean) => `reaper.SetMediaTrackInfo_Value(tr, "I_RECARM", ${v ? 1 : 0})`,
  selected: (v: boolean) => `reaper.SetMediaTrackInfo_Value(tr, "I_SELECTED", ${v ? 1 : 0})`,
} as const;

export const trackTools: ToolDef[] = [
  {
    name: "track_create",
    description:
      `Lay down new canvas — create one or more tracks ("Bass", "Drums", "Vox stack").
Optionally instantiate a virtual instrument by its exact FX name
(e.g. "VST3: Serum", "VSTi: Kontakt", "JS: ..." ) so the track is playable immediately.
folderDepth: 1 opens a folder at this track, -1 closes the folder group.`,
    schema: {
      name: z.string().min(1),
      count: z.number().int().min(1).max(64).optional(),
      instrument: z.string().optional().describe("Exact FX identifier, e.g. 'VST3: Serum'"),
      folderDepth: z.number().int().min(-1).max(1).optional(),
    },
    run: async (args) => {
      const { name, count, instrument, folderDepth } = args as {
        name: string; count?: number; instrument?: string; folderDepth?: number;
      };
      const n = count ?? 1;
      const lines: string[] = [];
      for (let i = 0; i < n; i++) {
        const label = n > 1 ? `${name} ${i + 1}` : name;
        lines.push(`local idx = reaper.CountTracks(0)
reaper.InsertTrackAtIndex(idx, false)
local tr = reaper.GetTrack(0, idx)
reaper.SetMediaTrackInfo_String(tr, "P_NAME", ${q(label)}, true)`);
        if (instrument !== undefined) {
          lines.push(`local fx = reaper.TrackFX_AddByName(tr, ${q(instrument)}, false, -1)
if fx < 0 then return nil, "instrument not found: ${label}" end`);
        }
        if (typeof folderDepth === "number" && i === 0 && n === 1) {
          lines.push(`reaper.SetMediaTrackInfo_Value(tr, "I_FOLDERDEPTH", ${folderDepth})`);
        }
      }
      return runLua({ evalLua }, undo(`create track ${name}`, withResolve(lines.join("\n"))));
    },
  },

  {
    name: "track_set",
    description:
      `Mix moves on any track: set volume in dB, pan, mute/solo/arm/select, rename, delete.
Think fader + routing gestures. Only provided fields change; everything else is untouched.`,
    schema: {
      track: trackSel,
      volumeDb: z.number().min(-96).max(12).optional(),
      pan: z.number().min(-1).max(1).optional(),
      mute: z.boolean().optional(),
      solo: z.boolean().optional(),
      arm: z.boolean().optional(),
      selected: z.boolean().optional(),
      rename: z.string().optional(),
      remove: z.boolean().optional().describe("Delete the track"),
    },
    run: async ({ track, ...rest }) => {
      const lines: string[] = [];
      if (typeof rest.volumeDb === "number") lines.push(SETTERS.volumeDb(rest.volumeDb));
      if (typeof rest.pan === "number") lines.push(SETTERS.pan(rest.pan));
      if (typeof rest.mute === "boolean") lines.push(SETTERS.mute(rest.mute));
      if (typeof rest.solo === "boolean") lines.push(SETTERS.solo(rest.solo));
      if (typeof rest.arm === "boolean") lines.push(SETTERS.arm(rest.arm));
      if (typeof rest.selected === "boolean") lines.push(SETTERS.selected(rest.selected));
      if (typeof rest.rename === "string")
        lines.push(`reaper.SetMediaTrackInfo_String(tr, "P_NAME", ${q(rest.rename)}, true)`);
      const removing = rest.remove === true;
      const body = removing ? "" : lines.join("\n");
      return runLua({ evalLua },
        undo(`${removing ? "delete" : "set"} track ${track}`,
          withResolve(`local tr = resolve(${q(String(track))})
if not tr then error("track not found: ${String(track)}") end
${body}
${removing ? "reaper.DeleteTrack(tr)" : "return true"}`)));
    },
  },

  {
    name: "fx_add",
    description:
      `Shape the sound: insert an FX onto a track and optionally twist parameters by name.
fx uses the exact plugin identifier ("VST3: Pro-Q 3", "VST: ValhallaVintageVerb", "JS: ...").
params matches parameter names loosely (case-insensitive contains), e.g. {"wet": 0.4, "freq": 0.7}.
Set enabled:false to add it bypassed — audition later.`,
    schema: {
      track: trackSel,
      fx: z.string(),
      params: z.record(z.string(), z.number()).optional(),
      enabled: z.boolean().optional(),
    },
    run: async ({ track, fx, params, enabled }) => {
      let body = `local tr = resolve(${q(String(track))})
if not tr then error("track not found") end
local idx = reaper.TrackFX_AddByName(tr, ${q(fx as string)}, false, -1)
if idx < 0 then error("FX not found: ${fx as string}") end`;
      if (enabled !== undefined)
        body += `\nreaper.TrackFX_SetEnabled(tr, idx, ${enabled ? "true" : "false"})`;
      for (const [name, value] of Object.entries(params ?? {})) {
        body += `
for p = 0, reaper.TrackFX_GetNumParams(tr, idx) - 1 do
  local _, pn = reaper.TrackFX_GetParamName(tr, idx, p, "")
  if pn:lower():find(${q(name.toLowerCase())}, 1, true) then
    reaper.TrackFX_SetParam(tr, idx, p, ${Number(value)})
  end
end`;
      }
      return runLua({ evalLua }, undo(`add fx ${fx}`, withResolve(body)));
    },
  },
];
