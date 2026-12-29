import { type ChildProcess, spawn } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";

// The site's turn endpoint with a stand-in for Anthropic's API on the live site, and for Claude Code under the real
// local bridge on the local copy (blueprint #391, T2). Each request to the coach takes the next answer given.

const OWNER = "o".repeat(40);
export const MODEL = "claude-haiku-5-5";

export type Usage = { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number };
const NOTHING: Usage = { input_tokens: 0, output_tokens: 0 };

/** One request's answer: words, or a tool called before any word. */
export type Reply = { say?: string; tool?: { name: string; input: object }; stop?: string; usage?: Usage };

function live({ say, tool, stop = tool ? "tool_use" : "end_turn", usage = NOTHING }: Reply): Response {
  const block = tool
    ? [{ type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "t1", name: tool.name, input: {} } },
      { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify(tool.input) } }]
    : [{ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: say ?? "" } }];
  const events = [
    { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: MODEL, content: [], stop_reason: null, stop_sequence: null, usage: { ...usage, output_tokens: 0 } } },
    ...(say || tool ? [...block, { type: "content_block_stop", index: 0 }] : []),
    { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: usage.output_tokens } },
    { type: "message_stop" },
  ];
  return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
}

/** What the coach was sent: the body of a request to the API, or to the bridge. */
export type Sent = { messages: { role: string; content: unknown }[]; system: unknown; session?: string };

/** A turn of the owner's at the address given. replies: what the stand-in API answers, on the live site. */
export async function post(env: Env, origin: string, body: object, replies: Reply[] = [{ say: "Go on." }]) {
  const sent: Sent[] = [];
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: unknown, init: RequestInit) => {
    const bridged = String(url).endsWith("/coach");
    if (bridged || String(url).includes("/v1/messages")) sent.push(JSON.parse(String(init.body)) as Sent);
    if (bridged) return real(String(url), init);
    return live(replies.shift() ?? { say: "Go on." });
  });
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const under: Promise<unknown>[] = [];
  try {
    const res = await worker.fetch(
      new Request(origin + "/api/turn", { method: "POST", headers: { authorization: "Bearer " + OWNER, "content-type": "application/json" }, body: JSON.stringify(body) }),
      env, { waitUntil: (p: Promise<unknown>) => under.push(p), passThroughOnException() {} } as unknown as ExecutionContext);
    const text = await res.text();
    await Promise.all(under);
    const end = text.startsWith("data: ") ? JSON.parse(text.trim().split("\n\n").at(-1)!.slice(6)).end : JSON.parse(text);
    const said = text.split("\n\n").filter((e) => e.startsWith("data: ")).map((e) => (JSON.parse(e.slice(6)) as { say?: string }).say ?? "").join("");
    return { end, said, sent };
  } finally {
    log.mockRestore();
    warn.mockRestore();
    vi.unstubAllGlobals();
  }
}

/** What Claude Code prints in one run, and how it exits. */
export type Run = { lines: object[]; exit?: number };

const event = (body: object) => ({ type: "stream_event", event: body });
export const init = (session: string) => ({ type: "system", subtype: "init", session_id: session });
/** One request's messages, as Claude Code passes them on. */
export function request({ say, tool, stop = tool ? "tool_use" : "end_turn", usage = NOTHING }: Reply): object[] {
  return [
    event({ type: "message_start", message: { model: MODEL, usage: { ...usage, output_tokens: 0 } } }),
    ...(say ? [event({ type: "content_block_delta", delta: { type: "text_delta", text: say } }),
      { type: "assistant", message: { model: MODEL, content: [{ type: "text", text: say }] } }] : []),
    ...(tool ? [{ type: "assistant", message: { model: MODEL, content: [{ type: "tool_use", id: "t1", name: "mcp__coach__" + tool.name, input: tool.input }] } }] : []),
    event({ type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: usage.output_tokens } }),
    event({ type: "message_stop" }),
  ];
}
export const result = (session: string, more: object = {}) => ({ type: "result", session_id: session, ...more });
export const says = (session: string, say: string): Run => ({ lines: [init(session), ...request({ say }), result(session)] });

/** The real bridge over a stand-in for Claude Code. play: what its next runs print; calls: what each was started with. */
export function useBridge() {
  const root = mkdtempSync(join(tmpdir(), "stand-in-"));
  const fake = join(root, "claude"), script = join(root, "script.json"), calls = join(root, "calls.jsonl");
  writeFileSync(fake, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(join(root, "claude.mjs"))} "$@"\n`);
  chmodSync(fake, 0o755);
  writeFileSync(join(root, "claude.mjs"), `import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
let stdin = "";
for await (const chunk of process.stdin) stdin += chunk;
if (!args.includes("--mcp-config")) process.exit(1);
const [run = { lines: [] }, ...later] = JSON.parse(readFileSync(${JSON.stringify(script)}, "utf8"));
writeFileSync(${JSON.stringify(script)}, JSON.stringify(later));
appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ args, stdin }) + "\\n");
for (const line of run.lines) process.stdout.write(JSON.stringify(line) + "\\n");
process.exitCode = run.exit ?? 0;
`);
  const state = { url: "" };
  let bridge: ChildProcess;
  beforeAll(async () => {
    const port = await new Promise<number>((resolve) => {
      const s = createServer();
      s.listen(0, "127.0.0.1", () => { const { port } = s.address() as { port: number }; s.close(() => resolve(port)); });
    });
    state.url = `http://127.0.0.1:${port}`;
    bridge = spawn(process.execPath, [join(__dirname, "..", "local", "coach-bridge.mjs")], {
      env: { ...process.env, COACH_BRIDGE_PORT: String(port), CLAUDE_BIN: fake, TMPDIR: root, CLAUDE_CONFIG_DIR: join(root, "config") },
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
  return {
    env: () => ({ COACH_ENGINE: "claude-code", COACH_BRIDGE_URL: state.url }),
    play: (...runs: Run[]) => { writeFileSync(script, JSON.stringify(runs)); writeFileSync(calls, ""); },
    calls: () => readFileSync(calls, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { args: string[]; stdin: string }),
  };
}
