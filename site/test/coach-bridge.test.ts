import { spawn, type ChildProcess } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const root = mkdtempSync(join(tmpdir(), "coach-bridge-"));
const fakeClaude = join(root, "claude");
const fakeScript = join(root, "fake-claude.mjs");
const scriptedOutput = join(root, "scripted-output.json");
const calls = join(root, "calls.jsonl");
// What the point check answers, when it is asked of this fake Claude Code (no MCP config): with no file, it fails.
const checkAnswer = join(root, "check-answer.txt");

type Line = Record<string, unknown> | { checkSpoken: true } | { waitMs: number } | { checkPoint: string };
type Call = { args: string[]; stdin: string; spoken: boolean | null; checked?: string };

writeFileSync(
  fakeScript,
  `import { appendFileSync, existsSync, readFileSync } from "node:fs";
const args = process.argv.slice(2);
let stdin = "";
for await (const chunk of process.stdin) stdin += chunk;
if (!args.includes("--mcp-config")) {
  if (!existsSync(${JSON.stringify(checkAnswer)})) process.exit(1);
  process.stdout.write(readFileSync(${JSON.stringify(checkAnswer)}, "utf8"));
  process.exit(0);
}
const mcp = JSON.parse(readFileSync(args[args.indexOf("--mcp-config") + 1], "utf8")).mcpServers.coach.env;
let spoken = null;
let checked;
for (const line of JSON.parse(readFileSync(${JSON.stringify(scriptedOutput)}, "utf8"))) {
  if (line.checkSpoken) {
    for (let i = 0; i < 40 && spoken !== true; i++) {
      await new Promise((r) => setTimeout(r, 50));
      const res = await fetch(mcp.COACH_BRIDGE + "/spoken?run=" + encodeURIComponent(mcp.COACH_RUN));
      spoken = (await res.json()).spoken;
    }
  } else if (line.checkPoint) {
    const res = await fetch(mcp.COACH_BRIDGE + "/check?run=" + encodeURIComponent(mcp.COACH_RUN), { method: "POST", body: JSON.stringify({ point: line.checkPoint }) });
    checked = (await res.json()).text;
  } else if (line.waitMs) await new Promise((r) => setTimeout(r, line.waitMs));
  else process.stdout.write(JSON.stringify(line) + "\\n");
}
appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ args, stdin, spoken, checked }) + "\\n");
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

beforeAll(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  const bridgeTmp = join(root, "tmp");
  mkdirSync(bridgeTmp);
  bridge = spawn(process.execPath, [join(__dirname, "..", "local", "coach-bridge.mjs")], {
    env: { ...process.env, COACH_BRIDGE_PORT: String(port), CLAUDE_BIN: fakeClaude, TMPDIR: bridgeTmp, POINT_CHECK_API_KEY: "", SITE_TEST_ANTHROPIC_API_KEY: "" },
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

const init = (sessionId: string) => ({ type: "system", subtype: "init", session_id: sessionId });
const delta = (text: string) => ({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text } } });
const assistant = (...content: unknown[]) => ({ type: "assistant", message: { content } });
const event = (type: string, more: Record<string, unknown> = {}) => ({ type: "stream_event", event: { type, ...more } });
const result = (sessionId: string) => ({ type: "result", session_id: sessionId, usage: { input_tokens: 1, output_tokens: 1 } });

function sayOnly(sessionId: string, text: string): Line[] {
  return [init(sessionId), delta(text), assistant({ type: "text", text }), result(sessionId)];
}

type Message = { role: "user" | "assistant"; content: string };

async function turn(session: string, messages: Message[], output: Line[], more: Record<string, unknown> = {}) {
  writeFileSync(scriptedOutput, JSON.stringify(output));
  writeFileSync(calls, "");
  const res = await fetch(base + "/coach", {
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

  it("C2: gives the coach the conversation so far for a site session it does not know", async () => {
    const { call } = await turn(
      "site-session-c2",
      [
        { role: "user", content: "Who wrote the fourth gospel?" },
        { role: "assistant", content: "Ask him what John 21:24 says." },
        { role: "user", content: "It says the disciple wrote these things." },
      ],
      sayOnly("claude-session-c2", "Good."),
    );
    expect(call.args).not.toContain("--resume");
    expect(call.stdin).toContain("Who wrote the fourth gospel?");
    expect(call.stdin).toContain("Ask him what John 21:24 says.");
    expect(call.stdin).toContain("It says the disciple wrote these things.");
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

  // Practice, Dec 21, 2026: the coach calls check_point before he speaks in the ending turn. Inside Claude Code the
  // tool asks the bridge, which sends the site's request with the point put in, and answers with the site's reply.
  it("answers the point check within the run, and does not end the run on it", async () => {
    const { lines, call } = await turn("site-session-check", [{ role: "user", content: "Goodbye." }], [
      init("claude-session-check"),
      delta("Farewell."),
      { checkSpoken: true },
      assistant({ type: "text", text: "Farewell." }),
      assistant({ type: "tool_use", id: "tool-c", name: "mcp__coach__check_point", input: { point: "A point." } }),
      { checkPoint: "A point." },
      delta(" Coach here."),
      assistant({ type: "text", text: " Coach here." }),
      result("claude-session-check"),
    ], {
      replies: { check_point: "The check could not be made.", check_point_yes: "Yes.", check_point_no: "No." },
      check: { model: "claude-haiku-5-5", messages: [{ role: "user", content: "The member's point: {{the member's point}}" }] },
    });
    // No key here, so the check cannot be made and the coach is told so.
    expect(call.checked).toBe("The check could not be made.");
    expect(lines.map((l) => l.text).filter(Boolean).join("")).toContain("Coach here.");
  }, 20000);

  // Release run 51044175882: the coach gave the check a line of the trainee's. The bridge answers with the site's
  // reply for that, without asking the check.
  it("answers a point that is a line of theirs with the site's reply for it", async () => {
    const theirs = "In John 6:53 Jesus says, 'Unless you eat the flesh of the Son of Man and drink His blood.'";
    const { call } = await turn("site-session-theirs", [{ role: "user", content: "Goodbye." }], [
      init("claude-session-theirs"),
      assistant({ type: "tool_use", id: "tool-c", name: "mcp__coach__check_point", input: { point: theirs } }),
      { checkPoint: theirs },
      result("claude-session-theirs"),
    ], {
      replies: { check_point: "The check could not be made.", check_point_yes: "Yes.", check_point_no: "No.", check_point_theirs: "That is a line of theirs." },
      check: { model: "claude-haiku-5-5", messages: [{ role: "user", content: "The member's point: {{the member's point}}" }] },
      checkLines: ["Member: It is a metaphor.", `Trainee: ${theirs}`],
    });
    expect(call.checked).toBe("That is a line of theirs.");
  }, 20000);

  // Release run 51136006893: the coach's point joined two lines of his, and her question between them passed as her
  // reply to the later one. The bridge answers a joined point with the site's reply for it, without asking the check.
  it("answers a point joined from two of his lines with the site's reply for it", async () => {
    const point = "Either he was wrong or we're reading it wrong, but Joseph Smith's whole story kind of depends on it being gone";
    const { call } = await turn("site-session-joined", [{ role: "user", content: "Good night." }], [
      init("claude-session-joined"),
      assistant({ type: "tool_use", id: "tool-c", name: "mcp__coach__check_point", input: { point } }),
      { checkPoint: point },
      result("claude-session-joined"),
    ], {
      replies: { check_point: "The check could not be made.", check_point_yes: "Yes.", check_point_no: "No.", check_point_theirs: "That is a line of theirs.", check_point_joined: "That joins two lines." },
      check: { model: "claude-haiku-5-5", messages: [{ role: "user", content: "The member's point: {{the member's point}}" }] },
      checkLines: ["Member: If he said it wouldn't fail, then either he was wrong or we're reading it wrong.", "Trainee: What do you think he meant?",
        "Member: Joseph Smith's whole story kind of depends on it being gone."],
    });
    expect(call.checked).toBe("That joins two lines.");
  }, 20000);

  // Run 51051093906: told only yes, the coach quoted a hint's words as hers. The bridge puts her reply in the site's
  // answer when it is in one of her lines after his point, and gives the plain yes when it is not.
  it("answers a yes with her reply when it is in her lines after his point, and with the plain yes else", async () => {
    const ask = async (said: string, session: string) => {
      writeFileSync(checkAnswer, said);
      try {
        const { call } = await turn(session, [{ role: "user", content: "Goodbye." }], [
          init(`claude-${session}`),
          assistant({ type: "tool_use", id: "tool-c", name: "mcp__coach__check_point", input: { point: "The Injil was corrupted by Paul." } }),
          { checkPoint: "The Injil was corrupted by Paul." },
          result(`claude-${session}`),
        ], {
          replies: { check_point: "The check could not be made.", check_point_yes: "Yes.", check_point_no: "No.",
            check_point_yes_with: "Yes, in their line \"{{their reply}}\"." },
          check: { model: "claude-haiku-5-5", system: "Check.", messages: [{ role: "user", content: "The member's point: {{the member's point}}" }] },
          checkLines: ["Member: The Injil was corrupted by Paul.", "Trainee: Which Injil do you mean, $1 or $&?"],
        });
        return call.checked;
      } finally {
        unlinkSync(checkAnswer);
      }
    };
    expect(await ask("Yes\nHis: The Injil was corrupted by Paul\nTheirs: Which Injil do you mean, $1 or $&?", "site-session-with")).toBe('Yes, in their line "Which Injil do you mean, $1 or $&?".');
    expect(await ask("Yes\nHis: The Injil was corrupted by Paul\nTheirs: Paul never met Jesus at all", "site-session-unseen")).toBe("Yes.");
    expect(await ask("No", "site-session-no")).toBe("No.");
  }, 30000);

  // Run 50901233975: the coach called check_point and end_practice together, before the coaching. The bridge does not
  // end the run on that end, and tells coach-tools to refuse it, so the coaching that follows is passed on.
  it("goes on past an end called beside the check, and reports it as early", async () => {
    const { lines, call } = await turn("site-session-early", [{ role: "user", content: "Goodbye." }], [
      init("claude-session-early"),
      delta("Farewell."),
      assistant({ type: "text", text: "Farewell." }),
      assistant({ type: "tool_use", id: "tool-c", name: "mcp__coach__check_point", input: { point: "A point." } }),
      assistant({ type: "tool_use", id: "tool-e", name: "mcp__coach__end_practice", input: {} }),
      event("message_stop"),
      { checkSpoken: true },
      delta(" Coach here."),
      assistant({ type: "text", text: " Coach here." }),
      result("claude-session-early"),
    ]);
    expect(lines.map((l) => l.text).filter(Boolean).join("")).toContain("Coach here.");
    expect(call).not.toBeNull();
  }, 20000);

  // Run 50917307188: the coach called the check again beside each end after coaching, and every end was refused.
  it("refuses one early end at most, and ends the run on the next", async () => {
    const tool = (id: string, name: string) => assistant({ type: "tool_use", id, name: `mcp__coach__${name}`, input: {} });
    const { lines, call } = await turn("site-session-again", [{ role: "user", content: "Goodbye." }], [
      init("claude-session-again"),
      delta("Farewell."),
      assistant({ type: "text", text: "Farewell." }),
      tool("c1", "check_point"),
      tool("e1", "end_practice"),
      event("message_stop"),
      delta(" Coach here."),
      assistant({ type: "text", text: " Coach here." }),
      tool("c2", "check_point"),
      tool("e2", "end_practice"),
      event("message_stop"),
      event("message_start"),
      { waitMs: 1500 },
      delta("AFTER THE END"),
      result("claude-session-again"),
    ]);
    const said = lines.map((l) => l.text).filter(Boolean).join("");
    expect(said).toContain("Coach here.");
    expect(said).not.toContain("AFTER THE END");
    expect(lines.find((l) => l.done)!.done.content.filter((b: { name?: string }) => b.name === "end_practice")).toHaveLength(2);
    expect(call).toBeNull();
  }, 20000);
});
