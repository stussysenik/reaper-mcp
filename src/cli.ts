#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { evalLua } from "./bridge.js";
import { install } from "./install.js";
import { log } from "./log.js";
import { buildServer, toolCount } from "./server.js";

const VERSION = "2.0.0";

const usage = `reaper-mcp ${VERSION} — turn REAPER into a programmable music computer

commands:
  reaper-mcp [serve]              run the MCP server over stdio (default)
  reaper-mcp eval '<lua>'         run Lua in REAPER once; JSON result on stdout
  reaper-mcp doctor               bridge health check; exit 0 means healthy
  reaper-mcp doctor --json        machine-readable health report
  reaper-mcp install              copy the bridge into REAPER and register its action
  reaper-mcp --version | --help

environment:
  REAPER_MCP_PORT                 bridge port            (default 7777)
  REAPER_MCP_TIMEOUT_MS           request timeout        (default 8000)
  REAPER_MCP_CONNECT_TIMEOUT_MS   connect timeout        (default 1500)
  REAPER_MCP_LOG_LEVEL            debug | info | error   (default info; logs go to stderr)
`;

/** Serve blocks forever — stdio transport + signal handlers own the process lifetime. */
async function cmdServe(): Promise<number> {
  const server = buildServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log("info", "reaper-mcp serving", { tools: toolCount(), pid: process.pid });
  let shuttingDown = false;
  for (const sig of ["SIGINT", "SIGTERM"] as const) {
    process.on(sig, () => {
      if (shuttingDown) return;
      shuttingDown = true;
      log("info", "shutting down", { signal: sig });
      process.exit(0);
    });
  }
  return new Promise(() => { /* hold open until signal or transport close */ });
}

async function cmdEval(code: string): Promise<number> {
  const res = await evalLua(code);
  process.stdout.write(JSON.stringify(res ?? null, null, 2) + "\n");
  return 0;
}

/** Health probe: TCP reachable AND protocol round-trip succeeds. */
export async function health(): Promise<{ ok: true; detail: Record<string, unknown> } |
  { ok: false; error: string }> {
  try {
    const res = await evalLua(
      "return { reaper = reaper.GetAppVersion(), bridge = BRIDGE_VERSION, tracks = reaper.CountTracks(0) }",
      Number(process.env.REAPER_MCP_CONNECT_TIMEOUT_MS ?? 1500) +
      Number(process.env.REAPER_MCP_TIMEOUT_MS ?? 8000),
    ) as { reaper?: string; bridge?: string; tracks?: number };
    return { ok: true, detail: res };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

async function cmdDoctor(json: boolean): Promise<number> {
  const h = await health();
  if (json) {
    const payload = h.ok
      ? { status: "healthy", ...h.detail }
      : { status: "unhealthy", error: h.error };
    (h.ok ? console.log : console.error)(JSON.stringify(payload, null, 2));
    return h.ok ? 0 : 1;
  }
  if (h.ok) {
    console.log(`healthy`);
    for (const [k, v] of Object.entries(h.detail)) console.log(`${k.padEnd(16)}${String(v)}`);
    return 0;
  }
  console.error(`unhealthy — ${h.error}`);
  return 1;
}

export async function main(argv: string[]): Promise<number> {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "serve") return cmdServe();
  if (cmd === "--version" || cmd === "-v") { console.log(VERSION); return 0; }
  if (cmd === "--help" || cmd === "-h") { console.log(usage); return 0; }
  switch (cmd) {
    case "eval": {
      const code = rest.find(a => !a.startsWith("--"));
      if (!code) { console.error("eval: pass Lua source as the first argument"); return 2; }
      return cmdEval(code);
    }
    case "doctor": return cmdDoctor(rest.includes("--json"));
    case "install": install(); return 0;
    default:
      console.error(`unknown command: ${cmd}\n\n${usage}`);
      return 2;
  }
}
