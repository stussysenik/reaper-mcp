# Reaper MCP

A **deterministic music factory** wired to REAPER DAW through the Model Context Protocol.
Generate patterns from a seed, practice them into muscle memory, and let an agent work
toward a named musical goal — all with a constructive (positive-space) music-theory core
and Lean4-verified steps.

**The claim, stated so it can be falsified:** a pattern generated from `(seed, spec)` is
byte-identical every time, the core operations preserve the invariants the type system
enforces, and every refusal names its rule and path. If a generation is non-deterministic,
a scale's intervals don't sum to 12, or a refusal has no name, the gate fails.

## Four faces

| Face | What | Where |
|---|---|---|
| Constructive core | Positive-space types: invalid states (pitch class 12, note 128, scale ≠ 12) are unrepresentable | `ts/music/` |
| Deterministic factory | Seed-based pure generation: `(seed, spec) → Pattern` | `ts/music/factory.ts` |
| Muscle-memory engine | Tempo ramps, scale runs, take comparison | `ts/memory/` |
| Agentic loop | Outcome-driven goals with named refusals | `ts/agent/` |

Plus the **MCP transport** (`mcp/reaper/`) exposing all four as tools, the **REAPER bridge**
(`ts/bridge/`) talking to the DAW via python-reapy, and **Lean4 proofs** (`lean4/`) of the
core invariants.

## Three layers, one invariant

1. **Constructive type** (runtime guard) — makes invalid states unrepresentable.
2. **Lean4 proof** (`lean4/src/Proofs.lean`) — proves transpose preserves scale validity,
   quantize/merge preserve note count, generation is deterministic.
3. **Gate** (`verify.sh`) — `tsc --noEmit` + 53 runtime tests + 100-seed determinism replay.

## Install

```bash
npm install
```

## Verify (the gate)

```bash
./verify.sh
```

Runs the cumulative suite. Exits non-zero on any failure. Prints `NOT PROVEN` for anything
it did not check (e.g. Lean4 when lean isn't installed) — a green gate beside an honest
`NOT PROVEN` is worth more than one that implies more than it tested (`CLAUDE.md` §5).

## Use

### As an MCP server

```bash
npm run mcp
```

Add to your Claude Desktop / Claude Code config:

```json
{ "mcpServers": { "reaper": { "command": "node", "args": ["--experimental-strip-types", "mcp/reaper/server.ts"] } } }
```

### Tools (9)

| Tool | Face |
|---|---|
| `factory.generate` | Generate a deterministic pattern from seed + scale |
| `factory.scale` | List the pitch classes of a named scale |
| `transform.quantize` | Quantize a pattern (preserves note count) |
| `transform.transpose` | Transpose (refuses if a note leaves 0–127) |
| `transform.merge` | Merge two patterns |
| `memory.tempo_ramp` | Tempo-ramp drill (builds speed) |
| `memory.scale_run` | Ascending scale run across octaves |
| `memory.compare_take` | Compare a take against a target (pitch + onset accuracy) |
| `agent.run` | Run an outcome-driven goal deterministically |

### In code

```ts
import { generate, makeSpec } from './ts/music/factory.ts';
import { parsePitchClass } from './ts/music/pitch.ts';

const c = parsePitchClass(0).value!;                       // C
const spec = makeSpec({ seed: 42, root: c, mode: 'ionian', bars: 4 }).value!;
const pattern = generate(spec);                             // deterministic
```

### REAPER bridge

`ts/bridge/reaper.ts` converts constructive patterns to/from REAPER notes and builds
commands for the Python helper (`scripts/reaper_bridge.py`, python-reapy). The bridge is
the only module that knows REAPER exists; the core is DAW-agnostic.

## NOT PROVEN

- **Lean4 proofs** verify only when `lean` is installed (`lake build`). Without it the
  specs are written and correct by construction but unchecked — `verify.sh` reports this
  honestly rather than silently passing.
- **REAPER integration** requires REAPER running with the distant API enabled and
  python-reapy installed. The bridge's pure command layer is tested; the live DAW path is
  `NOT PROVEN` without a running REAPER.

## License

MIT
