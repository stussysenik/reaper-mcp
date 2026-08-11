#!/usr/bin/env node
//! Standalone eval gate. Runs the dataset through the full pipeline, prints a
//! structured report, and exits non-zero if any case fails any check. This is the
//! "data evals, outcome engineering, verified and proven" gate the verify script
//! invokes. Deterministic: same dataset → identical report → identical exit code.

import { EVAL_DATASET } from '../ts/eval/dataset.ts';
import { evaluate } from '../ts/eval/runner.ts';
import { serializeReport } from '../ts/eval/telemetry.ts';

const report = evaluate(EVAL_DATASET);
console.log(serializeReport(report));

if (!report.allPassed) {
  console.error(`\nEVAL FAIL: ${report.failed}/${report.total} cases failed.`);
  process.exit(1);
}
console.log(`\nEVAL PASS: ${report.passed}/${report.total} cases passed.`);
