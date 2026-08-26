import { z } from "zod";

export interface ToolCtx {
  evalLua: (code: string, timeoutMs?: number) => Promise<unknown>;
}

export interface ToolDef {
  name: string;
  /** Written as musical intent — this is the NLP abstraction surface. */
  description: string;
  schema: z.ZodRawShape;
  run: (args: Record<string, unknown>, ctx: ToolCtx) => Promise<string>;
}

export interface ToolDef {
  name: string;
  /** Written as musical intent — this is the NLP abstraction surface. */
  description: string;
  schema: z.ZodRawShape;
  /** Returns plain-text output for the model. */
  run: (args: Record<string, unknown>, ctx: ToolCtx) => Promise<string>;
}

/** Run a Lua snippet and render its result (or a friendly failure) as tool output. */
export async function runLua(ctx: ToolCtx, code: string, timeoutMs?: number): Promise<string> {
  try {
    const res = await ctx.evalLua(code, timeoutMs);
    return res === undefined || res === null ? "ok" : JSON.stringify(res);
  } catch (e) {
    return `error: ${e instanceof Error ? e.message : String(e)}`;
  }
}

/* ------------------------------------------------------------- schemas -- */

export const trackSel = z.union([z.string(), z.number().int().min(0)])
  .describe("Track by exact name or 0-based index");
