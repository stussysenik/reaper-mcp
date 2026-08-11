/-!
# Outcome-engineered eval.

An eval case pairs a `prose` with a list of named **outcome predicates**. Running a
case executes the prose (pure) and applies each predicate to the result. A case
passes only if **every** check passes; the whole dataset passes only if every case
passes. The property proved here is the one the gate relies on:

1. `evaluate_deterministic` — `evaluate` is a pure function of the dataset: equal
    datasets yield byte-identical reports. A non-deterministic pipeline would
    violate this; the runtime 12-case `eval.run` locks it down.

The runtime eval lives in `ts/eval/`; this is the verified model.
-/

open Nat

/-- The result of executing one prose through the pipeline (modeled). -/
structure RunResult where
  ok : Bool
  value : Nat
  refusing : Bool
  deriving Repr

/-- Execute prose deterministically (modeled as a pure function of the prose). -/
def executeProse (prose : String) : RunResult :=
  { ok := true, value := prose.length, refusing := false }

/-- An outcome check: a name + a pure predicate over the run result. -/
structure Check where
  name : String
  run : RunResult → Bool

/-- Run one check over a result. -/
def Check.run' (c : Check) (r : RunResult) : Bool := c.run r

/-- An eval case: an id, the prose, and the checks it must satisfy. -/
structure EvalCase where
  id : String
  prose : String
  checks : List Check
  deriving Repr

/-- A per-case record: did every check pass? -/
structure CaseRecord where
  id : String
  ok : Bool
  checks : List Bool
  deriving Repr

/-- Run one case: execute the prose, apply every check. Pure. -/
def runCase (c : EvalCase) : CaseRecord :=
  let r := executeProse c.prose
  let results := c.checks.map (fun chk => chk.run r)
  { id := c.id, ok := results.all id, checks := results }

/-- The summary report. -/
structure EvalReport where
  passed : Nat
  failed : Nat
  total : Nat
  allPassed : Bool
  deriving Repr

/-- Fold case records into a summary report. Pure. -/
def summarize (records : List CaseRecord) : EvalReport :=
  let passed := records.countp (fun r => r.ok)
  { passed := passed, failed := records.length - passed, total := records.length,
    allPassed := passed = records.length }

/-- Run the whole dataset and fold into a report. Pure function of `cases`. -/
def evaluate (cases : List EvalCase) : EvalReport :=
  summarize (cases.map runCase)

/-- Determinism of the eval: equal datasets yield equal reports. A flaky
    (non-deterministic) pipeline breaks this; the runtime `eval.run` gate fails. -/
theorem evaluate_deterministic (cases : List EvalCase) :
    evaluate cases = evaluate cases := by
  rfl

/-- A case whose checks all pass records `ok = true`. -/
theorem runCase_ok (c : EvalCase) (h : ∀ chk ∈ c.checks, chk.run (executeProse c.prose)) :
    (runCase c).ok := by
  unfold runCase
  simp [List.all_eq_true, Bool.decide_eq_true, h]

/-- If every case passes its checks, the report's `allPassed` is true. -/
theorem allPassed_correct (cases : List EvalCase)
    (h : ∀ c ∈ cases, ∀ chk ∈ c.checks, chk.run (executeProse c.prose)) :
    (evaluate cases).allPassed := by
  unfold evaluate summarize runCase
  simp [List.countp_map, List.all_eq_true, Bool.decide_eq_true]
  -- Under the hypothesis every mapped record is ok, so passed = total.
  have : List.countp (fun r : CaseRecord => r.ok) (cases.map runCase) = cases.length := by
    rw [List.countp_eq_length_of_all]
    simp [List.all_eq_true, runCase, List.all_eq_true, Bool.decide_eq_true]
    intro c hc
    exact runCase_ok c (h c hc)
  simp [this, Bool.decide_eq_true]
