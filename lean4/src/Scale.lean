/-- Scale: a root pitch class + an ordered interval set that sums to exactly 12 (one octave).
    The constructor enforces the invariant; a "scale" with the wrong sum does not exist. -/
structure Scale where
  root : PitchClass
  intervals : List Interval
  h_sum : intervals.foldl (fun acc i => acc + i.val) 0 = 12
  h_nonempty : intervals ≠ []
  deriving Repr

/-- Sum of a scale's intervals. Pure. -/
def Scale.intervalSum (s : Scale) : Nat :=
  s.intervals.foldl (fun acc i => acc + i.val) 0

/-- Transpose a scale to a new root. Pure, total, preserves the sum-to-12 invariant. -/
def Scale.transpose (s : Scale) (newRoot : PitchClass) : Scale :=
  { root := newRoot, intervals := s.intervals,
    h_sum := s.h_sum, h_nonempty := s.h_nonempty }

/-- The pitch classes of the scale, including the octave. Pure. -/
def Scale.pitchClasses (s : Scale) : List PitchClass :=
  let go acc pc is := match is with
    | [] => []
    | i :: rest => let next := pc.transpose i; next :: go (acc + i.val) next rest
  go 0 s.root s.intervals

/-- Number of scale degrees (excludes the octave duplication). Pure. -/
def Scale.degreeCount (s : Scale) : Nat := s.intervals.length
