//! A Session Step — one immutable, content-addressed record in the pair-
//! programming ledger. A step captures exactly one interaction: what the
//! producer said (prose), what it parsed into (intent), and what came back
//! (result). Steps are append-only and immutable; the session state is the fold
//! of this ledger (valoric's `state = fold(ledger)` law).
//!
//! Content-addressing: each step carries a `hash` derived purely from its own
//! content + its parent's hash, forming a chain. Tampering with any earlier step
//! invalidates every subsequent hash — the integrity check the eval layer uses to
//! prove history was not rewritten. No timestamps: ordering is the ledger index,
//! so two sessions with the same steps have byte-identical hashes (determinism).

import type { Intent } from '../intent/intent.ts';

/** A serializable snapshot of an execution outcome. Self-contained (no refs). */
export interface StepResult {
  readonly ok: boolean;
  /** Present when ok. A JSON-safe serialized kernel value. */
  readonly value?: unknown;
  /** Present when !ok. The named refusal rule. */
  readonly refusalRule?: string;
  readonly refusalMsg?: string;
}

/** A snapshot of the intent, or null when prose failed to parse. */
export interface StepIntent {
  readonly kernel: string;
  readonly operation: string;
  readonly params: Record<string, unknown>;
  readonly confidence: number;
}

export interface Step {
  readonly seq: number; // ledger index (0-based); the ordering, not a timestamp
  readonly parent: string | null; // hash of previous step; null only for genesis
  readonly prose: string;
  readonly intent: StepIntent | null;
  readonly result: StepResult;
  readonly hash: string; // content address of (seq, parent, prose, intent, result)
}

/** FNV-1a 32-bit → 8-hex-char string. Pure, deterministic, no deps. */
function fnv1a(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Content address of a step. Pure function of (seq, parent, prose, intent, result). */
export function hashStep(
  seq: number,
  parent: string | null,
  prose: string,
  intent: StepIntent | null,
  result: StepResult,
): string {
  // Canonical, stable JSON (no spaces) so hashing is byte-stable across runs.
  const canonical = JSON.stringify([seq, parent, prose, intent, result]);
  return fnv1a(canonical);
}

/** Fold helper: build the StepIntent from a parsed Intent, or null. Pure. */
export function snapshotIntent(intent: Intent | undefined): StepIntent | null {
  if (intent === undefined) return null;
  return {
    kernel: intent.kernel,
    operation: intent.operation,
    params: intent.params,
    confidence: intent.confidence,
  };
}

/** Fold helper: build a StepResult from an ExecuteResult-shaped object. Pure. */
export function snapshotResult(r: {
  ok: boolean;
  value?: unknown;
  refusal?: { rule: string; msg: string };
}): StepResult {
  if (r.ok) return { ok: true, value: r.value };
  return {
    ok: false,
    ...(r.refusal?.rule ? { refusalRule: r.refusal.rule } : {}),
    ...(r.refusal?.msg ? { refusalMsg: r.refusal.msg } : {}),
  };
}

/**
 * Construct a step for the ledger. Pure: given the seq, parent hash, prose, and
 * the already-executed result, it freezes an immutable, hashed record. The
 * caller performs execution; this only records it, so step construction stays
 * deterministic and replayable.
 */
export function makeStep(
  seq: number,
  parent: string | null,
  prose: string,
  intent: StepIntent | null,
  result: StepResult,
): Step {
  const hash = hashStep(seq, parent, prose, intent, result);
  return Object.freeze({ seq, parent, prose, intent, result, hash });
}
