# reaper-mcp

One TCP eval primitive turns REAPER into a DAW an LLM can arrange and mix.

**Reviewed 2026-11-27** · 2026-08-26 → 2026-08-26 · 8 commits

- **What it is** — An MCP server plus a resident Lua bridge running inside REAPER, exposing musical-intent tools.
- **Focus** — Replacing menu navigation with chord symbols, drum grids and mix moves that land inside undo blocks.
- **Learning outcome** — Drive a real DAW from a model through a stable wire contract with retry and health checks.
- **Innovation** — The single `eval` primitive executes Lua on REAPER's UI thread, so a new tool is only a codegen template and the protocol never changes.
- **Build** — one-day build, 8 commits

## Screenshots / evidence

No captured visual surface — an MCP server and in-DAW Lua script; evidence is a 24-assertion mock-bridge test suite.

## Run

```bash
npm install && npm run build && node dist/index.js install
node dist/index.js doctor        # exit 0 = healthy
node dist/index.js eval 'return reaper.CountTracks(0)'
```

## Details

- The bridge runs a framed JSON TCP server on port 7777; stdout carries data, stderr carries JSON-line logs, exit codes carry truth.
- Client retries transient connection loss with bounded backoff and recovers when REAPER restarts between calls.
- Responses are capped at 4 MB; a second bridge instance reports the port conflict instead of failing silently.
