# Reaper MCP

A **deterministic music factory** wired to REAPER DAW through the Model Context
Protocol. Produce with natural language in a pair-programming loop: you speak,
the system parses your intent into a verified interlingua, runs it deterministically,
and records an immutable step in an infinite history you can replay, branch, and audit.

Generate patterns from a seed, practice them into muscle memory, and let an agent work
toward a named musical goal — all with a constructive (positive-space) music-theory core,
outcome-engineered evals, and Lean4-verified steps.

**The claim, stated so it can be falsified:** a pattern generated from `(seed, spec)` is
byte-identical every time, the core operations preserve the invariants the type system
enforces, every refusal names its rule and path, and the session ledger is tamper-evident
(content-addressed hash chain). If generation is non-deterministic, a scale's intervals
don't sum to 12, a refusal has no name, or a rewritten history goes undetected, the gate fails.

## Five layers, one invariant

Every face is verified by a gate that exits non-zero, not a sentence that says "done".

| Layer | What | Where | Gate |
|---|---|---|---|
| Constructive core | Positive-space types: invalid states (pitch class 12, note 128, scale ≠ 12) are unrepresentable | `ts/music/` | `tsc --noEmit` (strict) |
| Universal kernel | Tech-agnostic domain interface; music is the first kernel (closed operation set) | `ts/kernel/` | kernel tests |
| NLP intent layer | Deterministic English→Intent parser, two gates (parse/shape, validate vs registry) | `ts/intent/` | intent tests |
| Outcome evals | Pure predicates: "is the result musically correct" ≠ "did it run" | `ts/eval/` | `scripts/eval.ts` (12 cases) |
| Session ledger | Infinite append-only, content-addressed history; deterministic replay + chain proof | `ts/session/` | session tests + `scripts/session.ts` |
| MCP transport | Every face exposed as a tool over stdio | `mcp/reaper/` | `server.test.ts` (boots the real server) |
| REAPER bridge | The only module that knows REAPER exists (python-reapy) | `ts/bridge/` | bridge tests (pure layer) |
| Lean4 proofs | transpose/quantize/merge/generate + intent/eval/session properties | `lean4/` | `lake build` (when lean installed) |

Plus a **visual pair-programming harness** (`harness/`) — a browser UI with infinite
clickable history, a live piano-roll preview, and a composer input.

## Three verification layers (per invariant)

1. **Constructive type** (runtime guard) — makes invalid states unrepresentable.
2. **Lean4 proof** (`lean4/src/Proofs.lean`) — proves transpose preserves scale validity,
   quantize/merge preserve note count, generation is deterministic, **intent parsing is
   deterministic, session chains verify intact, and eval is deterministic**.
3. **Gate** (`verify.sh`) — `tsc --noEmit` + runtime tests + 100-seed determinism replay
   + eval dataset + MCP server integration.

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

Current gate (all green):

```
tsc --noEmit (constructive types)       PASS
core + factory + memory + agent + bridge tests PASS
determinism replay (100 seeds)          PASS
eval dataset (outcome checks)           PASS
intent + kernel + eval + session tests  PASS
session ledger (replay + chain integrity) PASS
MCP server integration (kernel/intent/session/eval) PASS
```

## Use

### As an MCP server

```bash
npm run mcp
```

Add to your Claude Desktop / Claude Code config:

```json
{ "mcpServers": { "reaper": { "command": "node", "args": ["--experimental-strip-types", "mcp/reaper/server.ts"] } } }
```

### Tools (18)

**Factory** (deterministic generation)

| Tool | What |
|---|---|
| `factory.generate` | Generate a deterministic pattern from seed + scale |
| `factory.scale` | List the pitch classes of a named scale |

**Transforms** (pure, verified)

| Tool | What |
|---|---|
| `transform.quantize` | Quantize a pattern (preserves note count) |
| `transform.transpose` | Transpose (refuses if a note leaves 0–127) |
| `transform.merge` | Merge two patterns |

**Muscle memory**

| Tool | What |
|---|---|
| `memory.tempo_ramp` | Tempo-ramp drill (builds speed) |
| `memory.scale_run` | Ascending scale run across octaves |
| `memory.compare_take` | Compare a take against a target (pitch + onset accuracy) |

**Kernel** (closed registry)

| Tool | What |
|---|---|
| `kernel.list` | List every registered kernel + its closed operation set |
| `kernel.describe` | Describe one kernel (refuses if not registered) |

**Intent** (NLP → verified interlingua)

| Tool | What |
|---|---|
| `intent.parse` | Parse English prose → Intent or a named refusal (does not execute) |
| `intent.run` | One-shot: parse → validate → execute, deterministically |

**Session** (infinite append-only ledger)

| Tool | What |
|---|---|
| `session.create` | New empty session |
| `session.say` | Append an utterance (the only way a session grows) |
| `session.state` | Read ledger length, ok/error counts, chain head |
| `session.verify` | Integrity proof over the hash chain |
| `session.branch` | Fork history from a step (pure; original untouched) |
| `session.replay` | Deterministic replay — proves state = fold(steps) |
| `session.transcript` | Flat serializable transcript for UIs |

**Eval** (outcome engineering)

| Tool | What |
|---|---|
| `eval.run` | Run the 12-case outcome dataset; `allPassed=false` on any failure |

**Agent**

| Tool | What |
|---|---|
| `agent.run` | Run an outcome-driven goal deterministically |

### Pair-programming with NLP

The intent loop is deterministic and auditable:

```
"generate an aeolian pattern in a seed 5"
   │
   ▼  intent.parse  →  { kernel: "music", operation: "generate", params: {root:9,mode:"aeolian",seed:5}, confidence:1 }
   │
   ▼  intent.run    →  { ok, value: { notes: [...], length } }   (or a named refusal)
   │
   ▼  session.say   →  immutable hashed step appended to the ledger
```

`session.verify` then proves the history was not rewritten since it was recorded.

### In code

```ts
import { generate, makeSpec } from './ts/music/factory.ts';
import { parsePitchClass } from './ts/music/pitch.ts';

const c = parsePitchClass(0).value!;                       // C
const spec = makeSpec({ seed: 42, root: c, mode: 'ionian', bars: 4 }).value!;
const pattern = generate(spec);                             // deterministic
```

The NLP layer in code:

```ts
import { executeProse } from './ts/intent/execute.ts';
import { createSession, say, verifyChain } from './ts/session/session.ts';

let session = createSession();
session = say(session, 'generate a dorian pattern in d seed 7', executeProse);
console.log(verifyChain(session)); // -1 → chain intact
```

### Visual harness

Open `harness/index.html` in a browser (or serve the directory). Left panel: infinite
clickable history. Right panel: live piano-roll preview + intent readout + composer input.
Type prose or click a hint; every run is recorded as a deterministic step. Dark/light/system
themes.

### REAPER bridge

`ts/bridge/reaper.ts` converts constructive patterns to/from REAPER notes and builds
commands for the Python helper (`scripts/reaper_bridge.py`, python-reapy). The bridge is
the only module that knows REAPER exists; the core is DAW-agnostic.

## Architecture — tech-agnostic by design

`ts/kernel/` defines a universal `Kernel` interface (name + closed operation set + Gate-1
parse + run). Music is the first kernel (`ts/kernel/music.ts`); Blender, video, or any
domain is added by implementing `Kernel` and calling `register()`. The intent, session,
eval, and MCP layers are kernel-agnostic — they dispatch by name against the registry.
Adding a domain changes nothing outside its own kernel file.

## NOT PROVEN

- **Lean4 proofs** verify only when `lean` is installed (`lake build`). Without it the
  specs are written and correct by construction but statically unchecked — `verify.sh`
  reports this honestly rather than silently passing.
- **REAPER integration** requires REAPER running with the distant API enabled and
  python-reapy installed. The bridge's pure command layer is tested; the live DAW path is
  `NOT PROVEN` without a running REAPER.

## License

MIT
