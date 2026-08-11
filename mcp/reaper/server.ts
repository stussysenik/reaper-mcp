//! Reaper MCP server: the deterministic music factory, muscle-memory engine, and
//! agentic loop exposed as MCP tools. This file is transport only — every tool's
//! mechanics live in ts/ and its gate. Pattern follows valoric-typescript's
//! thinking-decision server (tools map + stdio transport).
//!
//! Run with `node --experimental-strip-types mcp/reaper/server.ts`.

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { generate, makeSpec, type FactorySpec } from '../../ts/music/factory.ts';
import { quantize, merge } from '../../ts/music/transform.ts';
import { transposePattern, parsePattern } from '../../ts/music/note.ts';
import { parseScale, scalePitchClasses, mode, MODES, type ModeName } from '../../ts/music/scale.ts';
import { parseMidiNote, parsePitchClass, pitchClassName, type PitchClass, type MidiNote } from '../../ts/music/pitch.ts';
import { type Duration, QUARTER_TICKS, EIGHTH_TICKS, TICKS_PER_QUARTER } from '../../ts/music/duration.ts';
import { tempoRamp, scaleRun, compareTake, recallDrill } from '../../ts/memory/drill.ts';
import { runGoal, type Goal } from '../../ts/agent/agent.ts';

const server = new Server(
  { name: 'reaper', version: '0.1.0' },
  { capabilities: { tools: {} } },
);

function json(value: unknown): { content: { type: 'text'; text: string }[] } {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
}

function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' ? v : fallback;
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

interface ToolDef {
  readonly description: string;
  readonly inputSchema: object;
  readonly handler: (args: Record<string, unknown>) => unknown;
}

const tools = new Map<string, ToolDef>();

function tool(name: string, description: string, inputSchema: object, handler: (args: Record<string, unknown>) => unknown) {
  tools.set(name, { description, inputSchema, handler });
}

const scaleEnum = Object.keys(MODES) as ModeName[];

// ── Factory tools ──────────────────────────────────────────────────────────────

tool('factory.generate', 'Generate a deterministic pattern from a seed + scale spec. Same seed+spec always yields the same pattern.', {
  seed: { type: 'number' },
  root: { type: 'number', description: 'Pitch class 0–11' },
  mode: { type: 'string', enum: scaleEnum },
  bars: { type: 'number', description: 'Number of bars', default: 4 },
  beatsPerBar: { type: 'number', default: 4 },
  density: { type: 'string', enum: ['sparse', 'medium', 'dense'], default: 'medium' },
  rhythmUnit: { type: 'string', enum: ['quarter', 'eighth', 'sixteenth'], default: 'eighth' },
}, (a) => {
  const root = parsePitchClass(num(a.root));
  if (!root.ok) return { error: root.reason };
  const spec = makeSpec({ seed: num(a.seed), root: root.value!, mode: str(a.mode) as ModeName, bars: num(a.bars, 4), beatsPerBar: num(a.beatsPerBar, 4), density: a.density as any, rhythmUnit: a.rhythmUnit as any });
  if (!spec.ok) return { error: spec.reason };
  const p = generate(spec.value!);
  return { notes: p.notes.length, length: p.length, pattern: p.notes.map((n) => ({ pitch: n.pitch, pitchName: pitchClassName(parsePitchClass(n.pitch % 12).value!), onset: n.onset, duration: n.duration, velocity: n.velocity })) };
});

tool('factory.scale', 'List the pitch classes of a named scale from a root.', {
  root: { type: 'number', description: 'Pitch class 0–11' },
  mode: { type: 'string', enum: scaleEnum },
}, (a) => {
  const root = parsePitchClass(num(a.root));
  if (!root.ok) return { error: root.reason };
  const s = mode(root.value!, str(a.mode) as ModeName);
  if (!s.ok) return { error: s.reason };
  const pcs = scalePitchClasses(s.value!);
  return { root: root.value!, mode: a.mode, pitchClasses: pcs, names: pcs.map((pc) => pitchClassName(pc)) };
});

// ── Transform tools ────────────────────────────────────────────────────────────

tool('transform.quantize', 'Quantize a generated pattern to a grid. Preserves note count.', {
  seed: { type: 'number' },
  root: { type: 'number' },
  mode: { type: 'string', enum: scaleEnum },
  grid: { type: 'string', enum: ['quarter', 'eighth', 'sixteenth'], default: 'eighth' },
}, (a) => {
  const root = parsePitchClass(num(a.root));
  if (!root.ok) return { error: root.reason };
  const spec = makeSpec({ seed: num(a.seed), root: root.value!, mode: str(a.mode) as ModeName });
  if (!spec.ok) return { error: spec.reason };
  const p = generate(spec.value!);
  const gridMap = { quarter: QUARTER_TICKS, eighth: EIGHTH_TICKS, sixteenth: TICKS_PER_QUARTER / 4 } as const;
  const q = quantize(p, gridMap[str(a.grid, 'eighth') as keyof typeof gridMap] as Duration);
  if (!q.ok) return { error: q.reason };
  return { notes: q.value!.notes.length, pattern: q.value!.notes };
});

tool('transform.transpose', 'Transpose a generated pattern by semitones. Refuses if any note leaves 0–127.', {
  seed: { type: 'number' },
  root: { type: 'number' },
  mode: { type: 'string', enum: scaleEnum },
  semitones: { type: 'number' },
}, (a) => {
  const root = parsePitchClass(num(a.root));
  if (!root.ok) return { error: root.reason };
  const spec = makeSpec({ seed: num(a.seed), root: root.value!, mode: str(a.mode) as ModeName });
  if (!spec.ok) return { error: spec.reason };
  const t = transposePattern(generate(spec.value!), num(a.semitones));
  if (!t.ok) return { refusal: t.reason };
  return { notes: t.value!.notes.length, pattern: t.value!.notes };
});

tool('transform.merge', 'Merge two generated patterns into one.', {
  seedA: { type: 'number' },
  seedB: { type: 'number' },
  root: { type: 'number' },
  mode: { type: 'string', enum: scaleEnum },
}, (a) => {
  const root = parsePitchClass(num(a.root));
  if (!root.ok) return { error: root.reason };
  const specA = makeSpec({ seed: num(a.seedA), root: root.value!, mode: str(a.mode) as ModeName });
  const specB = makeSpec({ seed: num(a.seedB), root: root.value!, mode: str(a.mode) as ModeName });
  if (!specA.ok) return { error: specA.reason };
  if (!specB.ok) return { error: specB.reason };
  const m = merge(generate(specA.value!), generate(specB.value!));
  if (!m.ok) return { error: m.reason };
  return { notes: m.value!.notes.length, pattern: m.value!.notes };
});

// ── Muscle-memory tools ────────────────────────────────────────────────────────

tool('memory.tempo_ramp', 'Generate a tempo-ramp drill: same spec at increasing BPM. Builds speed muscle memory.', {
  seed: { type: 'number' },
  root: { type: 'number' },
  mode: { type: 'string', enum: scaleEnum },
  steps: { type: 'number', default: 5 },
  bpmStart: { type: 'number', default: 80 },
  bpmEnd: { type: 'number', default: 160 },
}, (a) => {
  const root = parsePitchClass(num(a.root));
  if (!root.ok) return { error: root.reason };
  const spec = makeSpec({ seed: num(a.seed), root: root.value!, mode: str(a.mode) as ModeName });
  if (!spec.ok) return { error: spec.reason };
  const ramp = tempoRamp(spec.value!, num(a.steps, 5), num(a.bpmStart, 80), num(a.bpmEnd, 160));
  return { ramp: ramp.map((r) => ({ tempoBpm: r.tempoBpm, notes: r.pattern.notes.length })) };
});

tool('memory.scale_run', 'Generate an ascending scale run across octaves. Pure technique drill.', {
  root: { type: 'number' },
  mode: { type: 'string', enum: scaleEnum },
  octaves: { type: 'number', default: 2 },
  rhythm: { type: 'string', enum: ['quarter', 'eighth', 'sixteenth'], default: 'eighth' },
}, (a) => {
  const root = parsePitchClass(num(a.root));
  if (!root.ok) return { error: root.reason };
  const s = mode(root.value!, str(a.mode) as ModeName);
  if (!s.ok) return { error: s.reason };
  const rhythmMap = { quarter: QUARTER_TICKS, eighth: EIGHTH_TICKS, sixteenth: TICKS_PER_QUARTER / 4 } as const;
  const c4 = parseMidiNote(60).value!;
  const run = scaleRun(s.value!, c4, num(a.octaves, 2), rhythmMap[str(a.rhythm, 'eighth') as keyof typeof rhythmMap] as Duration);
  return { notes: run.notes.length, pattern: run.notes.map((n) => ({ pitch: n.pitch, onset: n.onset })) };
});

tool('memory.compare_take', 'Compare a take against a target pattern. Returns pitch + onset accuracy.', {
  target: { type: 'array', items: { type: 'object' } },
  take: { type: 'array', items: { type: 'object' } },
  length: { type: 'number' },
}, (a) => {
  const target = parsePattern((Array.isArray(a.target) ? a.target : []) as any, { length: num(a.length, 768) as Duration });
  const take = parsePattern((Array.isArray(a.take) ? a.take : []) as any, { length: num(a.length, 768) as Duration });
  if (!target.ok) return { error: target.reason };
  if (!take.ok) return { error: take.reason };
  return compareTake(target.value!, take.value!);
});

// ── Agentic tools ──────────────────────────────────────────────────────────────

tool('agent.run', 'Run an outcome-driven goal determinously. Returns steps + result or a named refusal.', {
  goal: { type: 'object' },
}, (a) => {
  if (typeof a.goal !== 'object' || a.goal === null) return { error: 'goal must be an object' };
  const res = runGoal(a.goal as Goal);
  return res;
});

// ── Wire up ────────────────────────────────────────────────────────────────────

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [...tools.entries()].map(([name, t]) => ({ name, description: t.description, inputSchema: t.inputSchema })),
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const t = tools.get(req.params.name);
  if (t === undefined) throw new Error(`unknown tool: ${req.params.name}`);
  return json(t.handler((req.params.arguments ?? {}) as Record<string, unknown>));
});

const transport = new StdioServerTransport();
await server.connect(transport);
