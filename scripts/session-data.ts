//! Generate the real, deterministic session data the visual harness embeds.
//! Runs the actual pipeline (executeProse + session ledger) and emits the full
//! ledger — every step carries its genuine result.value (real note data from the
//! factory). The artifact is static, so this data is computed once here; the UI
//! renders real factory output, not fakes.

import { createSession, say } from '../ts/session/session.ts';
import { executeProse } from '../ts/intent/execute.ts';

const utterances = [
  'generate a C minor pentatonic, 4 bars, sparse',
  'make a 16 bar F# dorian groove',
  'create 8 bar Bb blues dense seed 7',
  'run a 2 octave Bb blues scale in sixteenths',
  'merge in A minor',
  'transpose up 5 semitones in G mixolydian',
  'show me the D harmonic minor scale',
  'tempo ramp from 80 to 160 in 5 steps in C major',
  'quantize to the eighth note grid in D dorian',
  '   ', // refusal — proves errors record into history
];

const session = utterances.reduce(
  (s, prose) => say(s, prose, executeProse),
  createSession(),
);

const exportable = session.state.ledger.map((step) => ({
  seq: step.seq,
  parent: step.parent,
  hash: step.hash,
  prose: step.prose,
  intent: step.intent,
  result: step.result,
}));

process.stdout.write(JSON.stringify({ steps: exportable, head: session.state.head }, null, 2));
