import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/auth";
import worker from "../src/index";
import type { Env } from "../src/index";
import { oneOf } from "./wordings";
import { LONGEST_MS, keepPrepared, markLeave, takePrepared } from "../src/prepared";
import type { Session } from "../src/engine";
import { useFakeCoach } from "./fake-claude-code";
import { coachRequest, makeBridgeModels } from "../src/anthropic";
import type { Prepared } from "../src/ending-parts.mjs";
import { PRACTICE_TOPICS, bankClaims, moreFor } from "../src/practice";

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
// One whose answer is a row's of the bank, so that it is looked for in her lines.
const TRY = "Do we take his word when he says he will be killed?";
const SIGN = "The sign Jesus named was the three days.";
const FROM_ROW = [use("check_point", { ...CHECK, row: 36, row_says: new Map(bankClaims("islam")).get(36), own_answer: "", rests_on: "", answer: SIGN, try_saying: TRY }), use("end_practice", END)];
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
let warmed: { system: object; tools: object; cache_control?: object; stream?: boolean }[] = [];
let hold: Promise<void> | null = null;
// How long the coach takes to answer, by what he is asked last; and what a search finds, by the lines it is given.
let holds: (last: string) => Promise<void> | null = () => null;
let finds: (asked: string) => string = () => "none";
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
    run: async () => {
      // D1 gives back the rows of a statement in a batch, too.
      const s = db.prepare(sql);
      if (s.columns().length) return { results: s.all(...(args as never[])), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(s.run(...(args as never[])).changes) } };
    },
  });
  env = {
    DB: { prepare: (sql: string) => statement(sql), batch: async (all: { run(): Promise<unknown> }[]) => { const done = []; for (const s of all) done.push(await s.run()); return done; } },
    OWNER_TOKEN: "o".repeat(40), ANTHROPIC_API_KEY: "a-key", TURNS_PER_MINUTE: "9999", HEARING: "whisper",
  } as unknown as Env;
  plays = []; toCoach = []; warmed = []; hold = null; holds = () => null; finds = () => "none";
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const sent = JSON.parse(init.body) as { model: string; max_tokens: number; system: object; tools: object; messages: { content: unknown }[] };
    if (sent.max_tokens === 0) {
      warmed.push(sent);
      return Response.json({ id: "m", type: "message", role: "assistant", model: sent.model, content: [], stop_reason: "max_tokens", stop_sequence: null, usage: { input_tokens: 5, output_tokens: 0, cache_creation_input_tokens: 15000, cache_creation: { ephemeral_1h_input_tokens: 15000 } } });
    }
    const last = JSON.stringify(sent.messages.at(-1)?.content);
    if (sent.model.includes("haiku")) return Response.json({ model: sent.model, content: [{ type: "text", text: last.includes("Replies: yes") ? "Replies: yes" : finds(last) }], usage: { input_tokens: 1000, output_tokens: 10 } });
    toCoach.push(last);
    const play = plays.shift() ?? says("Then answer it, please.");
    if (hold && Array.isArray(play) && play.some((b) => b.type === "tool_use")) await hold;
    await holds(last);
    if (play === "down") throw new Error("the coach is down");
    return answered(play);
  });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

type Ended = { status: number; session_id?: string; reply: string; in_round?: boolean; practice_end?: { try_saying?: string }; second_try?: object };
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
    go();
    await Promise.all(waiting.splice(0));
    expect(state(id).prepared).toContain(MOMENT);
  });

  it("is said as soon as it is made when her goodbye comes first, though he was asked again, and once only", async () => {
    let made = () => {}, asked = () => {};
    const making = new Promise<void>((r) => (made = r)), asking = new Promise<void>((r) => (asked = r));
    holds = (last) => (last.includes("he has taken his leave") ? making : last.includes("the website has said his goodbye") ? asking : null);
    const id = await upTo(LEAVE, [PARTS, PARTS], false);
    const last = turn({ session_id: id, text: GOODBYE }, false);
    await new Promise((r) => setTimeout(r, 300));
    made();
    const got = await last;
    expect(got.reply).toContain(ANSWER);
    expect(got.reply.split("Coach here.")).toHaveLength(2);
    // What it did not wait for is waited for once she has it, and is counted.
    const before = costs().usage;
    asked();
    await Promise.all(waiting.splice(0));
    const after = costs();
    expect(after.usage).toBeGreaterThan(before);
    expect(after.session).toBe(after.usage);
    expect(after.sitting).toBe(after.usage);
  });

  it("holds nothing up when it never comes: he is asked after her goodbye as ever", async () => {
    holds = (last) => (last.includes("he has taken his leave") ? new Promise(() => {}) : null);
    const id = await upTo(LEAVE, [PARTS, PARTS], false);
    waiting.splice(0);
    const got = await Promise.race([turn({ session_id: id, text: GOODBYE }), new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
    expect(got?.reply).toContain(ANSWER);
  });

  it("has each call's cost kept as it comes back, though Cloudflare cuts the rest off", async () => {
    holds = (last) => (last.includes("now call end_practice") ? new Promise(() => {}) : null);
    const id = await upTo(LEAVE, [[PARTS[0]], [PARTS[1]]], false);
    waiting.splice(0);
    const before = costs();
    await new Promise((r) => setTimeout(r, 300));
    expect(toCoach.at(-1)).toContain("now call end_practice");
    const after = costs();
    expect(after.usage).toBeGreaterThan(before.usage);
    expect(after.session).toBe(after.usage);
    expect(after.sitting).toBe(after.usage);
    expect(state(id).prepared).toBeUndefined();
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

  // Two reviewers' faults of Dec 24, 2026.
  it("does not say that she left out an answer that her last words give to a line of hers before them", async () => {
    plays = [];
    finds = (asked) => (asked.includes("both of those") && asked.includes("Who can still a storm?") ? "Theirs: Yes, he did, both of those." : "none");
    const id = await upTo(LEAVE, [FROM_ROW]);
    plays = [[use("answer_last_words", { reply: "I'll read it again." })]];
    const got = await turn({ session_id: id, text: "Yes, he did, both of those. Goodbye." });
    expect(got.reply).toContain(SIGN);
    expect(got.reply).not.toMatch(new RegExp(oneOf("left")));
  });

  it("does not tell her to try the very words she has just said", async () => {
    const id = await upTo(LEAVE, [FROM_ROW]);
    plays = [[use("answer_last_words", { reply: "I'll read it again." })]];
    const got = await turn({ session_id: id, text: `${TRY} Goodbye.` });
    expect(got.reply).toMatch(new RegExp(oneOf("left")));
    expect(got.practice_end?.try_saying).toBe("");
    expect(got.second_try).toBeUndefined();
  });

  it("is not lost when he hands over the rest and then speaks as the member, nor when he never gives that answer", async () => {
    const point = "Read Mark four again, where the storm obeys him.";
    for (const then of [says("I'll read it again."), [use("end_practice", END)]]) {
      const id = await upTo(LEAVE);
      toCoach = [];
      plays = [[use("end_practice", END)], then, then, then, then, then];
      const got = await turn({ session_id: id, text: point });
      expect(got.reply).toContain(ANSWER);
      expect(toCoach).toHaveLength(2);
    }
  });

  it("never gives an answer he handed over at his leave as one to her last words", async () => {
    const id = await upTo(LEAVE, [[use("answer_last_words", { reply: "I grant you the storm." }), ...PARTS]]);
    expect((JSON.parse(state(id).prepared!) as Prepared).end.reply_to_them).toBe("");
    plays = [[use("end_practice", END)], []];
    const got = await turn({ session_id: id, text: "Read Mark four again, where the storm obeys him." });
    expect(got.reply).toContain(ANSWER);
    expect(got.reply).not.toContain("I grant you the storm");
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

  // Half of the practices of the release runs of Dec 25, 2026 ended with no leave of his that the site saw.
  it("is made once near the talk's end though he has not taken his leave, and at two leaves after it as ever", async () => {
    const asked = (what: string) => toCoach.filter((m) => m.includes(what)).length;
    const id = await upTo("I'd have to think about that.");
    const goOn = async (line: string) => { plays = [says(line), PARTS]; await turn({ session_id: id, text: "And what of the storm?" }); };
    for (let hers = 5; hers <= 13; hers++) await goOn("I'd have to think about that.");
    expect(asked("the conversation is near its end")).toBe(0);
    await goOn("I'd have to think about that.");
    expect(asked("the conversation is near its end")).toBe(1);
    expect(state(id).prepared).toContain(MOMENT);
    await goOn("I'd have to think about that.");
    expect(asked("the conversation is near its end")).toBe(1);
    await goOn(LEAVE);
    await goOn(LEAVE);
    expect(asked("he has taken his leave")).toBe(2);
    expect(state(id).prepared).toContain(MOMENT);
    toCoach = [];
    expect((await turn({ session_id: id, text: GOODBYE })).reply).toContain(ANSWER);
    expect(toCoach).toEqual([]);
  });

  it("is made when the sitting is winding down, but not on a hint of the coach's", () => {
    const talk = (last: string) => ({ mode: "practice", roundStart: 1, header: "", lines: [{ speaker: "trainee", text: "Begin." }, { speaker: "coach", text: `<member>${MOMENT}</member>` },
      { speaker: "trainee", text: "Why?" }, { speaker: "coach", text: last }] }) as unknown as Session;
    expect(markLeave(talk("<member>I can't say.</member>"), 5, false)).toBe(false);
    expect(markLeave(talk("<member>I can't say.</member>"), 5, true)).toBe(true);
    expect(markLeave(talk("Time out. Coach here. Try asking him why."), 5, true)).toBe(false);
  });

  it("is not made while he stays in the talk", async () => {
    await upTo("I'd have to think about that.");
    expect(toCoach.some((m) => m.includes("he has taken his leave"))).toBe(false);
  });
});

// A practice's coach is given one block more than its member, the trainee's replies (src/materials.ts, Part). Read afresh at
// the first time-out, it would hold up the hint, so it is read while the member's first line is heard.
describe("the coach's materials", () => {
  it("are read into the cache once, when a practice has begun, as the coach will be sent them, and the cost is counted", async () => {
    plays = [[{ type: "text", text: `You are at a stall. Here's Yusuf. <member>${MOMENT}</member>` }]];
    const [topic] = PRACTICE_TOPICS.islam;
    const id = (await turn({ practice: { topic: topic.id, member: "Layperson" }, new_sitting: true })).session_id!;
    const coachs = coachRequest("islam", "practice", "coach", undefined, moreFor("islam", topic, "Layperson"));
    expect(coachs.system).toHaveLength(4);
    expect(warmed).toHaveLength(1);
    expect(warmed[0]).toMatchObject({ system: coachs.system, tools: JSON.parse(JSON.stringify(coachs.tools)) });
    // The cache on the last message would be of words that no later call holds, and a stream is refused with no answer to send.
    expect(warmed[0].cache_control).toBeUndefined();
    expect(warmed[0].stream).toBeFalsy();
    const spent = costs();
    expect(spent.usage).toBeGreaterThanOrEqual(60_000);
    expect(spent.session).toBe(spent.usage);
    expect(spent.sitting).toBe(spent.usage);
    await turn({ session_id: id, text: "Time out." });
    await turn({ session_id: id, text: "Who can still a storm?" });
    expect(warmed).toHaveLength(1);
  });

  it("are not read for the training, and a reading that fails holds nothing up", async () => {
    plays = [[{ type: "text", text: "Welcome." }]];
    await turn({ text: "Hello.", new_sitting: true });
    expect(warmed).toHaveLength(0);
    const said = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => { if (JSON.parse(init.body).max_tokens === 0) throw new Error("no"); return said(url, init); });
    plays = [[{ type: "text", text: `You are at a stall. Here's Yusuf. <member>${MOMENT}</member>` }]];
    expect((await turn({ practice: { topic: "any" }, new_sitting: true })).reply).toContain(MOMENT);
  });
});

describe("waiting for it", () => {
  const session = () => ({ lines: [], roundStart: 1, header: "", preparing: 1000 }) as unknown as Session;
  const save = (kept: object) => db.prepare("INSERT OR REPLACE INTO sessions (id, user_id, grp, state, created_at, updated_at) VALUES ('s', 'u1', 'islam', ?, 0, 0)").run(JSON.stringify(kept));
  const coaching: Prepared = { claim: null, end: { worked: "x" }, found: null };
  /** A clock that moves only as the asking waits. */
  const clockFrom = (at: number, waited: (looks: number) => unknown = () => undefined) => {
    let now = at, looks = 0;
    return { now: () => now, wait: async (ms: number) => { now += ms; await waited(++looks); }, looks: () => looks };
  };

  it("gives the coaching when enough of it is made, and what the search found when that comes", async () => {
    save({ preparing: 1000 });
    const clock = clockFrom(2000, (looks) => looks === 3 ? keepPrepared(env.DB, "s", 1000, coaching).run()
      : looks === 5 ? keepPrepared(env.DB, "s", 1000, { ...coaching, found: [["y"], []] }).run() : undefined);
    const ready = takePrepared(env.DB, "s", session(), clock.now, clock.wait)!;
    expect(await ready(() => true)).toBeNull();
    expect(clock.looks()).toBe(0);
    expect(await ready((made) => Boolean(made))).toEqual(coaching);
    expect(clock.looks()).toBe(3);
    expect((await ready((made) => Boolean(made?.found)))?.found).toEqual([["y"], []]);
    expect(clock.looks()).toBe(5);
  });

  it("reads nothing more when the session it was begun in held it already", async () => {
    const broken = { prepare() { throw new Error("no database"); } } as unknown as D1Database;
    const ready = takePrepared(broken, "s", { ...session(), prepared: JSON.stringify(coaching) })!;
    expect(await ready((made) => Boolean(made))).toEqual(coaching);
    expect(await takePrepared(broken, "s", { ...session(), prepared: "" })!((made) => Boolean(made))).toBeNull();
  });

  it("ends when Cloudflare has cut it off, and at once when a later turn has saved the session or the look fails", async () => {
    save({ preparing: 1000 });
    const clock = clockFrom(6000);
    const parts = (made?: Prepared) => Boolean(made);
    expect(await takePrepared(env.DB, "s", session(), clock.now, clock.wait)!(parts)).toBeNull();
    expect(clock.now()).toBe(1000 + LONGEST_MS);
    save({ preparing: 2000 });
    const later = clockFrom(6000);
    expect(await takePrepared(env.DB, "s", session(), later.now, later.wait)!(parts)).toBeNull();
    const broken = { prepare() { throw new Error("no database"); } } as unknown as D1Database;
    expect(await takePrepared(broken, "s", session(), later.now, later.wait)!(parts)).toBeNull();
    expect(later.looks()).toBe(0);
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

  it("is said once his answer to her last words is taken, and what he goes on to hand over is not said too", async () => {
    play([[[{ tool: "answer_last_words", input: { reply: "I'll read it again." } }], [{ tool: "check_point", input: CHECK }], [{ tool: "end_practice", input: { ...END, worked: "Another line." } }]]]);
    const said: string[] = [];
    const models = makeBridgeModels(base(), "site-ended", "islam", () => {}, "practice");
    const got = await models.coach([...talk, { role: "user", content: "Read Mark four again." }], (t) => said.push(t), true, undefined,
      async () => ({ claim: null, end: END, found: [] }));
    await models.settled!();
    expect(got.text).toMatch(/^<member>I'll read it again\. .*<\/member> Coach here\. /);
    expect(got.practiceEnd?.worked).toBe(END.worked);
    expect(said.join("").trim()).toBe(got.text);
  }, 20000);
});
