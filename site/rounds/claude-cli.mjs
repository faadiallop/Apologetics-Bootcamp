// How to start Claude Code with no shell in between, so that every argument arrives whole.
//
// On Linux and macOS `claude` is started directly. On Windows an npm install puts a claude.cmd
// shim on the path, which can be run only through cmd.exe, and cmd.exe splits a many-line
// argument (a trainee's instructions, a JSON schema) into words and drops the rest. So the
// program the shim points at is started directly instead: a .js file through Node, or an .exe.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { win32 } from "node:path";

const { dirname, join } = win32;

function findOnPath(name) {
  const out = spawnSync("where", [name], { encoding: "utf8" });
  return out.status === 0 ? out.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [];
}

export function shimTarget(text, dir) {
  const targets = [...text.matchAll(/"%dp0%\\([^"]+)"/gi)]
    .map((m) => m[1])
    .filter((p) => !/(^|\\)node(\.exe)?$/i.test(p));
  return targets.length ? join(dir, ...targets.at(-1).split("\\")) : null;
}

export function claudeCommand(platform = process.platform, where = findOnPath, read = (f) => readFileSync(f, "utf8"), app = process.env.CLAUDE_CODE_EXECPATH) {
  if (platform !== "win32") return { command: "claude", prefix: [] };
  if (app && /\.exe$/i.test(app)) return { command: app, prefix: [] };
  for (const found of where("claude")) {
    if (/\.exe$/i.test(found)) return { command: found, prefix: [] };
    if (!/\.cmd$/i.test(found)) continue;
    const target = shimTarget(read(found), dirname(found));
    if (target?.toLowerCase().endsWith(".js")) return { command: process.execPath, prefix: [target] };
    if (target) return { command: target, prefix: [] };
  }
  throw new Error("Claude Code was not found on the path as an .exe or an npm .cmd shim; install it, or run the round on Linux.");
}
