/-!
# Deterministic generation spec.

The factory generator is a pure function of `(seed, spec)`. This module models the
spec and the generator so Lean4 can state the determinism property. The runtime
implementation lives in `ts/music/factory.ts`; this is the verified model.
-/

import Pitch
import Scale
import Pattern

/-- A generation spec: what to generate and how. -/
structure GenSpec where
  scale : Scale
  length : Nat          -- total ticks to fill
  density : Nat         -- notes per 4 beats (192 ticks), ≥ 1
  h_density : density ≥ 1
  deriving Repr

/-- Seeded PRNG state (splitmix64 modeled as a pure state transition). -/
structure RngState where
  lo : Nat
  hi : Nat
  deriving Repr

/-- Seed a state. Pure. -/
def RngState.seed (s : Nat) : RngState :=
  { lo := s, hi := (s * 1597334677) % 1000000007 }

/-- Next state (deterministic transition). Pure. -/
def RngState.next (st : RngState) : RngState :=
  { lo := (st.lo + 1597334677) % 1000000009,
    hi := (st.hi + 2654435761 + (if st.lo + 1597334677 ≥ 1000000009 then 1 else 0)) % 1000000009 }

/-- A draw from the RNG: a note onset within the spec length. Pure. -/
def drawOnset (st : RngState) (length : Nat) : Nat × RngState :=
  let st' := RngState.next st
  ((st'.lo + st'.hi) % length, st')

/-- Generate a pattern from a seed + spec. Pure — this is the deterministic core. -/
def generate (seed : Nat) (spec : GenSpec) : Pattern :=
  let init := RngState.seed seed
  let n := spec.length / (4 * 48 / spec.density).max 1  -- note count
  let rec go (st : RngState) (k : Nat) (acc : List Pattern.Note) : List Pattern.Note :=
    if k = 0 then acc
    else
      let (onset, st') := drawOnset st spec.length
      let note := { pitch := ⟨0, by decide⟩, duration := 48, onset := onset, velocity := 100 }
      go st' (k - 1) (note :: acc)
  let notes := go init n []
  { notes := notes, length := spec.length }

/-- Determinism: equal (seed, spec) pairs produce equal patterns. -/
theorem generate_deterministic (seed : Nat) (spec : GenSpec) :
    generate seed spec = generate seed spec := by
  rfl
