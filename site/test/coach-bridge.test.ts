import { spawn, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const root = mkdtempSync(join(tmpdir(), "coach-bridge-"));
const fakeClaude = join(root, "claude");
const fakeScript = join(root, "fake-claude.mjs");
const scriptedOutput = join(root, "scripted-output.json");
const calls = join(root, "calls.jsonl");
const starts = join(root, "starts.jsonl");
// What the point check answers, when it is asked of this fake Claude Code (no MCP config): with no file, it fails.
const checkAnswer = join(root, "check-answer.txt");

type Line = Record<string, unknown> | { checkSpoken: true } | { waitMs: number } | { checkPoint: Record<string, unknown> } | { endPractice: Record<string, unknown> } | { die: string };
type Call = { args: string[]; stdin: string; spoken: boolean | null; answered: string[]; extraBody: string | null; env: { [name: string]: string }; earlier: [string, string][] | null; transcript: string | null };

writeFileSync(
  fakeScript,
  `import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
let stdin = "";
for await (const chunk of process.stdin) stdin += chunk;
if (!args.includes("--mcp-config")) {
  if (!existsSync(${JSON.stringify(checkAnswer)})) process.exit(1);
  process.stdout.write(readFileSync(${JSON.stringify(checkAnswer)}, "utf8"));
  process.exit(0);
}
// The transcript it is told to resume, where Claude Code would look for it: the config folder, under the folder it runs in.
let transcript = null, earlier = null;
if (args.includes("--resume")) {
  const file = join(process.env.CLAUDE_CONFIG_DIR, "projects", process.cwd().replace(/[^a-zA-Z0-9]/g, "-"), args[args.indexOf("--resume") + 1] + ".jsonl");
  if (existsSync(file)) {
    transcript = file;
    earlier = readFileSync(file, "utf8").trim().split("\\n").map((l) => JSON.parse(l).message)
      .map((m) => [m.role, typeof m.content === "string" ? m.content : m.content.map((b) => b.text).join("")]);
  }
}
const mcp = JSON.parse(readFileSync(args[args.indexOf("--mcp-config") + 1], "utf8")).mcpServers.coach.env;
let spoken = null;
const answered = [];
// Each time it is started is counted, however the run ends.
appendFileSync(${JSON.stringify(starts)}, JSON.stringify(stdin) + "\\n");
for (const line of JSON.parse(readFileSync(${JSON.stringify(scriptedOutput)}, "utf8"))) {
  if (line.die) { process.stderr.write(line.die); process.exit(1); }
  if (line.checkSpoken) {
    for (let i = 0; i < 40 && spoken !== true; i++) {
      await new Promise((r) => setTimeout(r, 50));
      const res = await fetch(mcp.COACH_BRIDGE + "/spoken?run=" + encodeURIComponent(mcp.COACH_RUN));
      spoken = (await res.json()).spoken;
    }
  } else if (line.checkPoint || line.endPractice) {
    const [path, body] = line.checkPoint ? ["/check", line.checkPoint] : ["/end", line.endPractice];
    const res = await fetch(mcp.COACH_BRIDGE + path + "?run=" + encodeURIComponent(mcp.COACH_RUN), { method: "POST", body: JSON.stringify(body) });
    answered.push((await res.json()).text);
  } else if (line.waitMs) await new Promise((r) => setTimeout(r, line.waitMs));
  else process.stdout.write(JSON.stringify(line) + "\\n");
}
appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ args, stdin, transcript, earlier, spoken, answered, extraBody: process.env.CLAUDE_CODE_EXTRA_BODY ?? null, env: Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(ANTHROPIC|CLAUDE)_/.test(name))) }) + "\\n");
`,
);
writeFileSync(fakeClaude, `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(fakeScript)} "$@"\n`);
chmodSync(fakeClaude, 0o755);

let bridge: ChildProcess;
let base = "";

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

/** A bridge over the stand-in, with an empty Claude config folder, and whatever else its environment is to hold. */
async function startBridge(more: Record<string, string> = {}) {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const bridgeTmp = mkdtempSync(join(root, "tmp-"));
  const config = mkdtempSync(join(root, "config-"));
  const process_ = spawn(process.execPath, [join(__dirname, "..", "local", "coach-bridge.mjs")], {
    env: { ...process.env, COACH_BRIDGE_PORT: String(port), CLAUDE_BIN: fakeClaude, TMPDIR: bridgeTmp, CLAUDE_CONFIG_DIR: config, POINT_CHECK_API_KEY: "", SITE_TEST_ANTHROPIC_API_KEY: "", ...more },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((resolve, reject) => {
    process_.stdout!.on("data", (d) => { if (String(d).includes("listening")) resolve(); });
    process_.on("exit", (code) => reject(new Error(`the bridge exited (${code})`)));
  });
  return { process: process_, url, config };
}

beforeAll(async () => {
  const started = await startBridge({ CLAUDE_CODE_EXTRA_BODY: '{"thinking":{"type":"disabled"},"from":"the machine"}' });
  bridge = started.process;
  base = started.url;
}, 20000);

afterAll(() => {
  bridge?.kill();
  rmSync(root, { recursive: true, force: true });
});

const init = (sessionId: string) => ({ type: "system", subtype: "init", session_id: sessionId });
const delta = (text: string) => ({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text } } });
const assistant = (...content: unknown[]) => ({ type: "assistant", message: { content } });
const event = (type: string, more: Record<string, unknown> = {}) => ({ type: "stream_event", event: { type, ...more } });
const result = (sessionId: string) => ({ type: "result", session_id: sessionId, usage: { input_tokens: 1, output_tokens: 1 } });

function sayOnly(sessionId: string, text: string): Line[] {
  return [init(sessionId), delta(text), assistant({ type: "text", text }), result(sessionId)];
}

type Message = { role: "user" | "assistant"; content: string };

const ask = (session: string, messages: Message[], more: Record<string, unknown> = {}) =>
  fetch(base + "/coach", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      session,
      messages,
      system: ["You are the coach."],
      tools: [{ name: "save_card", description: "Save a card.", input_schema: { type: "object", properties: {} } }],
      replies: { save_card: "Saved." },
      model: "claude-sonnet-5-5",
      ...more,
    }),
  });

async function turn(session: string, messages: Message[], output: Line[], more: Record<string, unknown> = {}) {
  writeFileSync(scriptedOutput, JSON.stringify(output));
  writeFileSync(calls, "");
  const res = await ask(session, messages, more);
  const lines = (await res.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, any>);
  const ran = readFileSync(calls, "utf8").trim();
  return { lines, call: (ran ? JSON.parse(ran) : null) as Call };
}

describe("the local coach bridge (local/coach-bridge.mjs)", () => {
  it("C1: resumes and forks the Claude Code session it already holds for a site session", async () => {
    const first = await turn("site-session-c1", [{ role: "user", content: "Hello, coach." }], sayOnly("claude-session-c1", "Welcome."));
    expect(first.call.args).not.toContain("--resume");

    const second = await turn(
      "site-session-c1",
      [
        { role: "user", content: "Hello, coach." },
        { role: "assistant", content: "Welcome." },
        { role: "user", content: "Shall we begin?" },
      ],
      sayOnly("claude-session-c1-fork", "Yes."),
    );
    const args = second.call.args;
    expect(args[args.indexOf("--resume") + 1]).toBe("claude-session-c1");
    expect(args).toContain("--fork-session");
  }, 20000);

  it("goes on from the talk itself after he is asked something aside from it, and a turn does not wait on that", async () => {
    const said: Message[] = [{ role: "user", content: "Hello, coach." }, { role: "assistant", content: "Welcome." }];
    await turn("site-session-aside", said.slice(0, 1), sayOnly("claude-session-talk", "Welcome."));
    writeFileSync(scriptedOutput, JSON.stringify([{ waitMs: 1500 }, ...sayOnly("claude-session-aside", "Made.")]));
    let over = false;
    const aside = ask("site-session-aside", [...said, { role: "user", content: "[Site note: make the coaching.]" }], { aside: true, part: "coach" }).then((r) => r.text()).then((made) => { over = true; return made; });
    await new Promise((r) => setTimeout(r, 500));
    const next = await turn("site-session-aside", [...said, { role: "user", content: "Shall we begin?" }], sayOnly("claude-session-next", "Yes."));
    expect(over).toBe(false);
    expect(next.call.args[next.call.args.indexOf("--resume") + 1]).toBe("claude-session-talk");
    expect(await aside).toContain("Made.");
  }, 20000);

  // The coach of a practice is given the trainee's replies (src/materials.ts, Part). A session of his that the member went on
  // in would leave them in the member's sight.
  it("begins a session of his own for the coach of a practice, and goes on in the member's as if he had not been asked", async () => {
    const said: Message[] = [{ role: "user", content: "Why do you say so?" }];
    await turn("site-session-part", said, sayOnly("claude-session-member", "Because it is."), { part: "member" });
    const later: Message[] = [...said, { role: "assistant", content: "Because it is." }];
    const coach = await turn("site-session-part", [...later, { role: "user", content: "Time out." }], sayOnly("claude-session-coach", "Ask him who said it."), { part: "coach", system: ["You are the coach.", "THE REPLIES"] });
    expect(coach.call.args[coach.call.args.indexOf("--resume") + 1]).not.toBe("claude-session-member");
    expect(coach.call.earlier).toEqual([["user", "Why do you say so?"], ["assistant", "Because it is."]]);
    expect(coach.call.stdin).toBe("Time out.");
    const next = await turn("site-session-part", [...later, { role: "user", content: "Who said it?" }], sayOnly("claude-session-member-2", "My father."), { part: "member" });
    expect(next.call.args[next.call.args.indexOf("--resume") + 1]).toBe("claude-session-member");
    expect(next.call.stdin).not.toMatch(/THE REPLIES|Ask him who said it|Time out/);
  }, 20000);

  // Blueprint #391, C10: each earlier turn is a turn of its own. It once came as one note in the newest message.
  it("C2: gives the coach the conversation so far for a site session it does not know, turn by turn (C10), in a transcript it then removes", async () => {
    const { call } = await turn(
      "site-session-c2",
      [
        { role: "user", content: "Who wrote the fourth gospel?" },
        { role: "assistant", content: "Ask him what John 21:24 says." },
        { role: "user", content: "It says the disciple wrote these things." },
      ],
      sayOnly("claude-session-c2", "Good."),
    );
    expect(call.args).toContain("--fork-session");
    expect(call.earlier).toEqual([["user", "Who wrote the fourth gospel?"], ["assistant", "Ask him what John 21:24 says."]]);
    expect(call.stdin).toBe("It says the disciple wrote these things.");
    expect(existsSync(call.transcript!)).toBe(false);
  }, 20000);

  // Claude Code gives a message as it comes: his words, then one "assistant" line for each block,
  // then what the message used, then its end. The tools' results and his next message follow.
  const wordsThenTwoTools = (sessionId: string, after: Line[]): Line[] => [
    init(sessionId),
    event("message_start", { message: { usage: { input_tokens: 2, cache_creation: { ephemeral_1h_input_tokens: 7 } } } }),
    delta("Here is your card."),
    { checkSpoken: true },
    assistant({ type: "text", text: "Here is your card." }),
    assistant({ type: "tool_use", id: "tool-1", name: "mcp__coach__end_round", input: { how: "goal met" } }),
    assistant({ type: "tool_use", id: "tool-2", name: "mcp__coach__save_card", input: { card: "A card." } }),
    event("message_delta", { usage: { input_tokens: 2, output_tokens: 30, cache_read_input_tokens: 100, cache_creation_input_tokens: 7 } }),
    event("message_stop"),
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "tool-1" }, { type: "tool_result", tool_use_id: "tool-2" }] } },
    ...after,
  ];

  it("C3: passes on every tool call of the message in which the coach calls a tool after speaking, and reports that he has spoken", async () => {
    const { lines, call } = await turn("site-session-c3", [{ role: "user", content: "Save a card for me." }], wordsThenTwoTools("claude-session-c3", []));

    expect(call.spoken).toBe(true);
    expect(lines.map((l) => l.text).filter(Boolean).join("")).toBe("Here is your card.");
    const done = lines.find((l) => l.done)!.done;
    expect(done.stop_reason).toBe("tool_use");
    expect(done.content).toEqual([
      { type: "text", text: "Here is your card.", citations: null },
      { type: "tool_use", id: "tool-1", name: "end_round", input: { how: "goal met" } },
      { type: "tool_use", id: "tool-2", name: "save_card", input: { card: "A card." } },
    ]);
  }, 20000);

  it("C3: gives what that message used, though the run never reaches its total", async () => {
    const { lines } = await turn("site-session-c3-usage", [{ role: "user", content: "Save a card for me." }], wordsThenTwoTools("claude-session-c3-usage", []));

    expect(lines.find((l) => l.done)!.done.usage).toEqual({
      input_tokens: 2,
      output_tokens: 30,
      cache_read_input_tokens: 100,
      cache_creation_input_tokens: 7,
      cache_creation: { ephemeral_1h_input_tokens: 7 },
    });
  }, 20000);

  it("C3: stops Claude Code when the coach's next message starts, and passes on none of it", async () => {
    const { lines, call } = await turn("site-session-c3-stop", [{ role: "user", content: "Save a card for me." }], wordsThenTwoTools("claude-session-c3-stop", [
      event("message_start"),
      { waitMs: 1500 },
      delta("AFTER THE TOOLS"),
      assistant({ type: "text", text: "AFTER THE TOOLS" }),
      assistant({ type: "tool_use", id: "tool-3", name: "mcp__coach__start_round", input: { drill: "gather" } }),
      event("message_stop"),
      result("claude-session-c3-stop"),
    ]));

    expect(lines.find((l) => l.done)!.done.stop_reason).toBe("tool_use");
    expect(JSON.stringify(lines)).not.toContain("AFTER THE TOOLS");
    expect(JSON.stringify(lines)).not.toContain("tool-3");
    expect(call).toBeNull();
  }, 20000);

  it("C3: resumes, on the next turn, the session of a run it stopped", async () => {
    const said = [{ role: "user" as const, content: "Save a card for me." }];
    await turn("site-session-c3-resume", said, wordsThenTwoTools("claude-session-c3-resume", [event("message_start"), { waitMs: 1500 }]));
    const next = await turn(
      "site-session-c3-resume",
      [...said, { role: "assistant", content: "Here is your card." }, { role: "user", content: "Thank you." }],
      sayOnly("claude-session-c3-resume-fork", "You're welcome."),
    );

    expect(next.call.args[next.call.args.indexOf("--resume") + 1]).toBe("claude-session-c3-resume");
  }, 20000);

  it("C3: goes on passing the coach's words when he calls a tool before speaking", async () => {
    const { lines } = await turn("site-session-c3-before", [{ role: "user", content: "Begin." }], [
      init("claude-session-c3-before"),
      event("message_start"),
      assistant({ type: "tool_use", id: "tool-1", name: "mcp__coach__save_card", input: { card: "A card." } }),
      event("message_stop"),
      event("message_start"),
      delta("Now hear this."),
      assistant({ type: "text", text: "Now hear this." }),
      event("message_stop"),
      result("claude-session-c3-before"),
    ]);

    expect(lines.map((l) => l.text).filter(Boolean).join("")).toBe("Now hear this.");
    const done = lines.find((l) => l.done)!.done;
    expect(done.stop_reason).toBe("end_turn");
    expect(done.usage).toEqual({ input_tokens: 1, output_tokens: 1 });
  }, 20000);

  // The ending's parts, judged within the run by the website's own rule (src/ending-parts.mjs): the site sends its
  // answers, the check's request with places for the answer and the conversation, the lines and the bank's rows.
  const CHECKED = { taken: "Taken.", notHis: "Not his.", tooLate: "Too late.", noRow: "No row.", noClaim: "No claim.", early: "Not yet.", notHers: "Not hers.", hints: "The hint's.", ended: "Ended." };
  const LINES = [
    "Member: The Injil we have today was corrupted by Paul, that much is plain.",
    "Trainee: Which Injil do you mean?",
    "Member: Paul never even met Jesus, you know.",
    "Trainee: Did he preach another message than the ones who had?",
    "Member: Well, I should be going.",
  ];
  const practice = {
    checked: CHECKED,
    check: { model: "claude-haiku-5-5", system: "Check.", messages: [{ role: "user", content: "The answer: {{the answer to the member's claim}}\n{{the conversation}}" }] },
    checkLines: LINES,
    rows: [69],
  };
  const tool = (id: string, name: string, input: Record<string, unknown> = {}) => assistant({ type: "tool_use", id, name: `mcp__coach__${name}`, input });
  const POINT = { claim: "The Injil we have today was corrupted by Paul", row: 69, next_words: "Which Injil do you mean?", answer: "Paul preached what the eyewitnesses preached.", try_saying: "x" };
  const CLAIM = { at: 0, quote: "The Injil we have today was corrupted by Paul, that much is plain.", row: 69, next: POINT.next_words, answer: POINT.answer, trySaying: "x" };
  const END = { worked: "Which Injil do you mean?", next_topic: "paul", next_member: "Academic" };

  // Release run 51136006893 (Latter-day Saints): a point joined from two of his lines passed her question between
  // them as her reply.
  it("sends back a claim in no one line of his, once, then ends with none", async () => {
    const joined = { ...POINT, claim: "corrupted by Paul, that much is plain. Paul never even met Jesus" };
    const { lines, call } = await turn("site-session-joined", [{ role: "user", content: "Goodbye." }], [
      init("claude-session-joined"),
      tool("c1", "check_point", joined), { checkPoint: joined },
      tool("c2", "check_point", joined), { checkPoint: joined },
      tool("e1", "end_practice", END), event("message_stop"), { endPractice: END },
      result("claude-session-joined"),
    ], practice);
    expect(call.answered).toEqual(["Not his.", "No claim.", "Ended."]);
    expect(lines.find((l) => l.done)!.done.ended).toEqual({ claim: null, outcome: null, end: { ...END, reply_to_them: "" } });
  }, 20000);

  it("sends back a row not in the bank, and asks the check of the next", async () => {
    writeFileSync(checkAnswer, "Theirs: Did he preach another message than the ones who had?");
    try {
      for (const [bad, why] of [[{ ...POINT, row: 5 }, "No row."]] as const) {
        const { lines, call } = await turn(`site-session-${why}`, [{ role: "user", content: "Goodbye." }], [
          init(`claude-session-${why}`),
          tool("c1", "check_point", bad), { checkPoint: bad },
          tool("c2", "check_point", POINT), { checkPoint: POINT },
          tool("e1", "end_practice", END), event("message_stop"), { endPractice: END },
          result(`claude-session-${why}`),
        ], practice);
        expect(call.answered).toEqual([why, "Taken.", "Ended."]);
        expect(lines.find((l) => l.done)!.done.ended).toEqual({ claim: { ...CLAIM, turnsAfter: expect.any(Number), moved: "", movedThen: "" }, outcome: "unsure", end: { ...END, reply_to_them: "" } });
      }
    } finally {
      unlinkSync(checkAnswer);
    }
  }, 20000);

  it("ends the run on an end taken, with what the check found, and passes on nothing after it", async () => {
    writeFileSync(checkAnswer, "none");
    try {
      const { lines, call } = await turn("site-session-taken", [{ role: "user", content: "Goodbye." }], [
        init("claude-session-taken"),
        tool("c1", "check_point", POINT), { checkPoint: POINT },
        tool("e1", "end_practice", END), event("message_stop"), { endPractice: END },
        event("message_start"),
        { waitMs: 1500 },
        delta("AFTER THE END"),
        result("claude-session-taken"),
      ], practice);
      expect(lines.map((l) => l.text).filter(Boolean).join("")).not.toContain("AFTER THE END");
      expect(lines.find((l) => l.done)!.done.ended).toEqual({ claim: { ...CLAIM, turnsAfter: expect.any(Number), moved: "", movedThen: "" }, outcome: "left", end: { ...END, reply_to_them: "" } });
      expect(call).toBeNull();
    } finally {
      unlinkSync(checkAnswer);
    }
  }, 20000);

  // Run 50922215963: the coach gave the goodbye and ended with no check.
  it("refuses an end with no claim before it once, and goes on to the check and the end", async () => {
    const { lines, call } = await turn("site-session-early", [{ role: "user", content: "Goodbye." }], [
      init("claude-session-early"),
      tool("e1", "end_practice", END), event("message_stop"), { endPractice: END },
      tool("c1", "check_point", POINT), { checkPoint: POINT },
      tool("e2", "end_practice", END), event("message_stop"), { endPractice: END },
      result("claude-session-early"),
    ], practice);
    expect(call.answered).toEqual(["Not yet.", "Taken.", "Ended."]);
    // The check failed here, so nothing is known of what she left out.
    expect(lines.find((l) => l.done)!.done.ended.outcome).toBe("unsure");
  }, 20000);

  it("sends a line that worked back once when it is not hers word for word, then takes her sentence nearest to it", async () => {
    const misquoted = { ...END, worked: "Which Gospel do you mean?" };
    const { lines, call } = await turn("site-session-worked", [{ role: "user", content: "Goodbye." }], [
      init("claude-session-worked"),
      tool("c1", "check_point", POINT), { checkPoint: POINT },
      tool("e1", "end_practice", misquoted), event("message_stop"), { endPractice: misquoted },
      tool("e2", "end_practice", misquoted), event("message_stop"), { endPractice: misquoted },
      result("claude-session-worked"),
    ], practice);
    expect(call.answered).toEqual(["Taken.", "Not hers.", "Ended."]);
    expect(lines.find((l) => l.done)!.done.ended.end.worked).toBe("Which Injil do you mean?");
  }, 20000);

  // Blueprint #511, C3: the bridge refuses, then drops, words the member did not say.
  it("C3: sends back words he did not say, once, then ends with no claim", async () => {
    const said = { ...POINT, row_says: "The Injil we have today was corrupted by Paul, in sha' Allah that is plain", answer: "You said the Injil was corrupted by Paul in sha' Allah, so which Injil?" };
    const row = { ...practice, checked: { ...CHECKED, notSaid: "Never said." }, rows: [[69, "The Injil we have today was corrupted by Paul, in sha' Allah that is plain"]] };
    const { lines, call } = await turn("site-session-notsaid", [{ role: "user", content: "Goodbye." }], [
      init("claude-session-notsaid"),
      tool("c1", "check_point", said), { checkPoint: said },
      tool("c2", "check_point", said), { checkPoint: said },
      tool("e1", "end_practice", END), event("message_stop"), { endPractice: END },
      result("claude-session-notsaid"),
    ], row);
    expect(call.answered).toEqual(["Never said.", "No claim.", "Ended."]);
    expect(lines.find((l) => l.done)!.done.ended).toEqual({ claim: null, outcome: null, end: { ...END, reply_to_them: "" } });
  }, 20000);
});

// Blueprint #391, T1: the bridge is told the coach's effort, and whether he may think, with each request.
describe("the coach the bridge is told of", () => {
  const run = async (session: string, more: Record<string, unknown>) => {
    const { call } = await turn(session, [{ role: "user", content: "Hello, coach." }], sayOnly(session, "Welcome."), more);
    return call;
  };

  it("C2: asks Claude Code for the effort it is told, and without thinking sets the request's thinking to disabled", async () => {
    const call = await run("coach-medium", { model: "claude-haiku-5-5", effort: "medium", thinking: false });
    expect(call.args[call.args.indexOf("--effort") + 1]).toBe("medium");
    expect(call.args[call.args.indexOf("--model") + 1]).toBe("claude-haiku-5-5");
    expect(JSON.parse(call.extraBody!)).toEqual({ thinking: { type: "disabled" } });
  }, 20000);

  it("C2: leaves CLAUDE_CODE_EXTRA_BODY out for a coach who thinks, whatever the machine's environment holds", async () => {
    const thinking = await run("coach-thinking", { effort: "high", thinking: true });
    expect(thinking.args[thinking.args.indexOf("--effort") + 1]).toBe("high");
    expect(thinking.extraBody).toBeNull();
    const untold = await run("coach-untold", {});
    expect(untold.args[untold.args.indexOf("--effort") + 1]).toBe("low");
    expect(untold.extraBody).toBeNull();
  }, 20000);
});

describe("what the bridge hands back of a turn", () => {
  const request = (usage: Record<string, unknown>, output: number) => [
    event("message_start", { message: { model: "claude-haiku-5-5-20261001", usage } }),
    event("message_delta", { usage: { output_tokens: output } }),
  ];

  it("C4: the model Claude Code reports, what each request used beside their sum, and how long Claude Code took to start", async () => {
    const { lines } = await turn("bridge-figures", [{ role: "user", content: "Hello, coach." }], [
      { waitMs: 100 }, init("s"),
      ...request({ input_tokens: 3, cache_read_input_tokens: 500 }, 4),
      ...request({ input_tokens: 5, cache_read_input_tokens: 900 }, 6),
      delta("Welcome."), assistant({ type: "text", text: "Welcome." }),
    ], { model: "claude-haiku-5-5" });
    const done = lines.find((l) => l.done)!.done;
    expect(done.model).toBe("claude-haiku-5-5-20261001");
    expect(done.requests).toEqual([
      { input_tokens: 3, cache_read_input_tokens: 500, output_tokens: 4 },
      { input_tokens: 5, cache_read_input_tokens: 900, output_tokens: 6 },
    ]);
    expect(done.usage).toEqual({ output_tokens: 10 });
    expect(lines.find((l) => "ready" in l)!.ready).toBeGreaterThanOrEqual(100);
  }, 20000);

  it("C4: the model it asked for, when Claude Code reports none", async () => {
    const { lines } = await turn("bridge-unnamed", [{ role: "user", content: "Hello, coach." }], sayOnly("s", "Welcome."), { model: "claude-haiku-5-5" });
    expect(lines.find((l) => l.done)!.done.model).toBe("claude-haiku-5-5");
  }, 20000);
});

// Blueprint #391, T3. The free check's stand-in for Anthropic is on this machine; nothing else is let through.
describe("the address and key Claude Code is given", () => {
  const MACHINE = { ANTHROPIC_API_KEY: "sk-ant-the-machines", ANTHROPIC_AUTH_TOKEN: "the machine's token" };

  async function given(address: string) {
    const other = await startBridge({ ...MACHINE, CLAUDE_CODE_OAUTH_TOKEN: "the sign-in", ANTHROPIC_BASE_URL: address, CLAUDE_CODE_USE_BEDROCK: "1" });
    const usual = base;
    base = other.url;
    try {
      return (await turn(`address-${address}`, [{ role: "user", content: "Hello, coach." }], sayOnly("s", "Welcome."))).call.env;
    } finally {
      base = usual;
      other.process.kill();
    }
  }

  it("C14: an address on 127.0.0.1 goes through with one fixed word as the key, and no sign-in", async () => {
    const env = await given("http://127.0.0.1:9");
    expect(env.ANTHROPIC_BASE_URL).toBe("http://127.0.0.1:9");
    expect(env.ANTHROPIC_API_KEY).toBe("stand-in");
    expect(env).not.toHaveProperty("ANTHROPIC_AUTH_TOKEN");
    expect(env).not.toHaveProperty("CLAUDE_CODE_OAUTH_TOKEN");
    expect(env).not.toHaveProperty("CLAUDE_CODE_USE_BEDROCK");
  }, 20000);

  it.each(["https://api.anthropic.com", "http://127.0.0.1.example.com", "http://127.0.0.1@example.com", "not an address"])(
    "C14: any other address is left out, and no key is given (%s)", async (address) => {
      const env = await given(address);
      expect(env).not.toHaveProperty("ANTHROPIC_BASE_URL");
      expect(env).not.toHaveProperty("ANTHROPIC_API_KEY");
      expect(env).not.toHaveProperty("ANTHROPIC_AUTH_TOKEN");
    }, 20000);
});

// Blueprint #391, C12: the earlier turns go as turns or not at all.
describe("earlier turns that can't be handed over", () => {
  const SAID = [
    { role: "user" as const, content: "Who wrote the fourth gospel?" },
    { role: "assistant" as const, content: "Ask him what John 21:24 says." },
    { role: "user" as const, content: "It says the disciple wrote these things." },
  ];

  /** The turn's lines, and what the stand-in was given each time it was started. */
  async function failing(url: string, messages: unknown[], output: Line[] = sayOnly("s", "Good.")) {
    writeFileSync(starts, "");
    const usual = base;
    base = url;
    try {
      const { lines } = await turn(`unmet-${Math.random()}`, messages as Message[], output);
      return { lines, started: readFileSync(starts, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as string) };
    } finally {
      base = usual;
    }
  }

  it("C12: fails the turn and says why where the transcript can't be written, and asks Claude Code nothing", async () => {
    const notAFolder = join(root, "not-a-folder");
    writeFileSync(notAFolder, "");
    const other = await startBridge({ CLAUDE_CONFIG_DIR: notAFolder });
    try {
      const { lines, started } = await failing(other.url, SAID);
      expect(lines).toEqual([{ error: expect.stringMatching(/earlier turns could not be handed to Claude Code.*(ENOTDIR|EEXIST)/) }]);
      expect(started).toEqual([]);
      // The bridge still answers.
      expect((await failing(other.url, SAID.slice(0, 1))).lines.find((l) => l.done)).toBeTruthy();
    } finally {
      other.process.kill();
    }
  }, 20000);

  it("C12: fails the turn and says why where an earlier turn holds more than words", async () => {
    const called = { role: "assistant", content: [{ type: "text", text: "Saved." }, { type: "tool_use", id: "t1", name: "save_card", input: {} }] };
    const { lines, started } = await failing(base, [SAID[0], called, SAID[2]]);
    expect(lines).toEqual([{ error: expect.stringMatching(/earlier turns could not be handed to Claude Code.*tool_use/) }]);
    expect(started).toEqual([]);
  }, 20000);

  it("C12: fails the turn and says why where Claude Code does not take the transcript, and does not ask again with the turns packed", async () => {
    const { lines, started } = await failing(base, SAID, [{ die: "No conversation found with session ID: x" }]);
    expect(lines).toEqual([{ error: expect.stringContaining("No conversation found") }]);
    expect(started).toEqual([SAID[2].content]);
  }, 20000);

  // As Claude Code 2.1.353 reports a transcript it does not take: a result that is an error, with why in its errors.
  it("C12: says why where Claude Code reports it in its result", async () => {
    const { lines } = await failing(base, SAID, [{ type: "result", subtype: "error_during_execution", is_error: true, errors: ["No conversation found with session ID: x"] }]);
    expect(lines).toEqual([{ error: expect.stringContaining("No conversation found") }]);
  }, 20000);

  // Claude Code 2.1.353 writes a turn of its own, "No response requested.", in place of an empty one.
  it("C12: fails the turn and says why where an earlier turn is empty", async () => {
    const { lines, started } = await failing(base, [SAID[0], { role: "assistant", content: "" }, SAID[2]]);
    expect(lines).toEqual([{ error: expect.stringMatching(/empty/) }]);
    expect(started).toEqual([]);
  }, 20000);
});
