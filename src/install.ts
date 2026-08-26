import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ACTION_DESC = "ReaperMCP: start bridge";
const CMD_ID = "RSb21e_7777";
const SCRIPT_NAME = "ReaperMCP_Bridge.lua";

function resourceDir(): string {
  const candidates = [
    path.join(os.homedir(), "Library", "Application Support", "REAPER"),
    path.join(os.homedir(), ".config", "REAPER"),
    path.join(process.env.APPDATA ?? "", "REAPER"),
  ].filter(p => p && fs.existsSync(p));
  if (!candidates.length) {
    throw new Error("REAPER resource folder not found. Install/open REAPER once, then retry.");
  }
  return candidates[0]!;
}

export function install(): void {
  const res = resourceDir();
  const scriptsDir = path.join(res, "Scripts");
  fs.mkdirSync(scriptsDir, { recursive: true });
  const src = new URL("../bridge/ReaperBridge.lua", import.meta.url);
  const dest = path.join(scriptsDir, SCRIPT_NAME);
  fs.copyFileSync(src, dest);

  const kbIni = path.join(res, "reaper-kb.ini");
  let kb = fs.existsSync(kbIni) ? fs.readFileSync(kbIni, "utf8") : "";
  if (!kb.includes(CMD_ID)) {
    const line = `SCR 4 0 ${CMD_ID} "${ACTION_DESC}" ${SCRIPT_NAME}\n`;
    kb = kb.endsWith("\n") || kb === "" ? kb + line : kb + "\n" + line;
    fs.writeFileSync(kbIni, kb);
  }

  console.log([
    `installed : ${dest}`,
    `action    : "${ACTION_DESC}" (${CMD_ID}) registered in reaper-kb.ini`,
    "",
    "next steps:",
    "  1. restart REAPER if it was open while installing (it rewrites reaper-kb.ini on exit)",
    "  2. Actions > Show action list > search \"ReaperMCP\" > run it once per session",
    "  3. verify with: reaper-mcp doctor",
  ].join("\n"));
}
