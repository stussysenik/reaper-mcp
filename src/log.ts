/** Structured JSON logging to stderr. stdout is reserved for the MCP protocol. */

type Level = "debug" | "info" | "error";
const LEVELS: Record<Level, number> = { debug: 10, info: 20, error: 30 };

const min = LEVELS[(process.env.REAPER_MCP_LOG_LEVEL as Level) in LEVELS
  ? (process.env.REAPER_MCP_LOG_LEVEL as Level)
  : "info"];

export function log(level: Level, msg: string, extra: Record<string, unknown> = {}): void {
  if (LEVELS[level] < min) return;
  process.stderr.write(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...extra }) + "\n");
}
