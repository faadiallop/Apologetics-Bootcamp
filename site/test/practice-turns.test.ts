import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/auth";
import { coachRequest } from "../src/anthropic";
import { WIND_DOWN } from "../src/engine";
import worker from "../src/index";
import type { Env } from "../src/index";
import { PRACTICE_TOPICS, moreFor, personas } from "../src/practice";

// Blueprint 344, T2: a practice conversation, through the Worker's turn endpoint.

const HERE = dirname(fileURLToPath(import.meta.url));
const SCHEMA = readFileSync(join(HERE, "..", "schema.sql"), "utf8");
const WRANGLER = readFileSync(join(HERE, "..", "wrangler.jsonc"), "utf8");
const LIVE_VARS = Object.fromEntries([...WRANGLER.matchAll(/"([A-Z_]+)": "([^"]*)"/g)].map((m) => [m[1], m[2]]));

const OWNER = "o".repeat(40);
const CODE = "TRAINEE-CODE-0001";
const LOCAL = "http://127.0.0.1:8787";
const SAVE_TOOLS = ["save_card", "save_progress", "save_round", "save_milestones"];

type Row = Record<string, unknown>;

async function site() {
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  db.prepare("INSERT INTO users (id, name, code_hash, active, created_at) VALUES ('u1', 'Ann', ?, 1, 0)").run(await hashCode(CODE));
  const statement = (sql: string, args: unknown[] = []) => ({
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
  const DB = {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: { run: () => Promise<unknown> }[]) => {
      db.exec("BEGIN");
      try {
        const done = [];
        for (const s of statements) done.push(await s.run());
        db.exec("COMMIT");
        return done;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const AI = { run: async (model: string) => (model.includes("whisper") ? { text: "I'm here." } : { is_complete: true, probability: 0.9 }) };
  const env = {
    ...LIVE_VARS,
    DB, AI, OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "", COACH_ENGINE: "claude-code", COACH_BRIDGE_URL: "http://bridge.test",
    TURNS_PER_MINUTE: "9999", HEARING: "whisper",
  } as unknown as Env;
  const rows = (sql: string, ...args: unknown[]) => db.prepare(sql).all(...(args as never[])) as Row[];
  return { db, env, rows };
}

const TRY = "Which Gospel did the Christians of Muhammad's day have?";
type Tool = { name: string; input: Record<string, unknown> };
type Coach = { text?: string; tools?: Tool[]; usd?: number; first?: Tool[] };
type Asked = { messages: { role: string; content: string }[]; tools: { name: string; input_schema: Record<string, unknown> }[]; system: string[] };
let coach: Coach = {};
let asked: Asked[] = [];

function stubCoach() {
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    asked.push(JSON.parse(init.body));
    const text = coach.text ?? "Go on.";
    const answer = {
      model: "claude-sonnet-5-5",
      usage: { input_tokens: Math.round(((coach.usd ?? 0.005) * 1_000_000) / 2), output_tokens: 0 },
      stop_reason: coach.tools?.length ? "tool_use" : "end_turn",
      content: [
        ...(coach.first ?? []).map((t, i) => ({ type: "tool_use", id: "f" + i, name: t.name, input: t.input })),
        { type: "text", text },
        ...(coach.tools ?? []).map((t, i) => ({ type: "tool_use", id: "t" + i, name: t.name, input: t.input })),
      ],
    };
    // As the local bridge sends an end it took (local/coach-bridge.mjs): the ending, for the website to say.
    const taken = coach.tools?.find((t) => t.name === "end_practice");
    const claim = { at: 0, quote: "The Injil was changed after Jesus was gone.", row: 1, next: "", answer: "The Qur'an sends them to it.", trySaying: TRY };
    const ended = taken && { claim, outcome: "left", end: { ...taken.input } };
    return new Response(JSON.stringify({ text }) + "\n" + JSON.stringify({ done: { ...answer, ...(ended ? { ended } : {}) } }) + "\n");
  });
}

const waiting: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext;

type Sent = { session_id?: string; group?: string; text?: string; new_sitting?: boolean; practice?: { topic?: string; member?: string }; tz?: string };
type Ended = { status: number; session_id?: string; error?: string; reason?: string; sitting_closed?: boolean; practice_end?: unknown; [key: string]: unknown };

async function turn(env: Env, sent: Sent, with_: Coach = {}, as = CODE): Promise<Ended> {
  coach = with_;
  const res = await worker.fetch(
    new Request(LOCAL + "/api/turn", {
      method: "POST",
      headers: { authorization: "Bearer " + as, "content-type": "application/json" },
      body: JSON.stringify({ group: "islam", ...sent }),
    }),
    env,
    ctx,
  );
  if (!(res.headers.get("content-type") ?? "").startsWith("text/event-stream")) return { status: res.status, ...((await res.json()) as object) };
  const events = await res.text();
  await Promise.all(waiting.splice(0));
  const end = events.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)) as { end?: Ended }).find((e) => e.end)?.end;
  if (!end) throw new Error("the turn sent no end: " + events);
  return end;
}

async function status(env: Env) {
  const res = await worker.fetch(new Request(LOCAL + "/api/status", { headers: { authorization: "Bearer " + CODE } }), env, ctx);
  return (await res.json()) as { sittings_left: { today: number; month: number } };
}

const startPractice = (env: Env, practice: Sent["practice"] = {}, with_: Coach = {}) => turn(env, { practice, new_sitting: true }, with_);
const said = (sent: Sent) => ({ text: "Why do you say that?", ...sent });
const lastToCoach = () => asked.at(-1)!.messages.at(-1)!.content;
const allToCoach = () => asked.at(-1)!.messages.map((m) => m.content).join("\n");
const usage = (rows: (sql: string) => Row[]) => rows("SELECT COUNT(*) AS n FROM usage")[0].n as number;
const sittings = (rows: (sql: string) => Row[]) => rows("SELECT COUNT(*) AS n FROM sittings")[0].n as number;

const end = (next_topic = "crucifixion", next_member = "Academic"): Tool => ({
  name: "end_practice",
  input: { worked: "Which Injil do you mean?", next_topic, next_member },
});

// A practice ends after a claim is handed over (src/ending-parts.mjs), so an ending turn calls check_point first.
const checked: Tool = { name: "check_point", input: { claim: "The Injil was changed after Jesus was gone.", row: 1 } };

const at = (iso: string) => vi.setSystemTime(new Date(iso));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2026-12-19T15:00:00Z");
  asked = [];
  stubCoach();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("C11: a practice conversation is one sitting", () => {
  it("counts its start as one sitting", async () => {
    const { env } = await site();
    expect((await status(env)).sittings_left).toEqual({ today: 2, month: 30 });
    const started = await startPractice(env);
    expect(started.status).toBe(200);
    expect(started.sittings_left).toEqual({ today: 1, month: 29 });
    expect((await status(env)).sittings_left).toEqual({ today: 1, month: 29 });
  });

  it("is refused, charging nothing, when the day's sittings are used, as a training sitting is", async () => {
    const { env, rows } = await site();
    expect((await turn(env, { text: "Train me.", new_sitting: true })).status).toBe(200);
    expect((await startPractice(env)).status).toBe(200);
    const spent = usage(rows), calls = asked.length;

    const refused = await startPractice(env, {}, {});
    const training = await turn(env, { text: "Train me.", new_sitting: true, tz: "UTC" });
    expect(refused.status).toBe(429);
    expect(refused.reason).toBe("sittings-day");
    expect({ status: refused.status, reason: refused.reason }).toEqual({ status: training.status, reason: training.reason });
    expect(usage(rows)).toBe(spent);
    expect(asked).toHaveLength(calls);
    expect(sittings(rows)).toBe(2);
  });

  it("closes the sitting when the conversation ends, and refuses another turn in it", async () => {
    const { env } = await site();
    const id = (await startPractice(env, {}, { tools: [{ name: "start_practice", input: {} }] })).session_id!;
    expect((await turn(env, said({ session_id: id }))).sitting_closed).toBe(false);
    // Blueprint #511, C28, C29: the ending offers a second try, so the sitting stays open for it and closes after it.
    expect((await turn(env, said({ session_id: id }), { first: [checked], tools: [end()] })).sitting_closed).toBe(false);
    expect((await turn(env, said({ session_id: id }))).sitting_closed).toBe(true);
    expect((await turn(env, said({ session_id: id }))).status).toBe(409);
  });
});

describe("C13: practice saves nothing to the card", () => {
  it("offers the coach no card-saving tool on any practice turn", async () => {
    const { env } = await site();
    const id = (await startPractice(env)).session_id!;
    await turn(env, said({ session_id: id }));
    await turn(env, said({ session_id: id }), { first: [checked], tools: [end()] });
    expect(asked).toHaveLength(3);
    for (const a of asked) for (const name of SAVE_TOOLS) expect(a.tools.map((t) => t.name)).not.toContain(name);
  });

  it("leaves his card as it was, even when the coach calls a save tool", async () => {
    const { env, rows } = await site();
    const begun = { name: "save_progress", input: { stage: "foundation", beginner: true, next: "The first lesson." } };
    await turn(env, { text: "Train me.", new_sitting: true }, { tools: [begun, { name: "save_card", input: { card: "Boot camp log" } }] });
    const before = rows("SELECT * FROM cards");
    expect(before).toHaveLength(1);

    const id = (await startPractice(env)).session_id!;
    await turn(env, said({ session_id: id }), { tools: [{ name: "save_card", input: { card: "A practice card" } }, { ...begun, input: { ...begun.input, next: "Changed." } }] });
    await turn(env, said({ session_id: id }), { first: [checked], tools: [end()] });

    expect(rows("SELECT * FROM cards")).toEqual(before);
  });
});

describe("C14: a practice start names its group and a topic from its list, or any topic", () => {
  it("starts on a topic from the group's list, and tells the coach its name", async () => {
    const { env } = await site();
    const topic = PRACTICE_TOPICS.islam[2];
    expect((await startPractice(env, { topic: topic.id })).status).toBe(200);
    expect(allToCoach()).toContain(topic.name);
  });

  it("starts on any topic, picking one from the group's list", async () => {
    for (const practice of [{ topic: "any" }, {}]) {
      const { env } = await site();
      expect((await startPractice(env, practice)).status).toBe(200);
      expect(PRACTICE_TOPICS.islam.filter((t) => allToCoach().includes(t.name))).toHaveLength(1);
    }
  });

  it("refuses a topic not on the group's list, charging nothing and starting no sitting", async () => {
    const { env, rows } = await site();
    const refused = await startPractice(env, { topic: "the-trinity" });
    expect(refused.status).toBe(400);
    expect(refused.error).toMatch(/topic/i);
    expect(asked).toHaveLength(0);
    expect(usage(rows)).toBe(0);
    expect(sittings(rows)).toBe(0);
    expect((await turn(env, { group: "atheism", practice: { topic: PRACTICE_TOPICS.islam[0].id }, new_sitting: true })).status).toBe(400);
  });
});

describe("C22: a practice start may name a kind of member", () => {
  // The practice rounds before a release run through the local bridge, so rows that it alone lacked would go unseen there.
  it("gives him, and then the coach, the group's further responses for his topic, at each call through the local bridge", async () => {
    const { env } = await site();
    const [topic] = PRACTICE_TOPICS.islam, more = moreFor("islam", topic, "Layperson");
    const given = (part: "member" | "coach") => coachRequest("islam", "practice", part, undefined, more).system.map((block) => block.text);
    const begun = await startPractice(env, { topic: topic.id, member: "Layperson" }, { text: "Here's Omar. <member>Your book was changed.</member>", tools: [{ name: "start_practice", input: {} }] });
    const calls = asked.length;
    await turn(env, said({ session_id: begun.session_id }), { text: "<member>God knows.</member>" });
    await turn(env, said({ session_id: begun.session_id, text: "Time out." }), { text: "Time out. Coach here." });
    expect(given("member").at(-1)).toContain("group-responses-for-this-conversation.md");
    expect(asked[0].system).toEqual(given("member"));
    expect(asked.slice(calls).map((call) => call.system)).toEqual([given("member"), given("coach")]);
  });

  it("has the coach play the kind named", async () => {
    const { env } = await site();
    expect((await startPractice(env, { topic: "any", member: "Academic" })).status).toBe(200);
    expect(allToCoach()).toContain("Academic");
  });

  it("picks one of the group's members when none is named", async () => {
    const { env } = await site();
    await startPractice(env);
    const kinds = personas("islam");
    expect(kinds.filter((k) => new RegExp(`member you play[^.]*${k.replace(/[()]/g, "\\$&")}`).test(allToCoach()))).toHaveLength(1);
  });

  it("refuses a kind not among the group's personas", async () => {
    const { env, rows } = await site();
    const refused = await startPractice(env, { member: "Sufi mystic" });
    expect(refused.status).toBe(400);
    expect(refused.error).toMatch(/member/i);
    expect(asked).toHaveLength(0);
    expect(sittings(rows)).toBe(0);
  });
});

describe("C21: the closing turn names the next practice, and the reply carries it", () => {
  it("offers only the group's covered topics and its personas for the next practice", async () => {
    const { env } = await site();
    await startPractice(env);
    const tool = asked[0].tools.find((t) => t.name === "end_practice")!;
    const props = tool.input_schema.properties as Record<string, { enum?: string[] }>;
    expect(props.next_topic.enum).toEqual(PRACTICE_TOPICS.islam.map((t) => t.id));
    expect(props.next_member.enum).toEqual(personas("islam"));
  });

  it("carries the next practice's topic and member, with what to show, so the page can start it", async () => {
    const { env } = await site();
    const id = (await startPractice(env)).session_id!;
    const closing = await turn(env, said({ session_id: id }), { first: [checked], text: "Go in peace. Coach here. That question worked.", tools: [end("crucifixion", "Academic")] });
    expect(closing.status).toBe(200);
    expect(closing.practice_end).toEqual({
      worked: "Which Injil do you mean?",
      try_saying: TRY,
      next: { topic: "crucifixion", topic_name: "Was Jesus crucified?", member: "Academic" },
    });
  });

  it("carries no next practice that is not a covered topic and a member of the group", async () => {
    const { env } = await site();
    const id = (await startPractice(env)).session_id!;
    const closing = await turn(env, said({ session_id: id }), { first: [checked], tools: [end("the-trinity", "Academic")] });
    expect((closing.practice_end as { next: unknown }).next).toBeNull();
  });

  it("carries no next practice for a covered topic with a member not of the group", async () => {
    const { env } = await site();
    const id = (await startPractice(env)).session_id!;
    const closing = await turn(env, said({ session_id: id }), { first: [checked], tools: [end("crucifixion", "Sufi mystic")] });
    expect((closing.practice_end as { next: unknown }).next).toBeNull();
  });
});

// Two minutes of his voice through the listening route, the most it hears in one piece.
async function listenFor(env: Env, session: string, minutes: number) {
  for (let i = 0; i < minutes / 2; i++) {
    const res = await worker.fetch(
      new Request(LOCAL + "/api/listen", {
        method: "POST",
        headers: { authorization: "Bearer " + CODE, "content-type": "application/octet-stream", "x-session": session },
        body: new Uint8Array(16_000 * 2 * 120),
      }),
      env,
      ctx,
    );
    expect(res.status).toBe(200);
  }
}

// A practice started, then his turns until he has had this many.
async function practiceOf(env: Env, turns: number, usd = 0.005): Promise<string> {
  const id = (await startPractice(env, {}, { tools: [{ name: "start_practice", input: {} }], usd })).session_id!;
  for (let i = 0; i < turns; i++) {
    const ended = await turn(env, said({ session_id: id }), { usd });
    expect(ended.status).toBe(200);
    expect(ended.sitting_closed).toBe(false);
  }
  return id;
}

describe("C19: a practice conversation's caps", () => {
  // Blueprint #511, C33: the talk winds down one turn sooner in practice, so the 25th turn is left for the second try.
  it("carries the note to close on his 14th turn, and not on his 13th", async () => {
    const { env } = await site();
    const id = await practiceOf(env, 12);
    await turn(env, said({ session_id: id }));
    expect(lastToCoach()).not.toContain(WIND_DOWN);
    await turn(env, said({ session_id: id }));
    expect(lastToCoach()).toContain(WIND_DOWN);
  });

  it("carries it once the conversation's cost passes four fifths of $0.60", async () => {
    const { env } = await site();
    const id = await practiceOf(env, 2, 0.15);
    await turn(env, said({ session_id: id }), { usd: 0.15 });
    expect(lastToCoach()).not.toContain(WIND_DOWN);
    await turn(env, said({ session_id: id }), { usd: 0.05 });
    expect(lastToCoach()).toContain(WIND_DOWN);
  });

  it("carries it once his listening passes four fifths of 12 minutes", async () => {
    const { env } = await site();
    const id = await practiceOf(env, 1);
    await listenFor(env, id, 8);
    await turn(env, said({ session_id: id }));
    expect(lastToCoach()).not.toContain(WIND_DOWN);
    await listenFor(env, id, 2);
    await turn(env, said({ session_id: id }));
    expect(lastToCoach()).toContain(WIND_DOWN);
  });

  it("runs on past 20 turns until the member has left and the coaching is given", async () => {
    const { env } = await site();
    const id = await practiceOf(env, 22);
    // The ending offers a second try (blueprint #511, C28, C29): the sitting stays open for it, and the try closes it.
    expect((await turn(env, said({ session_id: id }), { first: [checked], tools: [end()] })).sitting_closed).toBe(false);
    expect((await turn(env, said({ session_id: id }))).sitting_closed).toBe(true);
  });

  it("allows one closing reply at 24 turns, then refuses further turns", async () => {
    const { env } = await site();
    const id = await practiceOf(env, 23);
    const closing = await turn(env, said({ session_id: id }));
    expect(closing.status).toBe(200);
    expect(closing.sitting_closed).toBe(true);
    expect(lastToCoach()).toMatch(/this reply is the last/);
    expect((await turn(env, said({ session_id: id }))).status).toBe(409);
  });

  it("allows one closing reply at $0.70, then refuses further turns", async () => {
    const { env } = await site();
    const id = await practiceOf(env, 2, 0.2);
    expect((await turn(env, said({ session_id: id }), { usd: 0.1 })).sitting_closed).toBe(false);
    const closing = await turn(env, said({ session_id: id }), { usd: 0.01 });
    expect(closing.sitting_closed).toBe(true);
    expect((await turn(env, said({ session_id: id }))).status).toBe(409);
  });
});

describe("C39: a practice conversation leaves the group's training as it was", () => {
  it("leaves the group's last-trained time and its training session unchanged on the cards endpoint", async () => {
    const { env, rows } = await site();
    const begun = { name: "save_progress", input: { stage: "foundation", beginner: true, next: "The first lesson." } };
    const training = (await turn(env, { text: "Train me.", new_sitting: true }, { tools: [begun] })).session_id!;
    const cards = async () => {
      const res = await worker.fetch(new Request(LOCAL + "/api/cards", { headers: { authorization: "Bearer " + CODE } }), env, ctx);
      return ((await res.json()) as { groups: Record<string, { last_turn_at: number; saved_at: number } | null> }).groups.islam;
    };
    const before = await cards();
    const session = rows("SELECT * FROM sessions WHERE id = ?", training);
    expect(before?.last_turn_at).toBe(Date.parse("2026-12-19T15:00:00Z"));

    at("2026-12-19T16:00:00Z");
    const id = (await startPractice(env)).session_id!;
    await turn(env, said({ session_id: id }));
    await turn(env, said({ session_id: id }), { first: [checked], tools: [end()] });

    expect(await cards()).toEqual(before);
    expect(rows("SELECT * FROM sessions WHERE id = ?", training)).toEqual(session);
  });
});

describe("C25 (#347): the status endpoint gives home each group's practice topics", () => {
  it("lists every group's topics, by id and name, in the one list's order", async () => {
    const { env } = await site();
    const res = await worker.fetch(new Request(LOCAL + "/api/status", { headers: { authorization: "Bearer " + CODE } }), env, ctx);
    const given = ((await res.json()) as { practice_topics?: Record<string, { id: string; name: string }[]> }).practice_topics;
    expect(given).toEqual(Object.fromEntries(Object.entries(PRACTICE_TOPICS).map(([g, list]) => [g, list.map((t) => ({ id: t.id, name: t.name }))])));
  });
});
