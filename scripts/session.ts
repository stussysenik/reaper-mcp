#!/usr/bin/env node
//! Live pair-programming session demo. Feeds a producer's utterance list through
//! the session ledger and prints the full transcript + integrity proof. This is
//! the "infinite history, replayable, deterministic" face of the tool: every
//! utterance is an immutable, content-addressed step, and the session proves its
//! own chain integrity at the end. Exits non-zero if the chain is broken.

import { createSession, say, verifyChain, transcript } from '../ts/session/session.ts';
import { executeProse } from '../ts/intent/execute.ts';

const utterances = [
  'generate a C minor pentatonic, 4 bars, sparse',
  'make a 16 bar F# dorian groove',
  'show me the D harmonic minor scale',
  'run a 2 octave Bb blues scale in sixteenths',
  'tempo ramp from 80 to 160 in 5 steps in C major',
  '   ', // a refusal, to prove errors are recorded too
];

const session = utterances.reduce(
  (s, prose) => say(s, prose, executeProse),
  createSession(),
);

console.log(JSON.stringify(transcript(session), null, 2));

const broken = verifyChain(session);
if (broken !== -1) {
  console.error(`\nCHAIN BROKEN at step ${broken}`);
  process.exit(1);
}
console.log(`\nCHAIN INTACT: ${session.state.stepCount} steps, ${session.state.okCount} ok, ${session.state.errorCount} errors.`);
