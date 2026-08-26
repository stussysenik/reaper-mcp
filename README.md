# reaper-mcp

Turn REAPER into a programmable music computer. An MCP server plus a resident
REAPER script that let an LLM sketch, arrange and mix by musical intent — the
way producers actually think, not the way menus are organized.

## The idea

REAPER exposes its entire API to embedded Lua, which ships with `luasocket`.
So the most efficient channel is one small script running inside the DAW:
a TCP server that executes Lua and returns JSON. Everything above it is pure
codegen. One universal primitive (`eval`) means a new capability is just a new
template — the protocol never changes.

```
LLM ──MCP(stdio)──► reaper-mcp ──TCP JSON──► ReaperBridge.lua ──► reaper.* API
     intent layer      Lua codegen             compute node
```

## Setup

1. Install the bridge (idempotent):

   ```sh
   npm install && npm run build && node dist/index.js install
   ```

   Restart REAPER once if it was open, then run the action **"ReaperMCP: start
   bridge"** from the action list — once per session.

2. Register the server with your MCP client:

   ```json
   { "command": "node", "args": ["/abs/path/to/reaper-mcp/dist/index.js"] }
   ```

3. Verify:

   ```sh
   node dist/index.js doctor        # exit 0 = healthy
   ```

## Use

The MCP server speaks intent. Chord symbols become stacked MIDI, grid strings
become beats, mix moves land inside undo blocks so Cmd+Z always works:

- `chord_write` on "Keys": `["Am7", "Fmaj7", "Cmaj7", "G"]`
- `drums_write` grid: `"kick x...x...x..x.... snare ....x.......x..."`
- `arp_write`: euclidean pulses over a chord — instant motion beds
- `track_set`, `fx_add`, `loop_set`, `marker_add`, `session_set`, `transport`

Two producer workflows ship as prompts: `finneas_bedroom_loop`,
`fred_again_flip`. A live snapshot is readable at `reaper://session/state`.

The same channel is shell-scriptable:

```sh
node dist/index.js eval 'return reaper.CountTracks(0)'
```

## Operate

| variable | default | meaning |
|---|---|---|
| `REAPER_MCP_PORT` | `7777` | bridge port |
| `REAPER_MCP_TIMEOUT_MS` | `8000` | per-request timeout |
| `REAPER_MCP_CONNECT_TIMEOUT_MS` | `1500` | connect timeout |
| `REAPER_MCP_LOG_LEVEL` | `info` | `debug` \| `info` \| `error` |

stdout carries data, stderr carries JSON-line logs, exit codes carry truth.
The client retries transient connection loss with bounded backoff and
recovers on its own when REAPER restarts between calls. Deterministic
failures fail fast with a remediation hint.

## Constraints

- One bridge instance per REAPER session; a second copy reports the port
  conflict instead of failing silently.
- Evals run on REAPER's UI thread cooperatively — keep snippets O(n)-small;
  responses are capped at 4 MB.
- Instrument names in `track_create` must match the plugin's exact FX
  identifier as REAPER spells it.

## Extend

Add a file under `src/tools/`, export a `ToolDef[]`, append it in
`src/server.ts`. Put any new theory in `notes.ts` first — keep codegen dumb.
Verify with `npm test`: 24 assertions against a mock bridge, no REAPER needed.
