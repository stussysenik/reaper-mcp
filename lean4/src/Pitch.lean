/-- Pitch class: 0..11. A constructive type — invalid values are unrepresentable. -/
structure PitchClass where
  val : Nat
  h : val < 12
  deriving Repr

/-- Interval within an octave: 0..11. -/
structure Interval where
  val : Nat
  h : val < 12
  deriving Repr

/-- MIDI note: 0..127. -/
structure MidiNote where
  val : Nat
  h : val < 128
  deriving Repr

/-- Pitch class of a MIDI note (mod 12). Pure, total. -/
def PitchClass.ofMidi (n : PitchClass) : PitchClass := ⟨n.val % 12, Nat.mod_lt _ (by decide)⟩

/-- Transpose a pitch class by an interval, wrapping within the octave. Pure. -/
def PitchClass.transpose (pc : PitchClass) (i : Interval) : PitchClass :=
  ⟨(pc.val + i.val) % 12, Nat.mod_lt _ (by decide)⟩

/-- Interval between two pitch classes, normalized to 0..11. Pure. -/
def PitchClass.intervalBetween (a b : PitchClass) : Interval :=
  ⟨(b.val - a.val + 12) % 12, Nat.mod_lt _ (by decide)⟩
