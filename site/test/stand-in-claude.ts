import { execFile } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";

// The command that asks the conversation tests, run whole with one stand-in for Claude Code: it is the coach under the
// bridge, the judge, and the plugin runner (blueprint #391, D8). Nothing it stands for is called.

/** What the stand-in coach does in every turn. wait: how long before Claude Code is ready. */
/** vote: what one of the judge's votes costs. */
export type Coach = { say?: string; tool?: { name: string; input: object }; wait?: number; vote?: number };
export type Call = { kind: "coach" | "judge" | "plugin"; args: string[]; stdin: string; keys: string[]; thinking: string | null };

const STAND_IN = `import { appendFileSync, readFileSync } from "node:fs";
const args = process.argv.slice(2);
const root = process.env.STAND_IN_ROOT;
const coach = JSON.parse(readFileSync(root + "/coach.json", "utf8"));
let stdin = "";
const kind = args[0] === "plugin" ? "plugin" : args.includes("--mcp-config") ? "coach" : "judge";
// The plugin runner is given no words, and its stdin is never closed.
if (kind !== "plugin") for await (const chunk of process.stdin) stdin += chunk;
const keys = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"].filter((k) => process.env[k]);
appendFileSync(root + "/calls.jsonl", JSON.stringify({ kind, args, stdin, keys, thinking: process.env.CLAUDE_CODE_EXTRA_BODY ?? null }) + "\\n");
const print = (line) => process.stdout.write(JSON.stringify(line) + "\\n");
if (kind === "judge") print({ result: "PASS", total_cost_usd: coach.vote ?? 0.02 });
if (kind === "coach") {
  await new Promise((r) => setTimeout(r, coach.wait ?? 0));
  const model = args[args.indexOf("--model") + 1];
  const event = (body) => print({ type: "stream_event", event: body });
  print({ type: "system", subtype: "init", session_id: "s" });
  event({ type: "message_start", message: { model, usage: { input_tokens: 1000, cache_read_input_tokens: 2000, output_tokens: 0 } } });
  if (coach.say) {
    event({ type: "content_block_delta", delta: { type: "text_delta", text: coach.say } });
    print({ type: "assistant", message: { model, content: [{ type: "text", text: coach.say }] } });
  }
  if (coach.tool) print({ type: "assistant", message: { model, content: [{ type: "tool_use", id: "t1", name: "mcp__coach__" + coach.tool.name, input: coach.tool.input }] } });
  event({ type: "message_delta", delta: { stop_reason: coach.tool ? "tool_use" : "end_turn" }, usage: { output_tokens: 50 } });
  event({ type: "message_stop" });
  print({ type: "result", session_id: "s" });
}
`;

export function useCommand() {
  const root = mkdtempSync(join(tmpdir(), "ask-tests-"));
  const claude = join(root, "claude");
  writeFileSync(claude, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(join(root, "claude.mjs"))} "$@"\n`);
  chmodSync(claude, 0o755);
  writeFileSync(join(root, "claude.mjs"), STAND_IN);
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  /** Runs a script of measure/ with the stand-in as the only Claude Code, and no sign-in. */
  function python(script: string, args: string[], env: Record<string, string> = {}) {
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC|CLAUDE)|^MEASURE_KEEP$/.test(k)));
    return new Promise<{ code: number; output: string }>((resolve) => {
      execFile("python3", [join("..", "measure", script), ...args],
        { env: { ...clean, PATH: root + ":" + process.env.PATH, CLAUDE_BIN: claude, CLAUDE_CONFIG_DIR: join(root, "config"), TMPDIR: root, STAND_IN_ROOT: root, ...env }, maxBuffer: 1 << 25 },
        (error, stdout, stderr) => resolve({ code: error ? Number(error.code ?? 1) : 0, output: stdout + stderr }));
    });
  }

  let runs = 0;
  return {
    root,
    python,
    async ask(tests: string, coaches: string, { coach = { say: "Go on." } as Coach, cap = "5", more = [] as string[], env = {} as Record<string, string> } = {}) {
      writeFileSync(join(root, "coach.json"), JSON.stringify(coach));
      rmSync(join(root, "calls.jsonl"), { force: true });
      const out = join(root, `out-${++runs}.json`);
      const done = await python("ask_tests.py", ["run", "--engine", "claude-code", "--rev", "HEAD", "--tests", tests, "--coaches", coaches, "--out", out, "--cap", cap, ...more], env);
      const calls = existsSync(join(root, "calls.jsonl")) ? readFileSync(join(root, "calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Call) : [];
      return { ...done, out, calls, data: existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null };
    },
  };
}
