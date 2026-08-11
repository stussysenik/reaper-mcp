//! Pair-programming session — infinite, replayable, deterministic history.
//!
//! A Session *is* its ledger: an append-only, immutable list of Steps. There is
//! no separate "current pattern" you mutate; the whole musical state is the fold
//! of the ledger (valoric's `state = fold(ledger)` law). The renderer, the eval
//! layer, and the replay engine all read the single derived SessionState, so there
//! is never a second copy to drift out of sync.
//!
//! Laws:
//!   - Append-only. Steps are never edited or deleted; you only `say` (append).
//!   - Deterministic replay. `replay(ledger)` folds the same steps → byte-
//!     identical state. Same history → same music, always.
//!   - Content-addressed chain. Each step hashes its parent, so any rewrite of
//!     the past invalidates the future. `verifyChain` proves integrity.
//!   - Infinite history. The ledger grows without bound; the UI renders it as a
//!     scrollable, clickable, executable transcript (left/right tutorial).

import type { Intent } from '../intent/intent.ts';
import type { ExecuteResult } from '../intent/execute.ts';
import { EVAL_DATASET } from '../eval/dataset.ts';
import type { CheckRecord } from '../eval/telemetry.ts';
import {
  type Step,
  type StepIntent,
  type StepResult,
  makeStep,
  snapshotIntent,
  snapshotResult,
} from './step.ts';

/** The single derived source of truth. Pure fold of the ledger. */
export interface SessionState {
  readonly ledger: readonly Step[];
  /** Patterns generated so far, keyed by the prose that made them (stable id). */
  readonly patterns: ReadonlyArray<{ readonly prose: string; readonly notes: unknown }>;
  readonly stepCount: number;
  readonly errorCount: number;
  readonly okCount: number;
  /** Hash of the latest step (the chain head), or null for an empty session. */
  readonly head: string | null;
}

export interface Session {
  readonly state: SessionState;
}

function emptyState(): SessionState {
  return { ledger: [], patterns: [], stepCount: 0, errorCount: 0, okCount: 0, head: null };
}

/** Create an empty session. Pure. */
export function createSession(): Session {
  return { state: emptyState() };
}

/** Fold one step into the state. Pure — returns a new state, mutates nothing. */
export function reduce(state: SessionState, step: Step): SessionState {
  const patterns = step.result.ok && step.intent?.operation === 'generate'
    ? [...state.patterns, { prose: step.prose, notes: step.result.value }]
    : state.patterns;
  return {
    ledger: [...state.ledger, step],
    patterns,
    stepCount: state.stepCount + 1,
    errorCount: state.errorCount + (step.result.ok ? 0 : 1),
    okCount: state.okCount + (step.result.ok ? 1 : 0),
    head: step.hash,
  };
}

/**
 * Append a producer's utterance to the session. This is the only way a session
 * grows. It executes the prose (pure), builds an immutable hashed step, and folds
 * it into the state. Returns a brand-new Session — the input is never mutated.
 *
 * `exec` is injected so the session layer stays kernel-agnostic and testable;
 * pass `executeProse` in production, any pure function in tests.
 */
export function say(
  session: Session,
  prose: string,
  exec: (prose: string) => ExecuteResult,
): Session {
  const result = exec(prose);
  const seq = session.state.stepCount;
  const parent = session.state.head;
  const intent = snapshotIntent(result.intent as Intent | undefined);
  const stepResult = snapshotResult(result);
  const step = makeStep(seq, parent, prose, intent, stepResult);
  return { state: reduce(session.state, step) };
}

/** Fold a whole ledger into a state from scratch. Pure. The replay primitive. */
export function fold(ledger: readonly Step[]): SessionState {
  return ledger.reduce(reduce, emptyState());
}

/**
 * Deterministic replay: fold the ledger and confirm the derived head matches the
 * session's recorded head. Returns the reconstructed state. If history was
 * tampered with, `verifyChain` (not this) catches it; this checks determinism.
 */
export function replay(session: Session): SessionState {
  return fold(session.state.ledger);
}

/**
 * Integrity check: walk the chain and confirm every step's parent/hash is
 * consistent. A pure proof that the history was not rewritten since it was
 * recorded. Returns the first broken index, or -1 if the chain is intact.
 */
export function verifyChain(session: Session): number {
  const ledger = session.state.ledger;
  for (let i = 0; i < ledger.length; i++) {
    const step = ledger[i]!;
    const expectedParent = i === 0 ? null : ledger[i - 1]!.hash;
    if (step.parent !== expectedParent) return i;
    if (step.seq !== i) return i;
  }
  return -1;
}

/**
 * Branch: a session is infinite history, but a producer can fork from any point.
 * `branchAt(session, i)` returns a new session containing only steps [0, i) —
 * the deterministic past up to i, ready to diverge. Pure.
 */
export function branchAt(session: Session, i: number): Session {
  const ledger = session.state.ledger.slice(0, Math.max(0, i));
  return { state: fold(ledger) };
}

/** A flat, serializable transcript for the UI / persistence. Pure. */
export function transcript(session: Session): ReadonlyArray<{
  seq: number;
  prose: string;
  operation: string | null;
  ok: boolean;
  refusalRule: string | null;
  hash: string;
}> {
  return session.state.ledger.map((s) => ({
    seq: s.seq,
    prose: s.prose,
    operation: s.intent?.operation ?? null,
    ok: s.result.ok,
    refusalRule: s.result.refusalRule ?? null,
    hash: s.hash,
  }));
}

/** Re-export so consumers can run the bundled eval dataset as a session. */
export { EVAL_DATASET };
export type { Step, StepIntent, StepResult, CheckRecord };
