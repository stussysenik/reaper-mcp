//! Eval runner — the gate that turns the dataset into evidence. A pure function
//! of the dataset: same dataset → same report, always (the pipeline and the
//! outcome predicates are pure). It runs each case's prose through the full
//! parse → validate → execute pipeline, applies that case's outcome predicates,
//! and folds the per-case records into an EvalReport. The gate is `report.allPassed`:
//! one failing check fails the whole run, and the run exits non-zero.

import { executeProse } from '../intent/execute.ts';
import type { EvalCase } from './dataset.ts';
import type { EvalContext } from './outcome.ts';
import { recordCase, summarize, type CaseRecord, type CheckRecord } from './telemetry.ts';

/** Run one case: execute its prose, apply its checks, fold a record. Pure. */
export function runCase(c: EvalCase): CaseRecord {
  const res = executeProse(c.prose);
  const ctx: EvalContext = {
    prose: c.prose,
    intent: res.intent,
    value: res.value,
    refused: !res.ok,
    ...(res.refusal?.rule ? { refusalRule: res.refusal.rule } : {}),
  };
  const checks: CheckRecord[] = c.checks.map((chk) => {
    const r = chk.run(ctx);
    return { name: chk.name, ok: r.ok, detail: r.detail };
  });
  return recordCase(c.id, c.prose, res.intent, !res.ok, res.refusal?.rule, checks);
}

/** Run the whole dataset. Pure function of `cases`. */
export function runEval(cases: readonly EvalCase[]): CaseRecord[] {
  return cases.map(runCase);
}

/** Run + fold into a summary report. The function the gate calls. */
export function evaluate(cases: readonly EvalCase[]) {
  return summarize(runEval(cases));
}
