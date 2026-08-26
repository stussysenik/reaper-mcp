// Offline verification: mock REAPER bridge + real MCP server + real CLI.
// Proves the product loop end-to-end without REAPER installed.
import { spawn } from "node:child_process";
import { execSync } from "node:child_process";

const PORT = 7799;
let failures = 0;
const assert = (cond, label) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}`);
  if (!cond) failures++;
};

/* ---------------- unit: pure music math (compiled dist) ---------------- */
const notes = await import("../dist/tools/notes.js");
assert(notes.toMidi("C4") === 60 && notes.toMidi("Db3") === 49 && notes.toMidi("F#5") === 78, "toMidi pitch names");
assert(notes.toMidi(72) === 72, "toMidi passthrough");
assert(JSON.stringify(notes.parseChord("Am7").intervals) === "[0,3,7,10]", "parseChord Am7");
assert(JSON.stringify(notes.parseChord("Cmaj7").intervals) === "[0,4,7,11]", "parseChord Cmaj7");
assert(notes.euclid(16, 4).filter(Boolean).length === 4, "euclid pulse count");
assert(notes.euclid(8, 3)[0] === true && notes.euclid(8, 3).reduce((a, b) => a + b) === 3, "euclid distribution");
const gridNotes = notes.parseDrumGrid("kick x...x...x..x....\nsnare ....x.......x...");
assert(gridNotes.length === 6 && gridNotes[0].pitch === 36 && gridNotes[4].pitch === 38, "drum grid parse");

/* ---------------- unit: Lua codegen escaping ---------------- */
const bridge = await import("../dist/bridge.js");
const esc = bridge.q("It's \"live\"\nnext");
assert(esc.startsWith("'") && esc.endsWith("'") && esc.includes("\\'") && esc.includes("\\n"),
  "q() escapes quotes and newlines for Lua");
assert(bridge.luaVal({ name: "a'b", vel: 100 }).includes("name='a\\'b'"), "luaVal escapes nested strings");

/* ---------------- infrastructure helpers ---------------- */
function bootMock(port, extraEnv = {}) {
  return new Promise((res, rej) => {
    const m = spawn(process.execPath, ["test/mock-reaper.mjs"],
      { env: { ...process.env, MOCK_PORT: String(port), ...extraEnv } });
    const fail = setTimeout(() => rej(new Error(`mock did not boot on ${port}`)), 10000);
    m.stdout.on("data", d => {
      if (d.toString().includes("mock-reaper")) { clearTimeout(fail); res(m); }
    });
    m.stderr.on("data", d => process.stderr.write(`[mock:${port}] ${d}`));
  });
}

async function killPort(port) {
  try { execSync(`lsof -ti :${port} | xargs kill -9`, { stdio: "ignore" }); } catch {}
}
for (const p of [PORT, PORT + 1, PORT + 2]) await killPort(p);

function startMcp(port) {
  const p = spawn(process.execPath, ["dist/index.js"], {
    env: { ...process.env, REAPER_MCP_PORT: String(port) },
  });
  let buf = "";
  const waiters = new Map();
  let nextId = 1;
  p.stdout.on("data", chunk => {
    buf += chunk.toString();
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        const w = waiters.get(msg.id);
        if (w) { waiters.delete(msg.id); w(msg); }
      } catch { /* partial */ }
    }
  });
  return {
    proc: p,
    rpc(method, params) {
      return new Promise((resolve, reject) => {
        const id = nextId++;
        const t = setTimeout(() => reject(new Error(`rpc timeout: ${method}`)), 20000);
        waiters.set(id, msg => { clearTimeout(t); resolve(msg); });
        p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      });
    },
    async init() {
      await this.rpc("initialize", {
        protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "smoke", version: "0" },
      });
      p.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
    },
    kill() { p.kill(); },
  };
}

const codeOf = resp => {
  try { return JSON.parse(resp.result?.content?.[0]?.text ?? "{}")?.code ?? ""; } catch { return ""; }
};
const textOf = resp => resp.result?.content?.[0]?.text ?? "";

/* ---------------- scenario A: full tool surface over clean bridge ------- */
let mock = await bootMock(PORT);
let mcp = startMcp(PORT);
await mcp.init();

const list = await mcp.rpc("tools/list", {});
const toolNames = list.result.tools.map(t => t.name);
const expected = ["reaper_ping", "reaper_eval", "transport", "session_state",
  "track_create", "track_set", "fx_add", "midi_write", "chord_write", "drums_write",
  "arp_write", "session_set", "marker_add", "loop_set", "project_save"];
assert(expected.every(t => toolNames.includes(t)),
  `all ${expected.length} tools registered (${toolNames.length} found)`);

assert(textOf(await mcp.rpc("tools/call", { name: "reaper_ping", arguments: {} })).includes('"mock":true'),
  "ping round-trips through bridge protocol");

const drums = await mcp.rpc("tools/call", {
  name: "drums_write",
  arguments: { track: "Drums", atBar: 3, bars: 1, grid: "kick x...x...\nsnare ....x..." },
},);
const drumCode = codeOf(drums);
assert(drumCode.includes("resolve('Drums')") && drumCode.includes("local BAR = 3"),
  "drums_write resolves track by name on bar 3");
assert((drumCode.match(/\{pitch=/g) ?? []).length === 3 && drumCode.includes("MIDI_InsertNote"),
  "drums_write carries 3 hits as data");

const chord = await mcp.rpc("tools/call", {
  name: "chord_write",
  arguments: { track: "Keys", atBar: 1, symbols: ["Am7", "Fmaj7"], durationBeats: 4, octave: 4 },
});
const chordCode = codeOf(chord);
assert(chordCode.includes("pitch=69") && chordCode.includes("pitch=65"), "chord_write voices A4=69 / F4=65 roots");
assert((chordCode.match(/\{pitch=/g) ?? []).length === 8, "chord_write stacks 4+4 tones");

assert(textOf(await mcp.rpc("tools/call", { name: "drums_write", arguments: { grid: "bongo x.x." } }))
  .includes("unknown drum"), "bad grid -> friendly error");

const mixCode = codeOf(await mcp.rpc("tools/call",
  { name: "track_set", arguments: { track: "Bass", volumeDb: -6, solo: true } }));
assert(mixCode.includes("D_VOL") && mixCode.includes("I_SOLO") && mixCode.includes("Undo_BeginBlock2"),
  "track_set mixes inside an undo block");

const prompts = await mcp.rpc("prompts/list", {});
assert(prompts.result.prompts.length === 2, "producer recipes exposed as prompts");

/* ---------------- scenario B: self-healing reconnect ---------------- */
mock.kill(); // bridge dies mid-session
await new Promise(r => setTimeout(r, 300));
mock = await bootMock(PORT); // comes back on same port
const rePing = textOf(await mcp.rpc("tools/call", { name: "reaper_ping", arguments: {} }));
assert(rePing.includes('"mock":true'), "client recovers automatically after bridge restart");
mcp.kill();

/* ---------------- scenario C: split TCP writes still deliver ------------ */
let mock2 = await bootMock(PORT + 1, { MOCK_DRIBBLE: "1" });
let mcp2 = startMcp(PORT + 1);
await mcp2.init();
assert(textOf(await mcp2.rpc("tools/call", { name: "reaper_ping", arguments: {} })).includes('"mock":true'),
  "responses split across TCP packets reassemble correctly");
mcp2.kill(); mock2.kill();

/* ---------------- scenario D: timeout surfaces a clear error ----------- */
const mock3 = await bootMock(PORT + 2, { MOCK_DELAY_MS: 1500 });
let timedOut = false;
try {
  execSync(`REAPER_MCP_PORT=${PORT + 2} REAPER_MCP_TIMEOUT_MS=300 node dist/index.js eval 'return 1'`,
    { cwd: process.cwd(), stdio: "pipe", timeout: 15000 });
} catch (e) {
  timedOut = e.status !== 0 && String(e.stderr).includes("timeout");
}
assert(timedOut, "slow bridge -> clear timeout error, non-zero exit");

/* ---------------- scenario E: operator CLI ------------------------------ */
const evalOut = JSON.parse(execSync(`REAPER_MCP_PORT=${PORT} node dist/index.js eval 'return 41+1'`,
  { cwd: process.cwd(), encoding: "utf8", stderr: "ignore" }));
assert(evalOut?.mock === true && evalOut?.code === "return 41+1",
  "cli eval pipes Lua through the bridge and returns JSON on stdout");

const doctorJson = JSON.parse(execSync(`REAPER_MCP_PORT=${PORT} node dist/index.js doctor --json`,
  { cwd: process.cwd(), encoding: "utf8" }));
assert(doctorJson.status === "healthy" && doctorJson.mock === true, "doctor --json reports healthy");

mock.kill(); mock3.kill();
console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL GREEN");
process.exit(failures ? 1 : 0);
