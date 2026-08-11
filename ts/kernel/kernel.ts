//! Universal kernel abstraction. A Kernel is a verified domain: it parses raw
//! params into constructive state (refusing the unrepresentable — Gate 1) and
//! exposes a closed set of named, pure, deterministic operations over that state.
//!
//! This is the tech-agnostic spine. Music is the first kernel; Blender, video,
//! or any other domain plugs in by implementing this one interface. The intent
//! layer matches English to a kernel operation; the session ledger records every
//! verified step; the eval layer proves the pipeline. Nothing downstream knows
//! which kernel answered — it reads KernelResult.

import type { ParseResult } from '../music/pitch.ts';

/** A kernel operation's verified output. Unknown shape by design — the kernel owns it. */
export interface KernelResult {
  readonly ok: boolean;
  readonly value?: unknown;
  readonly reason?: string;
}

export function okResult(value: unknown): KernelResult {
  return { ok: true, value };
}

export function failResult(reason: string): KernelResult {
  return { ok: false, reason };
}

/**
 * One verified operation of a kernel.
 *  - `parse` is Gate 1: raw params → constructive input, or a named refusal.
 *  - `run` is pure + deterministic over constructive input.
 * The operation never re-validates what `parse` already proved.
 */
export interface KernelOp<I, O> {
  readonly name: string;
  readonly description: string;
  parse(raw: unknown): ParseResult<I>;
  run(input: I): KernelResult;
}

/**
 * A verified domain. A closed set of named operations. The registry holds every
 * kernel; the intent layer dispatches by name. Adding a domain = implement this
 * + register it. Nothing else changes.
 */
export interface Kernel {
  readonly name: string;
  readonly description: string;
  readonly operations: readonly { readonly name: string; readonly description: string }[];
  /** Gate 1 for the whole kernel: raw params → constructive seed state, or refusal. */
  parse(raw: unknown): ParseResult<unknown>;
  /** Run a named operation over already-parsed params. */
  run(operation: string, raw: unknown): KernelResult;
}
