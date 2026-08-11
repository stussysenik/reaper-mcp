//! MCP server integration test — boots the real server over stdio (newline-
//! delimited JSON-RPC 2.0) and exercises the new-layer tools end to end. This is
//! the transport-level proof: a client that speaks MCP can list, parse, run,
//! session-manage, and eval against the running server. No mocks — the same
//! binary `pnpm mcp` runs here is what an MCP host launches.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const serverPath = resolve(__dirname, 'server.ts');

/** A tiny MCP-over-stdio client: collects responses, dispatches by id. */
function mcpClient() {
  const proc = spawn('node', ['--experimental-strip-types', serverPath], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  const pending = new Map<number, (msg: any) => void>();
  const stdoutLines: string[] = [];

  proc.stdout.on('data', (chunk: Buffer) => {
    buf += chunk.toString('utf8');
    let idx: number;
    while ((idx = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (line.length === 0) continue;
      stdoutLines.push(line);
      try {
        const msg = JSON.parse(line);
        if (typeof msg.id === 'number' && pending.has(msg.id)) {
          pending.get(msg.id)!(msg);
          pending.delete(msg.id);
        }
      } catch {
        // ignore non-JSON stderr noise
      }
    }
  });

  let nextId = 1;
  let initDone = false;
  let initPromise: Promise<void> | null = null;
  /** MCP requires an initialize handshake before tool calls. Idempotent + concurrent-safe. */
  function ensureInit(): Promise<void> {
    if (initDone) return Promise.resolve();
    if (initPromise === null) {
      initPromise = call('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '0.0.0' } }).then(() => {
        initDone = true;
      });
    }
    return initPromise;
  }
  function call(method: string, params: Record<string, unknown> = {}): Promise<any> {
    const id = nextId++;
    const req = JSON.stringify({ jsonrpc: '2.0', id, method, params });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`timeout waiting for ${method} (id=${id})`));
      }, 10_000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        if (msg.error) reject(new Error(`${method}: ${msg.error.message}`));
        else resolve(msg.result);
      });
      proc.stdin.write(req + '\n');
    });
  }

  /** Call an MCP tool (initialize handshake happens automatically first).
   *  Unwraps the JSON envelope the server's `json()` helper wraps around every
   *  tool result, so tests read the domain value directly. */
  async function toolCall(name: string, arguments_: Record<string, unknown> = {}): Promise<any> {
    if (name !== 'initialize') await ensureInit();
    const res = await call('tools/call', { name, arguments: arguments_ });
    const out = res.content?.[0]?.text;
    if (out === undefined) return res;
    try { return JSON.parse(out); } catch { return out; }
  }

  return { call, toolCall, proc, stdoutLines };
}

test('MCP: listTools surfaces the new-layer tools', async () => {
  const c = mcpClient();
  try {
    const res = await c.call('tools/list');
    const names = res.tools.map((t: any) => t.name).sort();
    for (const want of [
      'kernel.list', 'kernel.describe',
      'intent.parse', 'intent.run',
      'session.create', 'session.say', 'session.state', 'session.verify', 'session.branch', 'session.replay', 'session.transcript',
      'eval.run',
    ]) {
      assert.ok(names.includes(want), `expected tool ${want} in list, got ${JSON.stringify(names)}`);
    }
  } finally {
    c.proc.kill();
  }
});

test('MCP: intent.parse + intent.run round-trip on real prose', async () => {
  const c = mcpClient();
  try {
    const parsed = await c.toolCall('intent.parse', { prose: 'generate an aeolian pattern in a seed 5' });
    assert.equal(parsed.ok, true);
    assert.equal(parsed.intent.operation, 'generate');
    assert.equal(parsed.intent.kernel, 'music');

    const run = await c.toolCall('intent.run', { prose: 'generate an aeolian pattern in a seed 5' });
    assert.equal(run.ok, true);
    assert.equal(Array.isArray(run.value.notes), true);
    assert.ok(run.value.notes.length > 0);
    assert.equal(typeof run.value.notes[0].pitch, 'number');
  } finally {
    c.proc.kill();
  }
});

test('MCP: intent.run refusal returns a named rule, not a throw', async () => {
  const c = mcpClient();
  try {
    const run = await c.toolCall('intent.run', { prose: 'florb the wibble' });
    assert.equal(run.ok, false);
    assert.equal(typeof run.refusal?.rule, 'string');
    assert.ok(run.refusal.rule.length > 0);
  } finally {
    c.proc.kill();
  }
});

test('MCP: kernel.list returns the music kernel + closed ops', async () => {
  const c = mcpClient();
  try {
    const parsed = await c.toolCall('kernel.list', {});
    const music = parsed.find((k: any) => k.name === 'music');
    assert.ok(music, 'music kernel registered');
    const opNames = music.operations.map((o: any) => o.name).sort();
    for (const op of ['generate', 'quantize', 'transpose', 'merge', 'scale_run', 'tempo_ramp', 'scale']) {
      assert.ok(opNames.includes(op), `music op ${op} present`);
    }
  } finally {
    c.proc.kill();
  }
});

test('MCP: session lifecycle — create, say x3, verify intact, branch, replay deterministic', async () => {
  const c = mcpClient();
  try {
    const created = await c.toolCall('session.create', {});
    const id = created.id;
    assert.ok(id.startsWith('s'));

    for (const prose of ['generate a dorian pattern in d seed 1', 'show me the lydian scale in f#', 'run a 2 octave Bb blues scale in sixteenths']) {
      const r = await c.toolCall('session.say', { id, prose });
      assert.equal(r.step.prose, prose);
      assert.equal(typeof r.step.hash, 'string');
      assert.equal(r.step.hash.length, 8);
    }

    const st = await c.toolCall('session.state', { id });
    assert.equal(st.state.stepCount, 3);
    assert.equal(st.state.okCount, 3);
    assert.equal(st.state.errorCount, 0);

    const ver = await c.toolCall('session.verify', { id });
    assert.equal(ver.intact, true);
    assert.equal(ver.brokenIndex, -1);

    const rep = await c.toolCall('session.replay', { id });
    assert.equal(rep.deterministic, true);

    const fork = await c.toolCall('session.branch', { id, index: 2 });
    assert.equal(fork.branchedFrom, id);
    assert.equal(fork.state.stepCount, 2);
    assert.notEqual(fork.id, id);

    const tr = await c.toolCall('session.transcript', { id });
    assert.equal(tr.transcript.length, 3);
    assert.equal(tr.transcript[0].seq, 0);
  } finally {
    c.proc.kill();
  }
});

test('MCP: session.say refusal is recorded but does not throw', async () => {
  const c = mcpClient();
  try {
    const { id } = await c.toolCall('session.create', {});
    const r = await c.toolCall('session.say', { id, prose: 'florb the wibble' });
    assert.equal(r.step.result.ok, false);
    assert.equal(typeof r.step.result.refusalRule, 'string');
    const st = await c.toolCall('session.state', { id });
    assert.equal(st.state.stepCount, 1);
    assert.equal(st.state.errorCount, 1);
  } finally {
    c.proc.kill();
  }
});

test('MCP: eval.run produces a report with all checks passing', async () => {
  const c = mcpClient();
  try {
    const res = await c.toolCall('eval.run', {});
    assert.equal(res.total, 12);
    assert.equal(res.failed, 0);
    assert.equal(res.allPassed, true);
    for (const cs of res.cases) {
      for (const chk of cs.checks) assert.equal(chk.ok, true);
    }
  } finally {
    c.proc.kill();
  }
});
