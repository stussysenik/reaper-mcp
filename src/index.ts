#!/usr/bin/env node
import { main } from "./cli.js";

main(process.argv.slice(2))
  .then(code => process.exit(code))
  .catch(e => {
    console.error(`error: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
