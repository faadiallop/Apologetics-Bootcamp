import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pins from "../../measure/pins.json";
import { makeBridgeModels, makeModels } from "../src/anthropic";
import { coachNamed } from "../src/coach-name.mjs";
import type { Coach } from "../src/coach";
import type { ChatMessage } from "../src/round";
import { differences } from "./request-differences";

// Blueprint #391, T3. The real Claude Code, the version the measure pins, run through the local bridge against a
// stand-in for Anthropic on this machine. It holds no sign-in and costs nothing. The checks name the Claude Code in
// PINNED_CLAUDE_BIN and set PINNED_CLAUDE_REQUIRED (checks.yml); where none is named, the site's own suite skips this.

const CLAUDE = process.env.PINNED_CLAUDE_BIN ?? "";
const REQUIRED = process.env.PINNED_CLAUDE_REQUIRED === "1";
// Written past the runner, which shows nothing a file logs when all of its tests are skipped.
if (!CLAUDE && !REQUIRED) process.stdout.write("Skipped: no Claude Code is named (PINNED_CLAUDE_BIN), so what the local copy sends is not checked here.\n");

type Request = { [key: string]: any };

/** A saved conversation of several turns, as the site hands it to the coach. */
const SAVED: ChatMessage[] = [
  { role: "user", content: "[Site note, not said by the trainee: today is December 29, 2026.]\n\nI want to practise." },
  { role: "assistant", content: "Good. Here is the first member.\n\n<member>The book was changed long ago.</member>" },
  { role: "user", content: "Who changed it, and when?" },
  { role: "assistant", content: "<member>Well, the scribes did; everyone knows \"that\".</member>" },
  { role: "user", content: "Can you name one?" },
];

/** A stand-in for Anthropic on this machine: it keeps each request and answers as Anthropic would. */
function standIn() {
  const kept: { headers: Request; body: Request }[] = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    req.setEncoding("utf8");
    for await (const chunk of req) raw += chunk;
    if (req.method !== "POST" || new URL(req.url!, "http://127.0.0.1").pathname !== "/v1/messages") { res.writeHead(404); return res.end(); }
    const body = JSON.parse(raw) as Request;
    kept.push({ headers: req.headers, body });
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end(answer(body.model));
  });
  return { kept, server };
}

/** One short reply, streamed as the API streams it. */
function answer(model: string) {
  const events: [string, object][] = [
    ["message_start", { message: { id: "msg_stand_in", type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
    ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
    ["content_block_delta", { index: 0, delta: { type: "text_delta", text: "Go on." } }],
    ["content_block_stop", { index: 0 }],
    ["message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 2 } }],
    ["message_stop", {}],
  ];
  return events.map(([type, body]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`).join("");
}

const freePort = () => new Promise<number>((resolve) => {
  const s = createServer();
  s.listen(0, "127.0.0.1", () => { const { port } = s.address() as AddressInfo; s.close(() => resolve(port)); });
});

describe.skipIf(!CLAUDE && !REQUIRED)("the local copy's request, from the pinned Claude Code", () => {
  let root = "";
  const anthropic = standIn();
  const bridges: ChildProcess[] = [];
  let address = "";

  /** A bridge whose environment holds nothing of the machine's: no sign-in, an empty home and an empty Claude config
   *  folder, and the stand-in's address. more: what the machine's environment is to name; settings: its Claude Code's. */
  async function bridge(more: Record<string, string> = {}, settings?: object) {
    const port = await freePort();
    const [home, temp, config] = ["home-", "tmp-", "config-"].map((name) => mkdtempSync(join(root, name)));
    if (settings) writeFileSync(join(config, "settings.json"), JSON.stringify(settings));
    const run = spawn(process.execPath, [join(__dirname, "..", "local", "coach-bridge.mjs")], {
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: home, USERPROFILE: home, TMPDIR: temp, TEMP: temp, TMP: temp,
        CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", ANTHROPIC_BASE_URL: address, CLAUDE_BIN: CLAUDE,
        COACH_BRIDGE_PORT: String(port), POINT_CHECK_API_KEY: "", ...more },
      stdio: ["ignore", "pipe", "pipe"],
    });
    bridges.push(run);
    await new Promise<void>((resolve, reject) => {
      run.stdout!.on("data", (d) => { if (String(d).includes("listening")) resolve(); });
      run.on("exit", (code) => reject(new Error(`the bridge exited (${code})`)));
    });
    return { url: `http://127.0.0.1:${port}`, config };
  }

  /** What the local copy sends the model for this conversation, by the site's own code. */
  async function local(url: string, coach: Coach, history = SAVED) {
    anthropic.kept.length = 0;
    await makeBridgeModels(url, "unmet-" + Math.random(), "islam", () => {}, "training", undefined, coach).coach(structuredClone(history));
    expect(anthropic.kept).toHaveLength(1);
    return anthropic.kept[0].body;
  }

  /** What the live site sends for the same: the request its own code builds, kept in place of being sent. */
  async function live(coach: Coach, history = SAVED) {
    const sent: Request[] = [];
    vi.stubGlobal("fetch", async (_url: unknown, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as Request;
      sent.push(body);
      return new Response(answer(body.model), { headers: { "content-type": "text/event-stream" } });
    });
    try {
      await makeModels("no-key", "islam", () => {}, "training", undefined, undefined, undefined, coach).coach(structuredClone(history));
    } finally {
      vi.unstubAllGlobals();
    }
    expect(sent).toHaveLength(1);
    return sent[0];
  }

  const SONNET = coachNamed("sonnet:low");
  let usual = "";

  beforeAll(async () => {
    // It fails, and says why, where there is no Claude Code to check, or another version.
    const version = CLAUDE ? spawnSync(CLAUDE, ["--version"], { encoding: "utf8" }).stdout?.trim() ?? "" : "";
    if (!version.startsWith(pins.claude_code + " ")) throw new Error(`The check needs Claude Code ${pins.claude_code}, named in PINNED_CLAUDE_BIN; it is ${CLAUDE ? `"${version}" at ${CLAUDE}` : "not named"}.`);
    root = mkdtempSync(join(tmpdir(), "pinned-claude-"));
    await new Promise<void>((resolve) => anthropic.server.listen(0, "127.0.0.1", resolve));
    address = `http://127.0.0.1:${(anthropic.server.address() as AddressInfo).port}`;
    usual = (await bridge()).url;
  }, 30000);

  afterAll(() => {
    for (const b of bridges) b.kill();
    anthropic.server.close();
    if (root) rmSync(root, { recursive: true, force: true });
  });

  /** Each turn as its role and words. The two messages Claude Code adds are of the role "system". */
  const turns = (request: Request) => (request.messages as Request[]).filter((m) => m.role !== "system")
    .map((m) => [m.role, typeof m.content === "string" ? m.content : m.content.map((b: Request) => (b.type === "text" ? b.text : JSON.stringify(b))).join("\n")]);

  it("C14: Claude Code is given the stand-in's address and key alone, and no sign-in, whatever the machine holds", async () => {
    const other = await bridge({ ANTHROPIC_API_KEY: "sk-ant-the-machines", ANTHROPIC_AUTH_TOKEN: "the machine's token", CLAUDE_CODE_OAUTH_TOKEN: "the sign-in" });
    await local(other.url, SONNET);
    expect(anthropic.kept[0].headers["x-api-key"]).toBe("stand-in");
    expect(anthropic.kept[0].headers).not.toHaveProperty("authorization");
  }, 60000);

  it("C10: a saved conversation it has not met reaches the model turn by turn, word for word as the live site sends it", async () => {
    const sent = turns(await local(usual, SONNET));
    expect(sent).toEqual(SAVED.map((m) => [m.role, m.content]));
    expect(sent).toEqual(turns(await live(SONNET)));
  }, 60000);

  /** The model, the effort and the thinking a request asks for, with every other effort it carries. */
  const asked = (request: Request) => ({
    model: request.model,
    effort: [...new Set([request.output_config?.effort, ...(request.messages as Request[]).flatMap((m) => m.output_config?.effort ?? [])])],
    thinking: request.thinking?.type,
  });

  it.each([
    ["sonnet:medium", "claude-sonnet-5-5", "medium", "adaptive"],
    ["haiku:low:no-thinking", "claude-haiku-5-5", "low", "disabled"],
    ["haiku:high", "claude-haiku-5-5", "high", "adaptive"],
  ])("C11: the model, the effort and the thinking are those of the coach named (%s), whatever the machine names", async (name, model, effort, thinking) => {
    const machine = { model: "claude-opus-5-1", effortLevel: "max", alwaysThinkingEnabled: false,
      env: { CLAUDE_CODE_EFFORT_LEVEL: "max", CLAUDE_CODE_DISABLE_THINKING: "1", MAX_THINKING_TOKENS: "0", ANTHROPIC_MODEL: "claude-opus-5-1" } };
    const other = await bridge({ ...machine.env, CLAUDE_CODE_DISABLE_ADAPTIVE_THINKING: "1", CLAUDE_EFFORT: "max",
      CLAUDE_CODE_EXTRA_BODY: JSON.stringify({ model: "claude-opus-5-1", thinking: { type: "disabled" }, output_config: { effort: "max" } }) }, machine);
    expect(asked(await local(other.url, coachNamed(name)))).toEqual({ model, effort: [effort], thinking });
  }, 60000);

  const MAY_AND_MAY_NOT = [["may think", "sonnet:low", "adaptive"], ["may not think", "haiku:low:no-thinking", "disabled"]];

  it.each(MAY_AND_MAY_NOT)("C13: the local copy's request differs from the live site's only as the written list holds, for a coach that %s", async (_, name, thinking) => {
    const sent = await live(coachNamed(name));
    expect(sent.thinking.type).toBe(thinking);
    expect(differences(sent, await local(usual, coachNamed(name)))).toEqual([]);
  }, 60000);

  /** A message of the turns (not one that Claude Code adds), by its place among them. */
  const spoken = (request: Request, at: number) => (request.messages as Request[]).filter((m) => m.role !== "system")[at];
  const tool = (request: Request) => (request.tools as Request[]).find((t) => t.name === "mcp__coach__save_card")!;

  it.each(MAY_AND_MAY_NOT)("C13: fails on a request changed on purpose, for a coach that %s", async (_, name) => {
    const coach = coachNamed(name);
    const sent = await live(coach), arrived = await local(usual, coach);
    const changed = (change: (request: Request) => void) => {
      const request = structuredClone(arrived);
      change(request);
      return differences(sent, request);
    };
    expect(changed((r) => { r.model = "claude-opus-5-1"; })).toEqual(["model"]);
    expect(changed((r) => { r.output_config.effort = "max"; })).toContain("output_config");
    expect(changed((r) => { r.messages.find((m: Request) => m.role === "system" && m.output_config).output_config.effort = "max"; })).toEqual(["turns"]);
    expect(changed((r) => { r.thinking = { type: coach.thinking ? "disabled" : "adaptive" }; })).toContain("thinking");
    expect(changed((r) => { r.system.at(-1).text = r.system.at(-1).text.replace("The coach", "A coach"); })).toEqual(["instructions"]);
    expect(changed((r) => { r.system.push({ type: "text", text: "Be brief." }); })).toEqual(["instructions"]);
    expect(changed((r) => { tool(r).description += " Always."; })).toEqual(["tools"]);
    expect(changed((r) => { tool(r).input_schema.properties = {}; })).toEqual(["tools"]);
    expect(changed((r) => { tool(r).name = "save_card"; })).toEqual(["tools"]);
    expect(changed((r) => { r.tools.push({ name: "Bash", description: "Run it.", input_schema: { type: "object" } }); })).toEqual(["tools"]);
    expect(changed((r) => { spoken(r, 1).content[0].text += " Indeed."; })).toEqual(["turns"]);
    expect(changed((r) => { r.messages.splice(r.messages.indexOf(spoken(r, 1)), 2); })).toEqual(["turns"]);
    expect(changed((r) => { r.messages.push({ role: "system", content: [{ type: "text", text: "A reminder." }] }); })).toEqual(["turns"]);
    expect(changed((r) => { r.max_tokens = 1000; })).toEqual(["max_tokens"]);
    expect(changed((r) => { r.temperature = 1; })).toEqual(["temperature"]);
    expect(changed((r) => { r.context_management = { edits: [{ type: "clear_tool_uses_20250919" }] }; })).toEqual(["context_management"]);
  }, 60000);
});
