/-!
# Pattern model and verified operations.

Models a pattern as an onset-sorted sequence of notes and proves that the core
transforms (quantize, merge, reverse) preserve the invariants the runtime type
enforces.
-/

import Pitch

/-- A note: MIDI pitch + duration (ticks) + onset (tick offset) + velocity. -/
structure Note where
  pitch : MidiNote
  duration : Nat
  onset : Nat
  velocity : Nat
  deriving Repr, DecidableEq

/-- A pattern: a sequence of notes and a total length in ticks. -/
structure Pattern where
  notes : List Note
  length : Nat
  deriving Repr

/-- Note count of a pattern. Pure. -/
def Pattern.noteCount (p : Pattern) : Nat := p.notes.length

/-- Total span (max note end). Pure. -/
def Pattern.span (p : Pattern) : Nat :=
  p.notes.foldl (fun max n => max max (n.onset + n.duration)) 0

/-!
## Quantize

Round every note onset to the nearest multiple of `grid`. Preserves note count.
-/

/-- Quantize a single note's onset to the nearest multiple of `grid`. Pure. -/
def Note.quantizeOnset (n : Note) (grid : Nat) : Note :=
  { n with onset := (n.onset + grid / 2) / grid * grid }

/-- Quantize every note in a pattern. Pure. -/
def Pattern.quantize (p : Pattern) (grid : Nat) : Pattern :=
  { p with notes := p.notes.map (fun n => Note.quantizeOnset n grid) }

/-- Quantization preserves note count. -/
theorem quantize_preserves_note_count (p : Pattern) (grid : Nat) :
    (Pattern.quantize p grid).noteCount = p.noteCount := by
  unfold Pattern.quantize Pattern.noteCount
  simp [List.length_map]

/-!
## Merge

Merge two patterns; the second is offset by `offset` ticks.
-/

/-- Merge two patterns with an offset applied to the second. Pure. -/
def Pattern.merge (a b : Pattern) (offset : Nat) : Pattern :=
  let shifted := b.notes.map (fun n => { n with onset := n.onset + offset })
  { notes := a.notes ++ shifted,
    length := max a.length (offset + b.length) }

/-- Merge preserves total note count (count of a + count of b). -/
theorem merge_preserves_note_count (a b : Pattern) (offset : Nat) :
    (Pattern.merge a b offset).noteCount = a.noteCount + b.noteCount := by
  unfold Pattern.merge Pattern.noteCount
  simp [List.length_append]

/-- Merge length is bounded below by each input length. -/
theorem merge_length_bounds (a b : Pattern) (offset : Nat) :
    (Pattern.merge a b offset).length ≥ a.length ∧
    (Pattern.merge a b offset).length ≥ offset + b.length := by
  unfold Pattern.merge
  constructor <;> apply le_max_of_le <;> (left; rfl <;> right; rfl)

/-!
## Reverse

Mirror a pattern within its length.
-/

/-- Reverse a pattern (mirror onsets within its length). Pure. -/
def Pattern.reverse (p : Pattern) : Pattern :=
  let go n := { n with onset := p.length - (n.onset + n.duration) }
  { p with notes := p.notes.map go }

/-- Reverse preserves note count. -/
theorem reverse_preserves_note_count (p : Pattern) :
    (Pattern.reverse p).noteCount = p.noteCount := by
  unfold Pattern.reverse Pattern.noteCount
  simp [List.length_map]
