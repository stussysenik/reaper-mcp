#!/usr/bin/env python3
"""REAPER bridge helper. Reads JSON commands on stdin (one per line) and executes them
against REAPER via python-reapy. Each line is a serialized ReaperCommand from
ts/bridge/reaper.ts. This script is the only process that touches reapy; the TypeScript
bridge stays pure and testable.

Usage:  echo '{"action":"set_tempo","payload":{"bpm":120}}' | python3 scripts/reaper_bridge.py
        node mcp/reaper/server.ts --bridge   # (future: pipe commands here)

Requires: REAPER running with the distant API enabled, python-reapy installed.
"""

import json
import sys

try:
    import reapy
    from reapy import reascript_api as RPR
except ImportError:
    reapy = None


def require_reapy():
    if reapy is None:
        print("ERROR: python-reapy not installed. pip install python-reapy", file=sys.stderr)
        sys.exit(1)


def handle(cmd: dict) -> dict:
    action = cmd.get("action")
    p = cmd.get("payload", {})
    require_reapy()

    if action == "create_track":
        proj = reapy.Project()
        track = proj.add_track()
        track.name = p.get("name", "Track")
        return {"ok": True, "track": track.name}

    if action == "set_tempo":
        RPR.SetTempoTimeSigFlag  # noop guard
        reapy.Project().bpm = p.get("bpm", 120)
        return {"ok": True, "bpm": p.get("bpm")}

    if action == "add_midi_item":
        proj = reapy.Project()
        track_name = p.get("track", "Track")
        track = next((t for t in proj.tracks if t.name == track_name), None)
        if track is None:
            track = proj.add_track()
            track.name = track_name
        item = track.add_midi_item()
        take = item.active_take
        for n in p.get("notes", []):
            take.add_note(
                start=n["start"],
                end=n["start"] + n["length"],
                pitch=n["pitch"],
                velocity=n["velocity"],
            )
        return {"ok": True, "notes": len(p.get("notes", []))}

    if action == "set_volume":
        track = next((t for t in reapy.Project().tracks if t.name == p.get("track")), None)
        if track:
            track.volume = p.get("db", 0)
        return {"ok": True}

    if action == "add_fx":
        track = next((t for t in reapy.Project().tracks if t.name == p.get("track")), None)
        if track:
            track.add_fx(p.get("fx", "ReaEQ"))
        return {"ok": True}

    if action == "render":
        RPR.Main_OnCommand(41829, 0)  # render stereo
        return {"ok": True, "output": p.get("output")}

    return {"ok": False, "error": f"unknown action: {action}"}


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            cmd = json.loads(line)
            if "batch" in cmd:
                results = [handle(c) for c in cmd["batch"]]
                print(json.dumps({"ok": True, "results": results}))
            else:
                print(json.dumps(handle(cmd)))
        except Exception as e:
            print(json.dumps({"ok": False, "error": str(e)}))
        sys.stdout.flush()


if __name__ == "__main__":
    main()
