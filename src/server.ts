import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { z } from "zod";
import { evalLua } from "./bridge.js";
import { coreTools } from "./tools/core.js";
import { midiTools } from "./tools/midi.js";
import { recipes } from "./tools/recipes.js";
import { sessionTools } from "./tools/session.js";
import { trackTools } from "./tools/tracks.js";
import type { ToolDef } from "./tools/util.js";

const tools: ToolDef[] = [...coreTools, ...trackTools, ...midiTools, ...sessionTools];
const ctx = { evalLua };

export function toolCount(): number {
  return tools.length;
}

/** Assemble the MCP server: registry-driven tools, session resource, producer recipes. */
export function buildServer(): McpServer {
  const server = new McpServer({ name: "reaper-mcp", version: "2.0.0" });

  for (const tool of tools) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.schema as z.ZodRawShape },
      async (args: Record<string, unknown>) => ({
        content: [{ type: "text", text: await tool.run(args ?? {}, ctx) }],
      }),
    );
  }

  server.registerResource(
    "session",
    "reaper://session/state",
    { description: "Live REAPER session snapshot: tempo, transport, tracks" },
    async () => ({
      contents: [{
        uri: "reaper://session/state",
        text: await tools.find(t => t.name === "session_state")!.run({}, ctx),
      }],
    }),
  );

  for (const recipe of recipes) {
    server.registerPrompt(
      recipe.name,
      { title: recipe.title, description: recipe.description },
      () => ({ messages: [{ role: "user" as const, content: { type: "text", text: recipe.body } }] }),
    );
  }

  return server;
}
