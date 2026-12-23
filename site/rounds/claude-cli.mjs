// How to start Claude Code with no shell in between, so that every argument arrives whole.
//
// On Linux and macOS `claude` is started directly. On Windows an npm install puts a claude.cmd
// shim on the path, which can be run only through cmd.exe, and cmd.exe splits a many-line
// argument (a trainee's instructions, a JSON schema) into words and drops the rest. So the
// program the shim points at is started directly instead: a .js file through Node, or an .exe.

import { spawn, spawnSync } from "node:child_process";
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

// One question to Claude Code with no tools, on the owner's own sign-in (the owner, Dec 21, 2026: "all testing
// should run on my personal usage"), as the rounds ask their trainee and their grader. cli: claudeCommand()'s answer.
export function askClaude(cli, prompt, { model, system, schema }) {
  const a = [...cli.prefix, "-p", "--model", model, "--tools", "", "--no-session-persistence", "--strict-mcp-config"];
  if (system) a.push("--system-prompt", system);
  if (schema) a.push("--output-format", "json", "--json-schema", JSON.stringify(schema));
  return new Promise((ok, no) => {
    const p = spawn(cli.command, a, { timeout: 5 * 60_000, env: { ...process.env, SITE_TEST_ANTHROPIC_API_KEY: "" } });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", no);
    p.on("close", (c) => (c === 0 ? ok(out) : no(new Error(`claude exited ${c}: ${err.slice(0, 400)}`))));
    p.stdin.end(prompt);
  });
}
