import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/auth";
import worker from "../src/index";
import type { Env } from "../src/index";
import { LONGEST_MS, keepPrepared, takePrepared } from "../src/prepared";
import type { Session } from "../src/engine";
import { useFakeCoach } from "./fake-claude-code";
import { makeBridgeModels } from "../src/anthropic";
import type { Prepared } from "../src/ending-parts.mjs";

// The coaching of a practice made ready when the member takes his leave (src/prepared.ts), through the Worker's turn
// endpoint and its database, and through the local bridge.

const CODE = "TRAINEE-CODE-0001";
const SITE = "https://site.test";
const MOMENT = "Jesus got tired and fell asleep in the boat, so how can he be God?";
const LEAVE = "I'd have to think about that. I should get going, though.";
const ANSWER = "He took on a human body, so he could be tired and still be the one who stills the storm.";
const use = (name: string, input: object) => ({ type: "tool_use" as const, id: "t" + Math.random().toString(36).slice(2), name, input });
const CHECK = { claim: MOMENT, row: 0, row_says: "", next_words: "", moved: "", moved_then: "", answer: "", try_saying: "Ask him what he means by tired.", own_answer: ANSWER, rests_on: "John 1:14" };
const END = { worked: "What would count as an answer for you?", next_topic: "jesus-god", next_member: "Academic" };
const PARTS = [use("check_point", CHECK), use("end_practice", END)];
type Block = { type: "text"; text: string } | ReturnType<typeof use>;
const says = (text: string): Block[] => [{ type: "text", text: `<member>${text}</member>` }];

function answered(blocks: Block[]) {
  const events: [string, object][] = [["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 2500, output_tokens: 1 } } }]];
  blocks.forEach((b, index) => {
    if (b.type === "text") events.push(["content_block_start", { index, content_block: { type: "text", text: "" } }], ["content_block_delta", { index, delta: { type: "text_delta", text: b.text } }]);
    else events.push(["content_block_start", { index, content_block: { ...b, input: {} } }], ["content_block_delta", { index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } }]);
    events.push(["content_block_stop", { index }]);
  });
  events.push(["message_delta", { delta: { stop_reason: blocks.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } }], ["message_stop", {}]);
  return new Response(events.map(([type, body]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
}

let db: DatabaseSync, env: Env;
let plays: (Block[] | "down")[] = [];
let toCoach: string[] = [];
let hold: Promise<void> | null = null;
const waiting: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext;

beforeEach(async () => {
  db = new DatabaseSync(":memory:");
  db.exec(readFileSync("schema.sql", "utf8"));
  db.prepare("INSERT INTO users (id, name, code_hash, active, created_at) VALUES ('u1', 'Ann', ?, 1, 0)").run(await hashCode(CODE));
  const statement = (sql: string, args: unknown[] = []): unknown => ({
    bind: (...given: unknown[]) => statement(sql, given),
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
  });
  env = {
    DB: { prepare: (sql: string) => statement(sql), batch: async (all: { run(): Promise<unknown> }[]) => { for (const s of all) await s.run(); return []; } },
    OWNER_TOKEN: "o".repeat(40), ANTHROPIC_API_KEY: "a-key", TURNS_PER_MINUTE: "9999", HEARING: "whisper",
  } as unknown as Env;
  plays = []; toCoach = []; hold = null;
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const sent = JSON.parse(init.body) as { model: string; messages: { content: unknown }[] };
    if (sent.model.includes("haiku")) return Response.json({ model: sent.model, content: [{ type: "text", text: "Replies: yes" }], usage: { input_tokens: 1000, output_tokens: 10 } });
    toCoach.push(JSON.stringify(sent.messages.at(-1)?.content));
    const play = plays.shift() ?? says("Then answer it, please.");
    if (hold && Array.isArray(play) && play.some((b) => b.type === "tool_use")) await hold;
    if (play === "down") throw new Error("the coach is down");
    return answered(play);
  });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

type Ended = { status: number; session_id?: string; reply: string; in_round?: boolean; practice_end?: object };
async function turn(body: object, settle = true): Promise<Ended> {
  const res = await worker.fetch(new Request(SITE + "/api/turn", { method: "POST", headers: { authorization: "Bearer " + CODE, "content-type": "application/json" }, body: JSON.stringify({ group: "islam", ...body }) }), env, ctx);
  const events = await res.text();
  if (settle) await Promise.all(waiting.splice(0));
  return events.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)) as { end?: Ended }).find((e) => e.end)!.end!;
}
const state = (id: string) => JSON.parse((db.prepare("SELECT state FROM sessions WHERE id = ?").get(id) as { state: string }).state) as Session;
const costs = () => ({
  usage: (db.prepare("SELECT SUM(cost_micros) AS n FROM usage").get() as { n: number }).n,
  session: (db.prepare("SELECT SUM(cost_micros) AS n FROM sessions").get() as { n: number }).n,
  sitting: (db.prepare("SELECT SUM(cost_micros) AS n FROM sittings").get() as { n: number }).n,
});

/** A practice up to his leave, or to another last line of his; making is what the coach does when asked then. */
async function upTo(line: string, making: (Block[] | "down")[] = [PARTS], settle = true) {
  plays = [[{ type: "text", text: `You are at a stall. Here's Yusuf. <member>${MOMENT}</member>` }]];
  const id = (await turn({ practice: { topic: "any" }, new_sitting: true })).session_id!;
  for (const words of ["What would count as an answer for you?", "Did he not also still the storm?", "Who can still a storm?"]) await turn({ session_id: id, text: words });
  plays = [says(line), ...making];
  await turn({ session_id: id, text: "What do you make of that?" }, settle);
  return id;
}
const GOODBYE = "Thank you for talking with me, Yusuf. Goodbye.";

describe("a coaching made ready when he takes his leave", () => {
  it("is said after her goodbye with no call to the coach, and is the coaching he would have given then", async () => {
    const id = await upTo(LEAVE);
    expect(toCoach.at(-1)).toContain("he has taken his leave");
    toCoach = [];
    const ready = await turn({ session_id: id, text: GOODBYE });
    expect(toCoach).toEqual([]);
    expect(ready.reply).toContain(ANSWER);
    expect(ready.practice_end).toBeTruthy();
    expect(ready.in_round).toBe(false);

    const usual = await upTo("I'd have to think about that.");
    plays = [PARTS];
    expect((await turn({ session_id: usual, text: GOODBYE })).reply).toBe(ready.reply);
  });

  it("is made after his line has been sent, and never holds it up", async () => {
    let go = () => {};
    hold = new Promise((r) => (go = r));
    const id = await upTo(LEAVE, [PARTS], false);
    expect(state(id).lines.at(-1)!.text).toContain(LEAVE);
    expect(state(id).prepared).toBeUndefined();
    // Her goodbye comes before it is made: the turn waits for it, and asks nothing itself.
    const last = turn({ session_id: id, text: GOODBYE });
    await new Promise((r) => setTimeout(r, 300));
    go();
    expect((await last).reply).toContain(ANSWER);
    expect(toCoach.filter((m) => m.includes("he has taken his leave"))).toHaveLength(1);
    expect(toCoach.some((m) => m.includes("the website has said his goodbye"))).toBe(false);
  });

  it("is counted in the session's cost and the sitting's, and leaves nothing of itself in what is saved", async () => {
    const id = await upTo(LEAVE);
    const before = costs();
    expect(before.session).toBe(before.usage);
    expect(before.sitting).toBe(before.usage);
    expect(state(id).prepared).toContain(MOMENT);
    await turn({ session_id: id, text: GOODBYE });
    expect(costs()).toEqual(before);
    expect(state(id)).not.toHaveProperty("prepared");
    expect(state(id)).not.toHaveProperty("preparing");
  });

  it("is dropped when she goes on with the talk, which goes on as ever, and is made twice at most", async () => {
    const id = await upTo(LEAVE);
    for (const made of [2, 2]) {
      plays = [says("Because he prayed. I must go now."), PARTS];
      const on = await turn({ session_id: id, text: "Why does that trouble you?" });
      expect(on.reply).toContain("Because he prayed");
      expect(on.practice_end).toBeUndefined();
      expect(toCoach.filter((m) => m.includes("he has taken his leave"))).toHaveLength(made);
    }
    plays = [PARTS];
    expect((await turn({ session_id: id, text: GOODBYE })).reply).toContain(ANSWER);
  });

  it("is given once he has answered last words that make a point, and he is asked for no more than that answer", async () => {
    const id = await upTo(LEAVE);
    toCoach = [];
    plays = [[use("answer_last_words", { reply: "I'll read it again." })]];
    const got = await turn({ session_id: id, text: "Read Mark four again, where the storm obeys him." });
    expect(got.reply).toMatch(/^<member>I'll read it again\. /);
    expect(got.reply).toContain(ANSWER);
    expect(toCoach).toHaveLength(1);
  });

  it("is given with that answer though he hands over the rest beside it", async () => {
    const id = await upTo(LEAVE);
    toCoach = [];
    plays = [[use("answer_last_words", { reply: "Thank you, goodbye." }), ...PARTS], [use("answer_last_words", { reply: "I'll read it again." })]];
    const got = await turn({ session_id: id, text: "Read Mark four again, where the storm obeys him." });
    expect(got.reply).toMatch(/^<member>I'll read it again\. /);
    expect(got.reply).toContain(ANSWER);
    expect(toCoach).toHaveLength(2);
  });

  it("leaves the coaching to be made after her goodbye when it failed or came to nothing", async () => {
    for (const making of ["down", says("Peace.")] as const) {
      const id = await upTo(LEAVE, [making]);
      expect(state(id).prepared).toBe("");
      toCoach = [];
      plays = [PARTS];
      expect((await turn({ session_id: id, text: GOODBYE })).reply).toContain(ANSWER);
      expect(toCoach).toHaveLength(1);
    }
  });

  it("is not made while he stays in the talk", async () => {
    await upTo("I'd have to think about that.");
    expect(toCoach.some((m) => m.includes("he has taken his leave"))).toBe(false);
  });
});

describe("waiting for it", () => {
  const session = () => ({ lines: [], roundStart: 1, header: "", preparing: 1000 }) as unknown as Session;
  const save = (kept: object) => db.prepare("INSERT OR REPLACE INTO sessions (id, user_id, grp, state, created_at, updated_at) VALUES ('s', 'u1', 'islam', ?, 0, 0)").run(JSON.stringify(kept));
  const coaching: Prepared = { claim: null, end: { worked: "x" }, lines: 3, found: null };

  it("gives the coaching when its parts are taken, and what the search found when that comes", async () => {
    save({ preparing: 1000 });
    let looks = 0;
    const wait = async () => {
      looks++;
      if (looks === 3) await keepPrepared(env.DB, "s", 1000, coaching).run();
      if (looks === 5) await keepPrepared(env.DB, "s", 1000, { ...coaching, found: [["y"], []] }).run();
    };
    const ready = await takePrepared(env.DB, "s", session(), 2000, wait)!();
    expect(looks).toBeLessThan(5);
    expect(ready).toMatchObject({ end: { worked: "x" }, lines: 3 });
    expect(await ready!.found).toEqual([["y"], []]);
    expect(looks).toBe(5);
  });

  it("ends when the one making it is gone, and at once when a later turn has saved the session or the look fails", async () => {
    save({ preparing: 1000 });
    let waited = 0;
    const wait = async (ms: number) => void (waited += ms);
    expect(await takePrepared(env.DB, "s", session(), 6000, wait)!()).toBeNull();
    expect(waited).toBe(LONGEST_MS - 5000);
    waited = 0;
    save({ preparing: 2000 });
    expect(await takePrepared(env.DB, "s", session(), 6000, wait)!()).toBeNull();
    const broken = { prepare() { throw new Error("no database"); } } as unknown as D1Database;
    expect(await takePrepared(broken, "s", session(), 6000, wait)!()).toBeNull();
    expect(waited).toBe(0);
  });

  it("does not write into a session that a later turn has saved", async () => {
    save({ preparing: 2000, lines: [] });
    await keepPrepared(env.DB, "s", 1000, coaching).run();
    expect(state("s")).toEqual({ preparing: 2000, lines: [] });
  });
});

describe("through the local bridge", () => {
  const { play, base, replies } = useFakeCoach();
  const talk = [
    { role: "user" as const, content: "[Site note, not said by the trainee: the practice begins.]" }, { role: "assistant" as const, content: `<member>${MOMENT}</member>` },
    { role: "user" as const, content: END.worked }, { role: "assistant" as const, content: `<member>${LEAVE}</member>` },
  ];
  beforeEach(() => vi.unstubAllGlobals());

  it("is made aside from the talk, with the parts first and what the search found after", async () => {
    play([[[{ tool: "check_point", input: CHECK }], [{ tool: "end_practice", input: END }]]]);
    const made: Prepared[] = [];
    await makeBridgeModels(base(), "site-made", "islam", () => {}, "practice").prepare!(talk, (coaching) => made.push(coaching));
    expect(made.map((m) => [m.claim?.quote, m.end.worked, m.found])).toEqual([[MOMENT, END.worked, null], [MOMENT, END.worked, []]]);
  }, 20000);

  it("ends his run once his answer to her last words is taken, where the coaching may be made already", async () => {
    play([[[{ tool: "answer_last_words", input: { reply: "I'll read it again." } }], [{ tool: "check_point", input: CHECK }], [{ tool: "end_practice", input: END }]]]);
    let looked = 0;
    const got = await makeBridgeModels(base(), "site-ended", "islam", () => {}, "practice").coach([...talk, { role: "user", content: "Read Mark four again." }], () => {}, true, undefined,
      async () => { looked++; return { claim: null, end: END, lines: 3, found: Promise.resolve([]) }; });
    expect(looked).toBe(1);
    expect(got.text).toMatch(/^<member>I'll read it again\. .*<\/member> Coach here\. /);
    expect(got.practiceEnd?.worked).toBe(END.worked);
    expect(replies().map(([name]) => name)).not.toContain("end_practice");
  }, 20000);
});
