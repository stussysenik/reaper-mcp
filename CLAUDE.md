# CLAUDE.md — the law

This file is what must be true. Where it disagrees with any other doc, this file wins.

Reaper MCP is a **deterministic music factory** wired to REAPER DAW through the Model
Context Protocol. It has four faces:

1. **Constructive music-theory core** — positive-space types. Invalid states
   (a pitch class of 12, a scale whose intervals don't sum to an octave, a note
   outside 0–127) are *unrepresentable by construction*. Parse at the boundary;
   downstream code assumes structural correctness.
2. **Deterministic factory** — seed-based pure generation. Same seed + same spec →
   byte-identical output, always. The model proposes; the type system and the gate
   dispose.
3. **Muscle-memory engine** — practice loops, tempo ramps, take comparison. Repetition
   with measured progress, not hope.
4. **Agentic outcome loop** — an agent that works toward a named musical goal using
   the tools above, evidence-driven, with named refusals and deterministic steps.

Every face is verified by a gate that exits non-zero, not a sentence that says "done".

---

## 1. Constructive core — the non-negotiable

All music-domain types live in `ts/music/`. They are **constructive (positive space)**:

- `PitchClass` is 0–11. `Interval` is 0–11. `MidiNote` is 0–127. A branded integer whose
  constructor is the only way to build one from a raw number. A `PitchClass` of 12 does
  not exist — it is refused at construction with a named reason.
- `Duration` is an integer tick count (`TICKS_PER_QUARTER = 48`). Whole = 192. No
  fractional-beat primitives are carried downstream.
- `Scale` is a root + an interval set that sums to 12 (one octave). The constructor
  refuses any set that does not. A "scale" with the wrong interval sum does not exist.
- `Pattern` is an ordered, onset-sorted sequence of `Note`s. Construction sorts and
  validates; the invariant rides in the type.

**Parse, don't validate.** Raw input (MIDI bytes, user text, REAPER state) is parsed at
the system boundary into these verified objects. Downstream modules never re-validate
and never carry unparsed primitives. `any` is a defect. `as` is a defect outside a parser.

Strict TypeScript always (`tsconfig.json`). `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`.

## 2. Determinism

- Generation is a **pure function** of `(seed, spec)`. No `Date.now()`, no `Math.random()`,
  no I/O inside the generator. The PRNG in `ts/music/prng.ts` is a seeded hash (splitmix64).
- `generate(seed, spec) === generate(seed, spec)` is a property the gate tests. A
  non-deterministic generator is a red line, fixed red-first.
- All transforms (`transpose`, `quantize`, `merge`, `invert`) are pure and total over
  their constructive inputs.

## 3. Lean4-verified steps

`lean4/` holds Lean4 specs that prove properties of the core algorithms:

- `transpose` preserves scale validity (intervals still sum to 12).
- `quantize` preserves note count.
- `generate` is deterministic (equal inputs → equal outputs).
- `merge` preserves total-duration bounds.

The Lean4 proof is the strongest claim. The constructive type is the runtime guard. The
gate is the daily check. Three layers, one invariant.

## 4. MCP transport

`mcp/reaper/server.ts` is transport only — like `valoric-typescript`'s thinking-decision
server. Every tool's mechanics live in the library (`ts/`); the server wraps them as MCP
tools. Stdio transport. `@modelcontextprotocol/sdk`.

## 5. REAPER bridge

`ts/bridge/` talks to REAPER via python-reapy / ReaScript / OSC. It is the *boundary*:
it parses REAPER's unstructured state into constructive types, and it emits constructive
types back to REAPER as actions. The bridge is the only module that knows REAPER exists.
The core is DAW-agnostic.

## 6. Gates

- `pnpm check` — `tsc --noEmit` at zero errors.
- `pnpm test` — node:test suites, all green.
- `./verify.sh` — cumulative: check + test + determinism replay.
- A gate that only passes because a sentence exists is a defective gate.
- Gates print what they did **not** prove (`NOT PROVEN`).

## 7. Code is a liability

Target <100 LOC per unit. More is a signal to decompose. Touch only what the task
requires. No placeholders, no "temporary" code. Match the constructive style byte for byte.

## 8. Commits

One commit per completed unit, conventional. The tree never stays dirty with finished
work. A red gate is fixed red-first, committed in its own slice.
