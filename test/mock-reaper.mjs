// Mock REAPER bridge: speaks the ReaperBridge.lua wire protocol and echoes
// every Lua payload back, so the MCP pipeline is verifiable without REAPER.
// Fault-injection modes (env):
//   MOCK_DELAY_MS=1200   hold each response before sending (timeout paths)
//   MOCK_DRIBBLE=1       split each response across TCP writes (partial-read paths)
import net from "node:net";

const port = Number(process.env.MOCK_PORT ?? 7799);
const delayMs = Number(process.env.MOCK_DELAY_MS ?? 0);
const dribble = process.env.MOCK_DRIBBLE === "1";
let lastCode = "";
let lastId = 0;

function respond(sock, line) {
  const send = () => {
    if (!dribble || line.length < 48) { sock.write(line + "\n"); return; }
    sock.write(line.slice(0, 24));
    setTimeout(() => sock.write(line.slice(24) + "\n"), 30);
  };
  if (delayMs > 0) setTimeout(send, delayMs); else send();
}

net.createServer(sock => {
  let buf = "";
  let want = 0;
  sock.on("data", d => {
    buf += d.toString("utf8");
    for (;;) {
      if (!want) {
        const nl = buf.indexOf("\n");
        if (nl < 0) return;
        const m = /^(\S+) (\d+)$/.exec(buf.slice(0, nl));
        buf = buf.slice(nl + 1);
        if (!m) { respond(sock, '{"id":-1,"ok":false,"error":"bad header"}'); return; }
        lastId = Number(m[1]); want = Number(m[2]);
      } else if (buf.length >= want) {
        lastCode = buf.slice(0, want);
        buf = buf.slice(want); want = 0;
        const res = { mock: true, received_chars: lastCode.length, code: lastCode };
        respond(sock, JSON.stringify({ id: lastId, ok: true, result: res }));
      } else return;
    }
  });
}).listen(port, "127.0.0.1", () => console.log(`mock-reaper on ${port}`));

export function getLastCode() { return lastCode; }
