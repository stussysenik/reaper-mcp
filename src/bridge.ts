import net from "node:net";
import { log } from "./log.js";

const HOST = "127.0.0.1";
export const PORT = Number(process.env.REAPER_MCP_PORT ?? 7777);
const CONNECT_TIMEOUT_MS = Number(process.env.REAPER_MCP_CONNECT_TIMEOUT_MS ?? 1500);
export const REQUEST_TIMEOUT_MS = Number(process.env.REAPER_MCP_TIMEOUT_MS ?? 8000);
const RETRY_DELAYS_MS = [120, 400]; // bounded retry on mid-flight connection loss only

interface Pending { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }

let sock: net.Socket | null = null;
let connecting: Promise<net.Socket> | null = null;
let buf = "";
let nextId = 1;
const pending = new Map<number, Pending>();

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));

function failAll(err: Error): void {
  for (const p of pending.values()) { clearTimeout(p.timer); p.reject(err); }
  pending.clear();
}

async function ensureSocket(): Promise<net.Socket> {
  if (sock && !sock.destroyed && sock.writable) return sock;
  if (connecting) return connecting;
  connecting = new Promise<net.Socket>((resolve, reject) => {
    const s = net.connect({ host: HOST, port: PORT });
    s.setNoDelay(true);
    s.setKeepAlive(true, 10_000);
    const connectTimer = setTimeout(() => {
      s.destroy();
      reject(new Error(`Bridge connect timed out after ${CONNECT_TIMEOUT_MS}ms at ${HOST}:${PORT}`));
    }, CONNECT_TIMEOUT_MS);
    const onErr = (e: Error) => {
      clearTimeout(connectTimer); connecting = null; s.destroy();
      reject(new Error(
        `Cannot reach REAPER bridge at ${HOST}:${PORT} (${e.message}). ` +
        `Open REAPER and run ReaperBridge.lua once (Actions > Load ReaScript), then run 'reaper-mcp doctor'.`));
    };
    s.once("error", onErr);
    s.once("connect", () => {
      clearTimeout(connectTimer);
      s.removeListener("error", onErr);
      s.on("error", () => failAll(new Error("REAPER bridge connection lost")));
      s.on("close", () => {
        if (sock === s) sock = null;
        log("debug", "bridge disconnected");
        failAll(new Error("REAPER bridge connection lost"));
      });
      s.on("data", onData);
      sock = s; connecting = null;
      log("info", "bridge connected", { host: HOST, port: PORT });
      resolve(s);
    });
  });
  return connecting;
}

function onData(chunk: Buffer): void {
  buf += chunk.toString("utf8");
  let nl: number;
  while ((nl = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
    if (!line.trim()) continue;
    let msg: { id?: number; ok?: boolean; result?: unknown; error?: string };
    try { msg = JSON.parse(line); } catch { continue; }
    const p = pending.get(msg.id ?? -1);
    if (!p) continue;
    pending.delete(msg.id ?? -1);
    clearTimeout(p.timer);
    if (msg.ok) p.resolve(msg.result);
    else p.reject(new Error(`REAPER error: ${msg.error}`));
  }
}

async function requestOnce(code: string, timeoutMs: number): Promise<unknown> {
  const id = nextId++;
  const s = await ensureSocket();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(
        `Bridge timeout after ${timeoutMs}ms — REAPER may be busy or its UI blocked by a dialog.`));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    const body = Buffer.from(code, "utf8");
    s.write(`${id} ${body.length}\n`);
    s.write(body);
  });
}

/**
 * Execute Lua inside REAPER, returning the chunk's return value.
 * Retries transient mid-flight connection loss with bounded backoff so
 * unattended sessions survive REAPER restarts between calls. Deterministic
 * failures (Lua errors, timeouts, refused connects) are not retried.
 */
export async function evalLua(code: string, timeoutMs = REQUEST_TIMEOUT_MS): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await requestOnce(code, timeoutMs);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const transient = /connection lost|ECONNRESET|EPIPE/i.test(msg);
      if (!transient || attempt >= RETRY_DELAYS_MS.length) throw e;
      sock = null;
      log("info", "retrying after connection loss", { attempt: attempt + 1, delay_ms: RETRY_DELAYS_MS[attempt] });
      await sleep(RETRY_DELAYS_MS[attempt]!);
    }
  }
}

/** Close the bridge socket so one-shot commands can drain streams and exit cleanly. */
export function closeBridge(): void {
  if (sock) { const s = sock; sock = null; s.destroy(); }
}

/* ---------------------------------------------------------- lua codegen -- */

/** Escape a JS string into a single-quoted Lua literal. */
export const q = (s: string): string =>
  "'" + s.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\r/g, "").replace(/\n/g, "\\n") + "'";

/** Serialize an acyclic JS value into a Lua table expression. */
export function luaVal(v: unknown, depth = 0): string {
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "0";
  if (typeof v === "boolean") return String(v);
  if (typeof v === "string") return q(v);
  if (depth > 6 || typeof v !== "object" || v === null) return "nil";
  if (Array.isArray(v)) return "{" + v.map(x => luaVal(x, depth + 1)).join(",") + "}";
  const kv = Object.entries(v as Record<string, unknown>)
    .filter(([, val]) => val !== undefined)
    .map(([k, val]) => `${k.replace(/[^A-Za-z0-9_]/g, "")}=${luaVal(val, depth + 1)}`);
  return "{" + kv.join(",") + "}";
}

/** Shared Lua prelude resolving a track by name (case-insensitive) or 0-based index. */
const RESOLVE = `
local function resolve(sel)
  if sel == nil then return nil end
  local n = tonumber(sel)
  if n then return reaper.GetTrack(0, n) end
  for i = 0, reaper.CountTracks(0) - 1 do
    local tr = reaper.GetTrack(0, i)
    local _, nm = reaper.GetTrackName(tr)
    if nm:lower() == tostring(sel):lower() then return tr, i end
  end
  return nil
end
`;

export const withResolve = (body: string): string => RESOLVE + "\n" + body;

/** Wrap mutating Lua in an undo point so producers can Cmd+Z agent actions. */
export const undo = (label: string, body: string): string =>
  `reaper.Undo_BeginBlock2(0)\n${body}\nreaper.Undo_EndBlock2(0, ${q(label)}, -1)\n`;

export const dbToLinear = (db: number): number => Math.pow(10, db / 20);
