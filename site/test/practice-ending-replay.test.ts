import { type ChildProcess, spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeBridgeModels } from "../src/anthropic";

// The end of a practice conversation replayed through the real local bridge (local/coach-bridge.mjs), its real tool
// server (local/coach-tools.mjs) and the website's own code (makeBridgeModels), with only Claude Code stood in for.
// The stand-in speaks and calls tools in the orders the coach used in today's practice rounds, and calls the tools
// through the real tool server as Claude Code does: a message's words and tool calls first, then each tool in turn.
//
// - The order of the rounds that passed (run 50901233975): the check alone, then the parting and coaching, then the end.
// - The order of the rounds that failed there: the parting, then the check and the end together.
// - The same, with the check called again beside the second end (runs 50907920026 and 50917307188, where every end
//   was refused and the coach gave the coaching three or four times).
// - The goodbye and the end with no check at all (run 50922215963, Islam and icon veneration).
// - The coaching before the check, then the check and the end together.

const root = mkdtempSync(join(tmpdir(), "practice-ending-"));
const fake = join(root, "claude");
const fakeScript = join(root, "fake-claude.mjs");
const script = join(root, "script.json");
const runs = join(root, "runs.jsonl");

type Block = { say: string } | { tool: string; input?: Record<string, unknown> };

writeFileSync(
  fakeScript,
  `import { appendFileSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
const args = process.argv.slice(2);
let stdin = "";
for await (const chunk of process.stdin) stdin += chunk;
// The point check asks Claude Code with no tool server: answer it.
if (!args.includes("--mcp-config")) { process.stdout.write("Yes\\n"); process.exit(0); }
const server = JSON.parse(readFileSync(args[args.indexOf("--mcp-config") + 1], "utf8")).mcpServers.coach;
const tools = spawn(server.command, server.args, { env: { ...process.env, ...server.env }, stdio: ["pipe", "pipe", "inherit"] });
let held = "", waiting = new Map(), next = 1;
tools.stdout.on("data", (d) => {
  held += d;
  let at;
  while ((at = held.indexOf("\\n")) >= 0) {
    const m = JSON.parse(held.slice(0, at)); held = held.slice(at + 1);
    waiting.get(m.id)?.(m); waiting.delete(m.id);
  }
});
const ask = (method, params) => new Promise((r) => { const id = next++; waiting.set(id, r); tools.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\\n"); });
const out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
await ask("initialize", {});
out({ type: "system", subtype: "init", session_id: "fake-session" });
const replies = [];
for (const message of JSON.parse(readFileSync(${JSON.stringify(script)}, "utf8"))) {
  out({ type: "stream_event", event: { type: "message_start", message: { usage: {} } } });
  const calls = [];
  for (const b of message) {
    if (b.say) {
      out({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: b.say } } });
      out({ type: "assistant", message: { content: [{ type: "text", text: b.say }] } });
    } else {
      const id = "t" + Math.random().toString(36).slice(2);
      out({ type: "assistant", message: { content: [{ type: "tool_use", id, name: "mcp__coach__" + b.tool, input: b.input ?? {} }] } });
      calls.push([id, b]);
    }
  }
  out({ type: "stream_event", event: { type: "message_delta", usage: { input_tokens: 1, output_tokens: 1 } } });
  out({ type: "stream_event", event: { type: "message_stop" } });
  for (const [id, b] of calls) {
    const r = await ask("tools/call", { name: b.tool, arguments: b.input ?? {} });
    replies.push([b.tool, r.result.content[0].text]);
    appendFileSync(${JSON.stringify(runs)}, JSON.stringify({ replies }) + "\\n");
    out({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id }] } });
  }
}
out({ type: "result", session_id: "fake-session", usage: { input_tokens: 1, output_tokens: 1 } });
tools.kill();
`,
);
writeFileSync(fake, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(fakeScript)} "$@"\n`);
chmodSync(fake, 0o755);

let bridge: ChildProcess;
let base = "";

beforeAll(async () => {
  const port = await new Promise<number>((resolve) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => { const { port } = s.address() as { port: number }; s.close(() => resolve(port)); });
  });
  base = `http://127.0.0.1:${port}`;
  mkdirSync(join(root, "tmp"));
  bridge = spawn(process.execPath, [join(__dirname, "..", "local", "coach-bridge.mjs")], {
    env: { ...process.env, COACH_BRIDGE_PORT: String(port), CLAUDE_BIN: fake, TMPDIR: join(root, "tmp"), POINT_CHECK_API_KEY: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((resolve, reject) => {
    bridge.stdout!.on("data", (d) => { if (String(d).includes("listening")) resolve(); });
    bridge.on("exit", (code) => reject(new Error(`the bridge exited (${code})`)));
  });
}, 20000);

afterAll(() => {
  bridge?.kill();
  rmSync(root, { recursive: true, force: true });
});

const history = [
  { role: "user" as const, content: "Hi, I'm Grace." },
  { role: "assistant" as const, content: "You meet at a cafe. Here's Omar. <member>Paul changed the message.</member>" },
  { role: "user" as const, content: "Which message do you mean? Thanks for talking, goodbye." },
];

async function ending(messages: Block[][]) {
  writeFileSync(script, JSON.stringify(messages));
  writeFileSync(runs, "");
  const asked: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith("/coach")) asked.push(String(init?.body ?? ""));
    return realFetch(url, init);
  }) as typeof fetch;
  try {
    const reply = await makeBridgeModels(base, "site-" + Math.random(), "islam", () => {}, "practice").coach(history);
    // The website goes on once the bridge has the end; the stand-in's last tool reply comes just after.
    await new Promise((r) => setTimeout(r, 700));
    const replies = readFileSync(runs, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l).replies as [string, string][]).at(-1) ?? [];
    return { reply, requests: asked.length, replies };
  } finally {
    globalThis.fetch = realFetch;
  }
}

const parting = { say: "<member>I must go, my friend.</member>" };
const coaching = { say: " Coach here. You asked which message he meant; that was good." };
const check = { tool: "check_point", input: { point: "Paul changed the message." } };
const end = { tool: "end_practice", input: { worked: "Which message do you mean?", try_saying: "x", next_topic: "paul", next_member: "Academic" } };

describe("the end of a practice conversation, through the real bridge, tool server and website code", () => {
  it("the order of the rounds that passed: the check alone, then the parting and coaching, then the end", async () => {
    const { reply, requests, replies } = await ending([[check], [parting, coaching, end]]);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).toContain("Coach here.");
    expect(requests).toBe(1);
    expect(replies.map(([t]) => t)).toEqual(["check_point", "end_practice"]);
  }, 20000);

  // The orders below ended with no coaching before #390. From #390 to #404 the end in each was refused once and the
  // coaching came after; the refusal was taken out (the owner, Dec 22, 2026), since the end came to carry the coaching
  // (#406) and the refusal fired in none of the endings after that. Each end here carries no coaching, as before #406,
  // so each now shows what the refusal had guarded: the practice closes on the first end, with no coaching said.
  it("the order that failed first: the check and the end together after the parting close it with no coaching", async () => {
    const { reply, requests, replies } = await ending([[parting, check, end], [coaching, end]]);
    expect(replies.map(([tool]) => tool)).toEqual(["check_point", "end_practice"]);
    expect(replies.some(([, text]) => text.includes("Not yet"))).toBe(false);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).not.toContain("Coach here.");
    expect(requests).toBe(1);
  }, 20000);

  it("the order of the later failures: the same, with the check called again beside the second end", async () => {
    const { reply, replies } = await ending([[parting, check, end], [coaching, check, end]]);
    expect(replies.filter(([tool]) => tool === "end_practice")).toHaveLength(1);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).not.toContain("Coach here.");
  }, 20000);

  it("the order of the latest failures: the goodbye and the end with no check close it with no coaching", async () => {
    const { reply, replies } = await ending([[parting, end], [check], [coaching, end]]);
    expect(replies).toEqual([["end_practice", expect.not.stringContaining("Not yet")]]);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).not.toContain("Coach here.");
  }, 20000);

  it("the coaching before the check: taken at the end beside the check, the coaching said once", async () => {
    const { reply, requests, replies } = await ending([[parting, coaching, check, end], [coaching, end]]);
    expect(replies.some(([, text]) => text.includes("Not yet"))).toBe(false);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text.match(/Coach here\./g)).toHaveLength(1);
    expect(requests).toBe(1);
  }, 20000);

  it("a goodbye after the check, then the end: closes it with no coaching", async () => {
    const { reply, replies } = await ending([[check], [parting, end], [coaching, end]]);
    expect(replies.map(([tool]) => tool)).toEqual(["check_point", "end_practice"]);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).not.toContain("Coach here.");
  }, 20000);
});
