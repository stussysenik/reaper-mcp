//! Gate 2: validate an Intent against the registry without executing it. The
//! proposer (the parse layer, or an LLM) emits an Intent; this gate confirms the
//! kernel exists, the operation exists, and the params parse through the kernel's
//! own Gate 1. A validated Intent is *executable* — run it through `executeIntent`.
//! An invalid one returns a named refusal. This is the boundary that makes an
//! unrepresentable request unbillable.

import type { Intent, IntentParseResult } from './intent.ts';
import { refusal } from './intent.ts';
import { get } from '../kernel/registry.ts';
import type { Kernel } from '../kernel/kernel.ts';

/** Validate an Intent. Pure: reads the registry, parses params, runs nothing. */
export function validateIntent(intent: Intent): IntentParseResult {
  const kernel: Kernel | undefined = get(intent.kernel);
  if (kernel === undefined) {
    return refusal('unknown_kernel', 'kernel', `no kernel named '${intent.kernel}'`);
  }
  const opNames = kernel.operations.map((o) => o.name);
  if (!opNames.includes(intent.operation)) {
    return refusal(
      'unknown_operation',
      'operation',
      `kernel '${intent.kernel}' has no operation '${intent.operation}'; known: ${opNames.join(', ')}`,
    );
  }
  const parsed = kernel.parse(intent.params);
  if (!parsed.ok) {
    return refusal('params_rejected', 'params', parsed.reason ?? 'params failed kernel validation');
  }
  return { ok: true, intent };
}
