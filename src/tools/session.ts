import { z } from "zod";
import { evalLua, q, undo } from "../bridge.js";
import { ToolDef, runLua } from "./util.js";

export const sessionTools: ToolDef[] = [
  {
    name: "session_set",
    description:
      `Set the canvas tempo/grid before writing a single note: BPM, time signature, metronome.
Call this first when sketching — everything downstream (bars, chords, grids) snaps to it.`,
    schema: {
      bpm: z.number().min(20).max(990).optional(),
      timeSigNum: z.number().int().min(1).max(63).optional(),
      timeSigDen: z.union([z.literal(2), z.literal(4), z.literal(8), z.literal(16)]).optional(),
      metronome: z.boolean().optional(),
    },
    run: async ({ bpm, timeSigNum, timeSigDen, metronome }) => {
      const lines: string[] = [];
      if (bpm !== undefined) lines.push(`reaper.SetCurrentBPM(0, ${Number(bpm)}, false)`);
      if (timeSigNum !== undefined || timeSigDen !== undefined)
        lines.push(`reaper.SetTempoTimeSigMarker(0, -1, 0, -1, -1, nil,
  ${timeSigNum ?? "nil"}, ${timeSigDen ?? "nil"}, true)
reaper.UpdateTimeline()`);
      if (metronome !== undefined) {
        const v = metronome ? 1 : 0;
        lines.push(`reaper.SetToggleCommandState(0, 40364, ${v})
reaper.RefreshToolbar2(0, 40364)`);
      }
      if (!lines.length) return "nothing to change";
      return runLua({ evalLua }, undo("session set", lines.join("\n")));
    },
  },

  {
    name: "marker_add",
    description:
      `Tag the arrangement's story: drop a named marker or region at a bar
("intro", "drop", "verse 2"). Regions double as loop/render zones.`,
    schema: {
      name: z.string(),
      bar: z.number().int().min(1),
      endBar: z.number().int().min(1).optional().describe("makes it a region ending here"),
    },
    run: async ({ name, bar, endBar }) => {
      const isRegion = typeof endBar === "number" && endBar > (bar as number);
      const code = `local p = reaper.TimeMap2_beatsToTime(0, 0, ${bar as number} - 1)
${isRegion ? `local pe = reaper.TimeMap2_beatsToTime(0, 0, ${endBar!} - 1)
return reaper.AddProjectMarker(0, true, p, pe, ${q(name as string)}, -1)`
    : `return reaper.AddProjectMarker(0, false, p, 0, ${q(name as string)}, -1)`}`;
      return runLua({ evalLua }, undo(`marker ${name}`, code));
    },
  },

  {
    name: "loop_set",
    description:
      "Lock the loop brace between two bars so ideas cycle while you layer parts — the core sketching move.",
    schema: { startBar: z.number().int().min(1), endBar: z.number().int().min(2) },
    run: async ({ startBar, endBar }) => runLua({ evalLua }, undo("set loop",
      `local s = reaper.TimeMap2_beatsToTime(0, 0, ${startBar as number} - 1)
local e = reaper.TimeMap2_beatsToTime(0, 0, ${endBar as number} - 1)
reaper.GetSet_LoopTimeRange(true, true, s, e, true)
return true`)),
  },

  {
    name: "project_save",
    description: "Save the project. Do it after meaningful progress.",
    schema: {},
    run: async () => runLua({ evalLua }, "reaper.Main_SaveProjectEx(0, '', 0)\nreturn true"),
  },
];
