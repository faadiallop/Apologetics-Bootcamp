import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/auth";
import worker from "../src/index";
import type { Env } from "../src/index";
import { CAPS, plan } from "../src/sittings";

// Blueprint #511, T9: one more try at the stalled moment, inside the limits (C25, C28 to C30, C33), through the Worker's
// turn endpoint. The expected words and numbers are the criteria's own.

const OWNER = "o".repeat(40);
const CODE = "TRAINEE-CODE-0001";
const SITE = "https://site.test";
const MOMENT = "Jesus got tired and fell asleep in the boat, so how can he be God?";
const LINE = "Ask him what he means by tired.";
const WRANGLER = readFileSync("wrangler.jsonc", "utf8");
const LIVE_VARS = Object.fromEntries([...WRANGLER.matchAll(/"([A-Z_]+)": "([^"]*)"/g)].map((m) => [m[1], m[2]]));

type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: object };
function answered(blocks: Block[], inputTokens: number) {
  const events: [string, object][] = [["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: inputTokens, output_tokens: 1 } } }]];
  blocks.forEach((b, index) => {
    if (b.type === "text") events.push(["content_block_start", { index, content_block: { type: "text", text: "" } }], ["content_block_delta", { index, delta: { type: "text_delta", text: b.text } }]);
    else events.push(["content_block_start", { index, content_block: { type: "tool_use", id: b.id, name: b.name, input: {} } }], ["content_block_delta", { index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } }]);
    events.push(["content_block_stop", { index }]);
  });
  events.push(["message_delta", { delta: { stop_reason: blocks.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } }], ["message_stop", {}]);
  return new Response(events.map(([type, body]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
}
const use = (name: string, input: object): Block => ({ type: "tool_use", id: "t" + Math.random().toString(36).slice(2), name, input });
const own = {
  claim: MOMENT, row: 0, row_says: "", next_words: "", moved: "", moved_then: "", try_saying: LINE,
  own_answer: "He took on a human body, so he could be tired and still be the one who stills the storm.", rests_on: "John 1:14",
};
// A row of the response bank answers this moment, so a trainee who never gave the answer is told what she left out and is
// given a line to say (islam, row 4).
const BANK_MOMENT = "Your Bible has later additions, like Mark 16:9–20 and John 7:53–8:11.";
const bank = {
  claim: BANK_MOMENT, row: 4, row_says: BANK_MOMENT, next_words: "", moved: "", moved_then: "", try_saying: LINE,
  answer: "We know they're additions because the manuscripts survive. Neither touches the cross or the Son.",
};
const END = use("end_practice", { worked: "What would count as an answer for you?", next_topic: "jesus-god", next_member: "Academic" });
// The member's answer to her last words, and then what the coach hands over.
const HIS = [use("answer_last_words", { reply: "I would need to think about that." })];
const ENDING: Block[] = [use("check_point", own), END];
const BANK_ENDING: Block[] = [use("check_point", bank), END];

let db: DatabaseSync;
let env: Env;
let plays: Block[][];
let usd = 0.005;
let calls: string[];
let search = "none";
let toCoach: string[] = [];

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
    ...LIVE_VARS,
    DB: { prepare: (sql: string) => statement(sql), batch: async (all: { run(): Promise<unknown> }[]) => { const done = []; for (const s of all) done.push(await s.run()); return done; } },
    OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "a-key", TURNS_PER_MINUTE: "9999", HEARING: "whisper",
  } as unknown as Env;
  plays = [];
  calls = [];
  usd = 0.005;
  search = "none";
  toCoach = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T15:00:00Z"));
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const sent = JSON.parse(init.body) as { model: string; max_tokens: number };
    if (sent.max_tokens === 0) return Response.json({ id: "m", type: "message", role: "assistant", model: sent.model, content: [], stop_reason: "max_tokens", stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } });
    calls.push(sent.model);
    if (sent.model.includes("haiku"))
      return Response.json({ id: "m", type: "message", role: "assistant", model: sent.model, content: [{ type: "text", text: search }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 10 } });
    toCoach.push(JSON.stringify((sent as unknown as { messages: { content: unknown }[] }).messages.at(-1)?.content));
    return answered(plays.shift() ?? [{ type: "text", text: "<member>Go on.</member>" }], Math.round((usd * 1_000_000) / 2));
  });
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const waiting: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext;
type Ended = { status: number; session_id?: string; reply: string; reason?: string; sitting_closed?: boolean; second_try?: { finish: string }; practice_end?: { worked: string; try_saying: string; next: unknown }; [k: string]: unknown };
async function turn(as: string, body: object): Promise<Ended> {
  const res = await worker.fetch(new Request(SITE + "/api/turn", { method: "POST", headers: { authorization: "Bearer " + as, "content-type": "application/json" }, body: JSON.stringify({ group: "islam", ...body }) }), env, ctx);
  if (!(res.headers.get("content-type") ?? "").startsWith("text/event-stream")) return { status: res.status, reply: "", ...((await res.json()) as object) };
  const events = await res.text();
  await Promise.all(waiting.splice(0));
  const end = events.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)) as { end?: Ended }).find((e) => e.end)?.end;
  if (!end) throw new Error("the turn sent no end: " + events);
  return end;
}
const said = (n: number) => (n === 0 ? "What would count as an answer for you?" : `Trainee line ${n}.`);
const sitting = () => db.prepare("SELECT * FROM sittings ORDER BY id").all() as { turns: number; cost_micros: number; closed_at: number | null }[];
const usageRows = () => (db.prepare("SELECT COUNT(*) AS n FROM usage").get() as { n: number }).n;

/** A practice begun, then `turns` of his, the last of them the one that ends it with the coach's ending when `ending`. */
async function practice(as: string, turns: number, ending: Block[] | null = ENDING, perTurn = 0.005, endingUsd = perTurn, before: () => void = () => {}, member = MOMENT) {
  usd = perTurn;
  plays = [[{ type: "text", text: `You are at a stall. Here's Yusuf. <member>${member}</member>` }]];
  const begun = await turn(as, { practice: { topic: "any" }, new_sitting: true });
  for (let i = 1; i <= turns; i++) {
    plays = i === turns && ending ? [HIS, ending] : [[{ type: "text", text: "<member>Then answer it, please.</member>" }]];
    if (i === turns) { usd = endingUsd; before(); }
    const last = await turn(as, { session_id: begun.session_id, text: i === turns && ending ? said(0) : said(i) });
    if (i === turns) return { id: begun.session_id!, last };
    expect(last.status).toBe(200);
  }
  return { id: begun.session_id!, last: begun };
}

describe("C25: after the answer, the coach invites one more try, the member says the same line again, and the hearing opens", () => {
  it("ends the ending turn with the invitation and the member's own line, said again, and leaves the sitting open", async () => {
    const { last } = await practice(CODE, 3);
    expect(last.status).toBe(200);
    expect(last.reply).toContain("human body");
    expect(last.reply).toMatch(/once more/i);
    expect(last.reply.indexOf("human body")).toBeLessThan(last.reply.search(/once more/i));
    expect(last.reply.trim().endsWith(`<member>${MOMENT}</member>`)).toBe(true);
    expect(last.reply.lastIndexOf(MOMENT)).toBeGreaterThan(last.reply.search(/once more/i));
    expect(last.sitting_closed).toBe(false);
    expect(last.second_try?.finish).toContain(LINE);
    expect(sitting()[0].closed_at).toBeNull();
  });

  it("makes no call to the coach for the try itself: the website says its words from the parts it holds", async () => {
    const { id } = await practice(CODE, 3);
    calls.length = 0;
    const tried = await turn(CODE, { session_id: id, text: "He is God, and he took a human body." });
    expect(tried.status).toBe(200);
    expect(calls.filter((m) => !m.includes("haiku"))).toEqual([]);
  });
});

// Issue #522: a practice round's copy of the site runs on Claude Code with no key, and its second try was never searched, so
// no round could say "You said".
describe("C26: on the owner's Claude Code the try is searched through the bridge", () => {
  const TRY = "He is God, and he took a human body.";
  async function tried(found: unknown) {
    const { id } = await practice(CODE, 3);
    const asked: { url: string; answer: string; lines: string[] }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      asked.push({ url: String(url), ...(JSON.parse(init.body) as { answer: string; lines: string[] }) });
      return Response.json({ found });
    });
    const local = { ...env, ANTHROPIC_API_KEY: "", COACH_ENGINE: "claude-code", COACH_BRIDGE_URL: "http://bridge.test" } as unknown as Env;
    const res = await worker.fetch(new Request("http://localhost/api/turn", { method: "POST", headers: { authorization: "Bearer " + CODE, "content-type": "application/json" }, body: JSON.stringify({ group: "islam", session_id: id, text: TRY }) }), local, ctx);
    const events = await res.text();
    await Promise.all(waiting.splice(0));
    return { asked, events };
  }

  it("asks the bridge for the coach's answer in the try, and says the trainee's words when both askings find them", async () => {
    const { asked, events } = await tried([["he took a human body"], ["he took a human body"]]);
    expect(asked).toEqual([expect.objectContaining({ url: "http://bridge.test/find", answer: own.own_answer, lines: [`Trainee: ${TRY}`] })]);
    expect(events).toMatch(/[Yy]ou said, \\"/);
    expect(events).toContain("he took a human body");
  });

  it("says nothing of the try when one asking does not find it", async () => {
    const { asked, events } = await tried([["he took a human body"], []]);
    expect(asked).toHaveLength(1);
    expect(events).not.toMatch(/[Yy]ou said, /);
    expect(events).toContain(LINE);
  });
});

describe("C28: after the reply or the skip, the coaching finishes with the next practice, and no further try is taken", () => {
  it("finishes with the next practice after a reply, and closes the trainee's sitting", async () => {
    const { id } = await practice(CODE, 3);
    const tried = await turn(CODE, { session_id: id, text: "He is God, and he took a human body." });
    expect(tried.second_try).toBeUndefined();
    expect(tried.practice_end?.next).toMatchObject({ topic: "jesus-god", member: "Academic" });
    expect(tried.reply).toContain(LINE);
    expect(tried.reply).toMatch(/jesus-god|Is Jesus God/i);
    expect(tried.reply).not.toMatch(/once more/i);
    expect(tried.sitting_closed).toBe(true);
    expect((await turn(CODE, { session_id: id, text: "And again?" })).status).toBe(409);
  });

  it("finishes the same way after a skip", async () => {
    const { id } = await practice(CODE, 3);
    const skipped = await turn(CODE, { session_id: id, skip: true });
    expect(skipped.status).toBe(200);
    expect(skipped.practice_end?.next).toMatchObject({ topic: "jesus-god" });
    expect(skipped.reply).toContain(LINE);
    expect(skipped.reply).not.toMatch(/once more/i);
    expect(skipped.sitting_closed).toBe(true);
  });

  // Review 1 of blueprint #553 (#555, C1): a new sitting must not be opened under a try still waiting for him.
  it.each([["a reply", { text: "He is God, and he took a human body." }], ["a skip", { skip: true }]])("takes the owner's try after more than an hour too: %s", async (_how, sent) => {
    const { id, last } = await practice(OWNER, 3);
    expect(last.second_try).toBeDefined();
    vi.setSystemTime(Date.now() + 61 * 60_000);
    const tried = await turn(OWNER, { session_id: id, ...sent });
    expect(tried.status).toBe(200);
    expect(tried.session_id).toBe(id);
    expect(tried.practice_end?.next).toMatchObject({ topic: "jesus-god" });
    expect(tried.reply).toContain(LINE);
  });

  it("takes no further try from the owner either: his next words are a turn like any other", async () => {
    const { id, last } = await practice(OWNER, 3);
    expect(last.second_try).toBeDefined();
    const tried = await turn(OWNER, { session_id: id, text: "He is God, and he took a human body." });
    expect(tried.practice_end?.next).toMatchObject({ topic: "jesus-god" });
    const before = calls.length;
    plays = [[{ type: "text", text: "Go on, then." }]];
    const after = await turn(OWNER, { session_id: id, text: "One more thing." });
    expect(calls.length).toBeGreaterThan(before);
    expect(after.second_try).toBeUndefined();
    expect(after.practice_end).toBeUndefined();
    expect(after.reply).toContain("Go on, then.");
  });
});

describe("C29: the try adds one turn and its cost to the same sitting, and the sitting closes after it or after a skip", () => {
  it("adds one turn and the search's cost to the one sitting, and closes it", async () => {
    const { id } = await practice(CODE, 3);
    const [before] = sitting();
    expect(sitting()).toHaveLength(1);
    expect(before.turns).toBe(3);
    const spent = usageRows();
    await turn(CODE, { session_id: id, text: "He is God, and he took a human body." });
    const rows = sitting();
    expect(rows).toHaveLength(1);
    expect(rows[0].turns).toBe(4);
    expect(rows[0].cost_micros).toBeGreaterThan(before.cost_micros);
    expect(rows[0].closed_at).not.toBeNull();
    expect(usageRows()).toBeGreaterThan(spent);
  });

  it("counts no turn and no cost for a skip, and closes the sitting", async () => {
    const { id } = await practice(CODE, 3);
    const [before] = sitting();
    const spent = usageRows();
    await turn(CODE, { session_id: id, skip: true });
    const [after] = sitting();
    expect(after.turns).toBe(before.turns);
    expect(after.cost_micros).toBe(before.cost_micros);
    expect(after.closed_at).not.toBeNull();
    expect(usageRows()).toBe(spent);
  });

  it("refuses a try that comes after an hour idle, and counts nothing for it", async () => {
    const { id } = await practice(CODE, 3);
    const [before] = sitting();
    const spent = usageRows();
    calls.length = 0;
    vi.setSystemTime(new Date("2026-12-23T16:01:00Z"));
    const late = await turn(CODE, { session_id: id, text: "He is God, and he took a human body." });
    expect(late.status).toBeGreaterThanOrEqual(400);
    expect(sitting()).toEqual([before]);
    expect(usageRows()).toBe(spent);
    expect(calls).toEqual([]);
  });
});

describe("C30: a trainee's practice never takes more than 25 turns, the second try included", () => {
  it("offers the try at the 24th turn, so that the try is the 25th", async () => {
    const { id, last } = await practice(CODE, 24);
    expect(last.second_try).toBeDefined();
    const tried = await turn(CODE, { session_id: id, text: "He is God, and he took a human body." });
    expect(tried.status).toBe(200);
    expect(sitting()[0].turns).toBe(25);
    expect(sitting()[0].closed_at).not.toBeNull();
  });

  it("offers none, and says nothing of one, when the sitting has no turn left, and gives the answer and a line to say", async () => {
    const { last } = await practice(CODE, 3, BANK_ENDING, 0.005, 0.005, () => db.prepare("UPDATE sittings SET turns = 24").run(), BANK_MOMENT);
    expect(last.status).toBe(200);
    expect(last.second_try).toBeUndefined();
    expect(last.reply).toContain("the manuscripts survive");
    expect(last.reply).toContain(LINE);
    expect(last.reply).not.toMatch(/once more|one more try|second try/i);
    expect(last.reply.trim().endsWith("</member>")).toBe(false);
    expect(last.sitting_closed).toBe(true);
  });

  it("offers none, and says nothing of one, once the sitting has cost $0.70", async () => {
    const { last } = await practice(CODE, 3, BANK_ENDING, 0.1, 0.45, () => {}, BANK_MOMENT);
    expect(last.status).toBe(200);
    expect(last.second_try).toBeUndefined();
    expect(last.reply).toContain("the manuscripts survive");
    expect(last.reply).toContain(LINE);
    expect(last.reply).not.toMatch(/once more|one more try|second try/i);
    expect(last.sitting_closed).toBe(true);
  });
});

describe("C33: in practice the talk's last reply comes at turn 24, the sitting stays open for the try at turn 25, and the coach is told to wind down from turn 14", () => {
  const counts = (turns: number, extra: object = {}) => ({ turns, costMicros: 0, listenMs: 0, inProgress: true, ...extra });

  it("closes a practice's talk at its 24th turn, and not its 23rd", () => {
    expect(plan(counts(23), CAPS.practice).closing).toBe(false);
    expect(plan(counts(24), CAPS.practice).closing).toBe(true);
  });

  it("tells the coach to wind down from the 14th turn of a practice, and not the 13th", () => {
    expect(plan(counts(13), CAPS.practice).windDown).toBe(false);
    expect(plan(counts(14), CAPS.practice).windDown).toBe(true);
  });

  it("leaves training's turns, and the dollar and listening marks of both, as they were", () => {
    expect(plan(counts(34, { inProgress: false }), CAPS.training).windDown).toBe(false);
    expect(plan(counts(35, { inProgress: false }), CAPS.training).windDown).toBe(true);
    expect(plan(counts(44), CAPS.training).closing).toBe(false);
    expect(plan(counts(45), CAPS.training).closing).toBe(true);
    expect(plan(counts(1, { costMicros: 600_000 }), CAPS.practice).windDown).toBe(true);
    expect(plan(counts(1, { costMicros: 479_999 }), CAPS.practice).windDown).toBe(false);
    expect(plan(counts(1, { costMicros: 700_000 }), CAPS.practice).closing).toBe(true);
    expect(plan(counts(1, { listenMs: 12 * 60_000 * 0.81 }), CAPS.practice).windDown).toBe(true);
  });

  it("tells the coach at its 24th turn that its reply is the last, and at its 23rd that it is not", async () => {
    await practice(CODE, 23, null);
    expect(toCoach.at(-1)).not.toMatch(/this reply is the last/);
    plays = [[{ type: "text", text: "<member>Goodbye.</member>" }]];
    const closing = await turn(CODE, { session_id: (db.prepare("SELECT id FROM sessions").get() as { id: string }).id, text: said(24) });
    expect(toCoach.at(-1)).toMatch(/this reply is the last/);
    expect(closing.sitting_closed).toBe(true);
  });

  it("tells the coach to wind down on the 14th turn of a practice, and not the 13th", async () => {
    await practice(CODE, 13, null);
    expect(toCoach.at(-1)).not.toMatch(/near its end/);
    const id = (db.prepare("SELECT id FROM sessions").get() as { id: string }).id;
    await turn(CODE, { session_id: id, text: said(14) });
    expect(toCoach.at(-1)).toMatch(/near its end/);
  });

  it("stays open at the 24th turn when the coach ends the talk there, and takes the try as the 25th", async () => {
    const { id, last } = await practice(CODE, 24);
    expect(last.sitting_closed).toBe(false);
    expect(sitting()[0].turns).toBe(24);
    expect((await turn(CODE, { session_id: id, text: "He is God." })).status).toBe(200);
    expect(sitting()[0].turns).toBe(25);
  });
});

// Issue #522: the live site asks whether the coach's answer is one to the words he quoted, through the Worker's own turn.
describe("an answer to another claim, on the live site", () => {
  const go = (says: string) => practice(CODE, 3, ENDING, 0.005, 0.005, () => { search = says; plays.push([use("check_point", own), END]); });

  it("goes back once, and then the ending goes out without it", async () => {
    const { last } = await go("Replies: no");
    expect(toCoach.at(-1)).toContain("That answer is to another claim");
    expect(last.practice_end?.worked).toBe("What would count as an answer for you?");
    expect(last.reply).toContain(MOMENT);
    expect(last.reply).not.toContain("human body");
    expect(last.second_try).toBeUndefined();
    // Two short calls for each of the two answers, and the money for them is counted.
    expect(calls.filter((m) => m.includes("haiku"))).toHaveLength(4);
    expect(db.prepare("SELECT COUNT(*) AS n FROM usage WHERE model LIKE '%haiku%'").get()).toEqual({ n: 4 });
  });

  it("is said when the check says it is one to his words", async () => {
    const { last } = await go("Replies: yes");
    expect(last.reply).toContain("human body");
    expect(calls.filter((m) => m.includes("haiku"))).toHaveLength(2);
  });
});
