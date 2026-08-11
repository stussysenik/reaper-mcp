#!/usr/bin/env bash
# Cumulative gate for reaper-mcp. Exits non-zero on any failure.
# Three layers, one invariant:
#   1. Constructive types  — tsc --noEmit (compile-time)
#   2. Runtime gates      — node:test suites (runtime)
#   3. Lean4 proofs       — lake build (when lean is available)
# Gates print what they did NOT prove (NOT PROVEN).

set -euo pipefail

PASS=0
FAIL=0
NOT_PROVEN=()

check() {
  local name="$1"; shift
  printf '%-40s' "$name"
  if "$@" >/tmp/reaper_gate_out 2>&1; then
    echo "PASS"
    PASS=$((PASS+1))
  else
    echo "FAIL"
    cat /tmp/reaper_gate_out
    FAIL=$((FAIL+1))
  fi
}

echo "── reaper-mcp cumulative gate ──"
echo

# Layer 1: compile-time (constructive types)
check "tsc --noEmit (constructive types)" npx tsc --noEmit

# Layer 2: runtime gates
check "core + factory + memory + agent + bridge tests" \
  node --experimental-strip-types --test ts/music/*.test.ts ts/memory/*.test.ts ts/agent/*.test.ts ts/bridge/*.test.ts

# Layer 2b: determinism replay (the property that locks down the factory)
check "determinism replay (100 seeds)" node --experimental-strip-types -e "
import { generate, makeSpec } from './ts/music/factory.ts';
import { parsePitchClass } from './ts/music/pitch.ts';
const c = parsePitchClass(0).value!;
let failures = 0;
for (let seed = 0; seed < 100; seed++) {
  const spec = makeSpec({ seed, root: c, mode: 'ionian', bars: 4 }).value!;
  const a = generate(spec);
  const b = generate(spec);
  if (JSON.stringify(a) !== JSON.stringify(b)) { failures++; }
}
if (failures > 0) { console.error(failures + ' non-deterministic seeds'); process.exit(1); }
console.log('100 seeds deterministic');
"

# Layer 2c: eval + telemetry gate (data evals, outcome engineering)
check "eval dataset (outcome checks)" node --experimental-strip-types scripts/eval.ts

# Layer 2d: intent + kernel + eval + session unit suites
check "intent + kernel + eval + session tests" \
  node --experimental-strip-types --test ts/intent/*.test.ts ts/kernel/*.test.ts ts/eval/*.test.ts ts/session/*.test.ts

# Layer 2e: pair-programming session (infinite replayable history + chain proof)
check "session ledger (replay + chain integrity)" node --experimental-strip-types scripts/session.ts

# Layer 2f: MCP server integration (boot over stdio, exercise new-layer tools)
check "MCP server integration (kernel/intent/session/eval)" \
  node --experimental-strip-types --test mcp/reaper/server.test.ts

# Layer 3: Lean4 proofs (only when lean is available)
if command -v lake >/dev/null 2>&1; then
  check "Lean4 proofs (lake build)" bash -c "cd lean4 && lake build"
else
  NOT_PROVEN+=("Lean4 proofs — lean NOT INSTALLED; run 'curl https://raw.githubusercontent.com/leanprover/lean4/master/elan-init.sh -sSf | sh' to verify proofs")
fi

echo
echo "── summary ──"
echo "PASS: $PASS"
echo "FAIL: $FAIL"

if [ ${#NOT_PROVEN[@]} -gt 0 ]; then
  echo
  echo "NOT PROVEN:"
  for item in "${NOT_PROVEN[@]}"; do
    echo "  - $item"
  done
fi

[ "$FAIL" -eq 0 ]
