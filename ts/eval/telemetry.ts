//! Telemetry — structured, replayable evidence of an eval run. Every case run
//! appends an immutable record (a valoric-style append-only step). The report is
//! the fold of those records. Records are fully serializable and content-sortable,
//! so two runs of the same dataset produce byte-identical telemetry — the
//! "outcome engineering" audit trail that proves the system behaved as specified.

import type { Intent } from '../intent/intent.ts';
import type { OutcomeResult } from './outcome.ts';

export interface CheckRecord {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
}

export interface CaseRecord {
  readonly id: string;
  readonly prose: string;
  readonly ok: boolean;
  readonly refused: boolean;
  readonly refusalRule: string | null;
  readonly operation: string | null;
  readonly kernel: string | null;
  readonly checks: readonly CheckRecord[];
}

export interface EvalReport {
  readonly passed: number;
  readonly failed: number;
  readonly total: number;
  readonly allPassed: boolean;
  readonly cases: readonly CaseRecord[];
}

/** Fold a list of case records into a summary report. Pure. */
export function summarize(records: readonly CaseRecord[]): EvalReport {
  const passed = records.filter((r) => r.ok).length;
  return {
    passed,
    failed: records.length - passed,
    total: records.length,
    allPassed: passed === records.length,
    cases: records,
  };
}

/** A stable, deterministic serialization of a report (sorted keys via JSON).
 *  Used by the gate and by persistence; identical runs yield identical bytes. */
export function serializeReport(report: EvalReport): string {
  return JSON.stringify(report, null, 2);
}

export interface IntentLike {
  readonly operation: string;
  readonly kernel: string;
}

/** Build a CaseRecord from a run. `checks` are the paired, named results. Pure fold step. */
export function recordCase(
  id: string,
  prose: string,
  intent: IntentLike | undefined,
  refused: boolean,
  refusalRule: string | undefined,
  checks: readonly CheckRecord[],
): CaseRecord {
  return {
    id,
    prose,
    ok: checks.every((c) => c.ok),
    refused,
    refusalRule: refusalRule ?? null,
    operation: intent?.operation ?? null,
    kernel: intent?.kernel ?? null,
    checks,
  };
}
