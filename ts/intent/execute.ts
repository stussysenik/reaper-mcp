//! Intent execution: parse → validate → run. The full pipeline a producer's
//! prose travels through to become a kernel result. Each stage is a named gate;
//! a failure at any stage short-circuits with a refusal — nothing downstream
//! ever sees an unverified input.
//!
//! `executeProse` is the one-shot. `executeIntent` runs an already-parsed Intent
//! (Gate 2 + run) — used by the session ledger to replay history deterministically.

import type { Intent, IntentParseResult } from './intent.ts';
import { parseIntent } from './parse.ts';
import { validateIntent } from './validate.ts';
import { get } from '../kernel/registry.ts';

export interface ExecuteResult {
  readonly ok: boolean;
  readonly value?: unknown;
  readonly intent?: Intent;
  readonly refusal?: { readonly rule: string; readonly path: string; readonly msg: string };
}

/** Run a parsed+validated intent through its kernel. Pure (kernels are pure). */
export function executeIntent(intent: Intent): ExecuteResult {
  const v = validateIntent(intent);
  if (!v.ok) return { ok: false, refusal: v.refusal!, intent };
  const kernel = get(intent.kernel)!;
  const result = kernel.run(intent.operation, intent.params);
  if (!result.ok) {
    return { ok: false, intent, refusal: { rule: 'kernel_run_failed', path: 'run', msg: result.reason ?? 'kernel refused' } };
  }
  return { ok: true, value: result.value, intent };
}

/** One-shot: prose → parse → validate → run. Deterministic (parse + kernels are pure). */
export function executeProse(prose: string): ExecuteResult {
  const parsed = parseIntent(prose);
  if (!parsed.ok) return { ok: false, refusal: parsed.refusal! };
  return executeIntent(parsed.intent!);
}
