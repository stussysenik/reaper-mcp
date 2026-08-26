#!/usr/bin/env node
import { closeBridge } from "./bridge.js";
import { main } from "./cli.js";

// Never call process.exit() on the one-shot paths: it races stream flush and
// truncates piped stdout/stderr. Tear the socket down, set exitCode, and let
// the event loop drain naturally.
main(process.argv.slice(2))
  .then(code => { closeBridge(); process.exitCode = code ?? 0; })
  .catch(e => {
    console.error(`error: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  });
