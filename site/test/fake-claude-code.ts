import { bankClaims } from "../src/practice";
import { type ChildProcess, spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll } from "vitest";
import { makeBridgeModels } from "../src/anthropic";
import type { GroupId } from "../src/card";

// A stand-in for Claude Code under the real local bridge (local/coach-bridge.mjs), its real tool server
// (local/coach-tools.mjs) and the website's own code (makeBridgeModels), for tests that replay the coach's steps.
// Each run of the stand-in plays the next list of messages it is given: so a test can play what the coach did
// each time the site asked him, as the bridge's record of a round shows it (GET /trace, rounds/coach-steps.mjs).
// Taken from test/practice-ending-replay.test.ts, which keeps its own copy.

export type Block = { say: string } | { tool: string; input?: Record<string, unknown>; beside?: boolean };

export function useFakeCoach() {
  const root = mkdtempSync(join(tmpdir(), "practice-ending-"));
  const fake = join(root, "claude");
  const fakeScript = join(root, "fake-claude.mjs");
  const script = join(root, "script.json");
  const runs = join(root, "runs.jsonl");
  const counter = join(root, "counter.txt");
  const checkAnswer = join(root, "check.txt");
  const checksAsked = join(root, "checks-asked.txt");
  const strays = join(root, "strays.json");
  const fitsAsked = join(root, "fits-asked.txt");

  writeFileSync(
    fakeScript,
    `import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
  import { spawn } from "node:child_process";
  const args = process.argv.slice(2);
  let stdin = "";
  for await (const chunk of process.stdin) stdin += chunk;
  // The fit check and the answer check ask Claude Code with no tool server: answer them. An answer is one to his words
  // unless the test named it as another claim's.
  if (!args.includes("--mcp-config") && stdin.includes("The member's words: ")) { appendFileSync(${JSON.stringify(fitsAsked)}, stdin + "\\n\\f\\n"); let s = []; try { s = JSON.parse(readFileSync(${JSON.stringify(strays)}, "utf8")); } catch {} process.stdout.write("Replies: " + (s.some((a) => stdin.includes("The coach's answer: " + a)) ? "no" : "yes") + "\\n"); process.exit(0); }
  if (!args.includes("--mcp-config")) { appendFileSync(${JSON.stringify(checksAsked)}, stdin + "\\n\\f\\n"); let a = "none"; try { a = readFileSync(${JSON.stringify(checkAnswer)}, "utf8") || a; } catch {} process.stdout.write(a + "\\n"); process.exit(0); }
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
  const { his, coachs } = JSON.parse(readFileSync(${JSON.stringify(script)}, "utf8"));
  // The site gives the trainee's replies to the coach alone, so a run without them is the member's.
  const isCoach = readFileSync(args[args.indexOf("--system-prompt-file") + 1], "utf8").includes('<file name="sops/group-replies-for-the-coach.md">');
  const n = Number(readFileSync(${JSON.stringify(counter)}, "utf8") || "0");
  if (isCoach) writeFileSync(${JSON.stringify(counter)}, String(n + 1));
  for (const message of isCoach ? coachs[Math.min(n, coachs.length - 1)] ?? [] : his) {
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
    // Calls marked beside are all sent before any is answered, as Claude Code may do with one message's.
    const besides = calls.filter(([, b]) => b.beside).map(([id, b]) => [id, ask("tools/call", { name: b.tool, arguments: b.input ?? {} })]);
    for (const [id, b] of calls) {
      const r = await (besides.find(([x]) => x === id)?.[1] ?? ask("tools/call", { name: b.tool, arguments: b.input ?? {} }));
      appendFileSync(${JSON.stringify(runs)}, JSON.stringify([b.tool, r.result.content[0].text]) + "\\n");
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
    const state = { base: "" };

  beforeAll(async () => {
    const port = await new Promise<number>((resolve) => {
      const s = createServer();
      s.listen(0, "127.0.0.1", () => { const { port } = s.address() as { port: number }; s.close(() => resolve(port)); });
    });
    state.base = `http://127.0.0.1:${port}`;
    mkdirSync(join(root, "tmp"));
    bridge = spawn(process.execPath, [join(__dirname, "..", "local", "coach-bridge.mjs")], {
      env: { ...process.env, COACH_BRIDGE_PORT: String(port), CLAUDE_BIN: fake, TMPDIR: join(root, "tmp"), CLAUDE_CONFIG_DIR: join(root, "config"), POINT_CHECK_API_KEY: "" },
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


  // The stand-in copies, beside each row it names, what that row's member says, as the coach is asked to, unless the
  // play gives other words.
  const withRowWords = (plays: Block[][][], group: GroupId) => {
    const words = new Map(bankClaims(group));
    return plays.map((run) => run.map((message) => message.map((b) =>
      "tool" in b && b.tool === "check_point" && b.input && !("row_says" in b.input) && words.has(b.input.row as number)
        ? { ...b, input: { ...b.input, row_says: words.get(b.input.row as number) } } : b)));
  };

  // The member's answer to the trainee's last words comes first (blueprint #511, C12), in a run of his own, and the coach's
  // parts in the runs after it. Where a play gives no answer, he hands over an empty one, which the website sends back
  // once, so that the ending is said with his goodbye alone; its replies are left out of the replies given back, which
  // are the other parts'. What is said in the message that begins a play is said by him.
  const isAnswer = (b: Block) => "tool" in b && b.tool === "answer_last_words";
  const byPart = ([first = [], ...later]: Block[][][]): { his: Block[][]; coachs: Block[][][] } => {
    const last = first.map((message) => message.some(isAnswer)).lastIndexOf(true);
    const his = last < 0
      ? [[...(first[0] ?? []).filter((b) => "say" in b), { tool: "answer_last_words", input: { reply: "" } }]]
      : [...first.slice(0, last), first[last].filter((b) => "say" in b || isAnswer(b))];
    const rest = first.slice(Math.max(last, 0)).map((message, i) => (i ? message : message.filter((b) => !("say" in b) && !isAnswer(b)))).filter((message) => message.length);
    return { his, coachs: [rest, ...later].filter((run) => run.length) };
  };

  // Each item of plays is what the stand-in does on one run: its messages, each a list of words and tool calls.
  // check: what the answer check answers; stray: the answers the fit check says are to another claim. Gives back what the site said, how often it asked the bridge, what each tool
  // answered, the bridge's record, and each answer check's and fit check's question.
  async function ending(plays: Block[][][], history: { role: "user" | "assistant"; content: string }[], check = "none", group: GroupId = "islam", stray: string[] = []) {
    writeFileSync(strays, JSON.stringify(stray));
    writeFileSync(fitsAsked, "");
    writeFileSync(checkAnswer, check);
    writeFileSync(checksAsked, "");
    writeFileSync(script, JSON.stringify(byPart(withRowWords(plays, group))));
    const answeredFor = plays.some((run) => run.some((message) => message.some((b) => "tool" in b && b.tool === "answer_last_words")));
    writeFileSync(runs, "");
    writeFileSync(counter, "0");
    const asked: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/coach")) asked.push(String(init?.body ?? ""));
      return realFetch(url, init);
    }) as typeof fetch;
    try {
      const said: string[] = [];
      const reply = await makeBridgeModels(state.base, "site-" + Math.random(), group, () => {}, "practice").coach(history, (t) => said.push(t));
      // The website goes on once the bridge has the end; the stand-in's last tool reply comes just after.
      await new Promise((r) => setTimeout(r, 700));
      const all = replies();
      const given = answeredFor ? all : all.filter(([name]) => name !== "answer_last_words");
      const trace = await (await realFetch(state.base + "/trace")).json();
      const questions = (file: string) => readFileSync(file, "utf8").split("\n\f\n").filter(Boolean);
      const checks = questions(checksAsked), fits = questions(fitsAsked);
      return { reply, said: said.join(""), requests: asked.length, replies: given, trace, checks, fits };
    } finally {
      globalThis.fetch = realFetch;
    }
  }

  /** What the answer check says from now on, for a question asked of the bridge with no ending about it. */
  const checkSays = (words: string) => writeFileSync(checkAnswer, words);

  /** Sets what the stand-in does on its next runs, for a test that asks the bridge itself; replies: what its tools answered. */
  const play = (plays: Block[][][]) => {
    writeFileSync(strays, "[]");
    writeFileSync(script, JSON.stringify(byPart(plays)));
    writeFileSync(runs, "");
    writeFileSync(counter, "0");
  };
  const replies = () => readFileSync(runs, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as [string, string]);

  return { ending, checkSays, play, replies, base: () => state.base };
}
