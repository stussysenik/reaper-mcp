//! Seeded deterministic PRNG. splitmix64. No Date.now, no Math.random — generation is
//! a pure function of the seed. Same seed → same stream, always. This is what makes
//! the factory deterministic and what the determinism property test locks down.

/** A 64-bit state held as two uint32s (JS numbers; bitwise ops are uint32). */
export interface RngState {
  readonly hi: number;
  readonly lo: number;
}

/** Seed a state from a single 32-bit integer. Pure. */
export function seedFromInt(seed: number): RngState {
  let lo = seed >>> 0;
  let hi = (seed * 0x9e3779b9) >>> 0;
  if (lo === 0 && hi === 0) hi = 0x9e3779b9; // avoid the zero fixed point
  return { hi, lo };
}

/** Seed a state from a string (FNV-1a). Pure. */
export function seedFromString(s: string): RngState {
  let lo = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    lo ^= s.charCodeAt(i);
    lo = Math.imul(lo, 0x01000193);
  }
  let hi = 0x811c9dc5;
  for (let i = s.length - 1; i >= 0; i--) {
    hi ^= s.charCodeAt(i);
    hi = Math.imul(hi, 0x01000193);
  }
  return seedFromInt((hi ^ lo) >>> 0);
}

function rotl32(x: number, k: number): number {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}

/** Next uint32 + new state. Pure. splitmix64 variant. */
export function nextU32(state: RngState): { value: number; state: RngState } {
  // state advance
  let lo = (state.lo + 0x9e3779b9) >>> 0;
  let hi = (state.hi + 0x6c078965 + (lo < state.lo ? 1 : 0)) >>> 0;
  // mix
  let z = lo;
  z = (z ^ (z >>> 16)) >>> 0;
  z = Math.imul(z, 0x85ebca6b) >>> 0;
  z = (z ^ (z >>> 13)) >>> 0;
  z = Math.imul(z, 0xc2b2ae35) >>> 0;
  z = (z ^ (z >>> 16)) >>> 0;
  return { value: z >>> 0, state: { hi, lo } };
}

/** Random float in [0, 1). Pure. */
export function nextFloat(state: RngState): { value: number; state: RngState } {
  const { value, state: s } = nextU32(state);
  return { value: value / 0x100000000, state: s };
}

/** Random integer in [0, max). Pure. */
export function nextInt(state: RngState, max: number): { value: number; state: RngState } {
  const { value, state: s } = nextU32(state);
  return { value: value % max, state: s };
}

/** Pick a random element from a non-empty array. Pure. */
export function pick<T>(state: RngState, arr: readonly T[]): { value: T; state: RngState } {
  const { value: i, state: s } = nextInt(state, arr.length);
  return { value: arr[i]!, state: s };
}

/** A small stateful wrapper for ergonomic sequential draws. */
export class Rng {
  private state: RngState;
  constructor(seed: number | string) {
    this.state = typeof seed === 'string' ? seedFromString(seed) : seedFromInt(seed);
  }
  nextU32(): number {
    const r = nextU32(this.state);
    this.state = r.state;
    return r.value;
  }
  nextFloat(): number {
    const r = nextFloat(this.state);
    this.state = r.state;
    return r.value;
  }
  nextInt(max: number): number {
    const r = nextInt(this.state, max);
    this.state = r.state;
    return r.value;
  }
  pick<T>(arr: readonly T[]): T {
    const r = pick(this.state, arr);
    this.state = r.state;
    return r.value;
  }
}
