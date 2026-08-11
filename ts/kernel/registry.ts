//! Kernel registry. The closed map of verified domains. Adding a domain means
//! implementing Kernel and registering it here — nothing else changes. The
//! intent layer and the MCP surface both dispatch through this, so no caller
//! names a kernel by string anywhere else.

import type { Kernel } from './kernel.ts';
import { musicKernel } from './music.ts';

const kernels = new Map<string, Kernel>();

/** Register a kernel. Idempotent for a given name (last write wins). */
export function register(kernel: Kernel): void {
  kernels.set(kernel.name, kernel);
}

/** Look up a kernel by name. Returns undefined when unknown — caller refuses. */
export function get(name: string): Kernel | undefined {
  return kernels.get(name);
}

/** All registered kernels, in registration order. */
export function list(): Kernel[] {
  return [...kernels.values()];
}

/** True when a kernel with this name is registered. */
export function has(name: string): boolean {
  return kernels.has(name);
}

// The music kernel ships with the factory.
register(musicKernel);
