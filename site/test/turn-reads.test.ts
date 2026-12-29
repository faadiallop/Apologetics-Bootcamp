import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/auth";
import { freshCard } from "../src/card";
import worker from "../src/index";
import type { Env } from "../src/index";

// Blueprint #554, T1: a turn's reads are made in one go (C1 to C3), through the Worker's turn endpoint.

const SCHEMA = readFileSync("schema.sql", "utf8");
const WRANGLER = readFileSync("wrangler.jsonc", "utf8");
const LIVE_VARS = Object.fromEntries([...WRANGLER.matchAll(/"([A-Z_]+)": "([^"]*)"/g)].map((m) => [m[1], m[2]]));

const OWNER = "o".repeat(40);
const CODE = "TRAINEE-CODE-0001";
const LOCAL = "http://127.0.0.1:8787";
const NOW = "2026-12-24T15:00:00Z";

// What D1 makes of a value bound to a query, as its local engine was seen to on Dec 29, 2026.
function d1(value: unknown): unknown {
  if (typeof value === "boolean") return Number(value);
  if (Array.isArray(value) && value.every((v) => typeof v === "number")) return new Uint8Array(value as number[]);
  if (typeof value === "object" && value !== null) throw new Error("D1_TYPE_ERROR");
  return value;
}

// Every trip to the database (a query, or a batch of them), and the coach's being asked.
let trips: string[][] = [];
let asked: { messages: { content: string }[]; system: string[]; trips: string[][] }[] = [];
let ending = false;

async function site() {
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  db.prepare("INSERT INTO users (id, name, code_hash, active, created_at) VALUES ('u1', 'Ann', ?, 1, 0)").run(await hashCode(CODE));
  const statement = (sql: string, args: unknown[] = []) => {
    const all = () => ({ results: db.prepare(sql).all(...(args as never[])), meta: { changes: 0 } });
    const run = () => ({ results: [], meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } });
    return {
      sql,
      inBatch: () => (/^\s*(SELECT|WITH)\b/i.test(sql) ? all() : run()),
      bind: (...given: unknown[]): unknown => statement(sql, given.map(d1)),
      first: async () => (trips.push([sql]), db.prepare(sql).get(...(args as never[])) ?? null),
      all: async () => (trips.push([sql]), all()),
      run: async () => (trips.push([sql]), run()),
    };
  };
  const DB = {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: ReturnType<typeof statement>[]) => {
      trips.push(statements.map((s) => s.sql));
      db.exec("BEGIN");
      try {
        const done = statements.map((s) => s.inBatch());
        db.exec("COMMIT");
        return done;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const env = {
    ...LIVE_VARS,
    DB, OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "", COACH_ENGINE: "claude-code", COACH_BRIDGE_URL: "http://bridge.test",
    TURNS_PER_MINUTE: "9999", HEARING: "whisper",
  } as unknown as Env;
  return { db, env };
}

function stubCoach() {
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    const sent = JSON.parse(init.body) as (typeof asked)[number];
    asked.push({ messages: sent.messages ?? [], system: sent.system ?? [], trips: [...trips] });
    if (String(url).endsWith("/find")) return Response.json({ found: [] });
    const done = {
      model: "claude-sonnet-5-5", usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: ending ? "tool_use" : "end_turn",
      content: [{ type: "text", text: "The coach answers." }, ...(ending ? [{ type: "tool_use", id: "s", name: "save_card", input: { card: "THE CARD AS SAVED" } }] : [])],
    };
    return new Response(JSON.stringify({ text: "The coach answers." }) + "\n" + JSON.stringify({ done }) + "\n");
  });
}

const waiting: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext;

type Answer = { status: number; error?: string; reason?: string; session_id?: string };
async function turn(env: Env, body: unknown, as = CODE, url = LOCAL): Promise<Answer> {
  const res = await worker.fetch(
    new Request(url + "/api/turn", { method: "POST", headers: { authorization: "Bearer " + as, "content-type": "application/json" }, body: JSON.stringify(body) }),
    env, ctx,
  );
  if (!(res.headers.get("content-type") ?? "").startsWith("text/event-stream")) return { status: res.status, ...((await res.json()) as object) };
  const events = await res.text();
  await Promise.all(waiting.splice(0));
  return events.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)) as { end?: Answer }).find((e) => e.end)!.end!;
}

const CARD = "THE CARD ON FILE";
const SECOND = { quote: "Jesus slept.", answer: "He took a human body.", line: "Ask him what he means.", worked: "You asked.", next_topic: "jesus-god", next_member: "Academic" };
const state = (more: object = {}) => JSON.stringify({ lines: [{ speaker: "trainee", text: "EARLIER WORDS" }, { speaker: "coach", text: "EARLIER ANSWER" }], roundStart: null, mode: "training", header: "[Site note: HEADER]\n\n", ...more });

type Made = Awaited<ReturnType<typeof site>>;
const HOUR = 3_600_000;
function addSession(db: DatabaseSync, id: string, user: string, more: object = {}, at = Date.now() - 60_000) {
  db.prepare("INSERT INTO sessions (id, user_id, grp, state, turns, cost_micros, created_at, updated_at) VALUES (?, ?, 'islam', ?, 1, 0, ?, ?)").run(id, user, state(more), at, at);
}
function addCard(db: DatabaseSync, user: string) {
  db.prepare("INSERT INTO cards (session_id, user_id, grp, body, fields, saved_at) VALUES ('old', ?, 'islam', ?, ?, ?)")
    .run(user, CARD, JSON.stringify(freshCard("islam", "2026-12-20")), Date.now() - 100_000);
}
function addSitting(db: DatabaseSync, session: string, more: { last?: number; closed?: number | null; day?: string } = {}) {
  const last = more.last ?? Date.now() - 60_000;
  db.prepare("INSERT INTO sittings (user_id, session_id, mode, day, started_at, last_at, turns, cost_micros, closed_at) VALUES ('u1', ?, 'training', ?, ?, ?, 1, 0, ?)")
    .run(session, more.day ?? "2026-12-24", last, last, more.closed ?? null);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  trips = [];
  asked = [];
  ending = false;
  stubCoach();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Each kind of turn: what is on file before it, and what is said.
const KINDS: Record<string, { set: (m: Made, user: string) => void; body: object }> = {
  "a conversation under way": { set: ({ db }, u) => (addSession(db, "s1", u), addSitting(db, "s1")), body: { session_id: "s1", text: "HIS WORDS" } },
  "a new conversation": { set: () => {}, body: { group: "islam", text: "HIS WORDS" } },
  "a new conversation after an earlier one": { set: ({ db }, u) => addSession(db, "s1", u), body: { group: "islam", text: "HIS WORDS" } },
  "a new sitting": { set: ({ db }, u) => (addSession(db, "s1", u, {}, Date.now() - 2 * HOUR), addSitting(db, "s1", { closed: Date.now() - 2 * HOUR })), body: { session_id: "s1", text: "HIS WORDS", new_sitting: true } },
  "a return": { set: ({ db }, u) => (addSession(db, "s1", u, {}, Date.now() - 60_000), addSitting(db, "s1")), body: { session_id: "s1", resume: true } },
  "a return to a session with a newer one": { set: ({ db }, u) => (addSession(db, "s1", u, {}, Date.now() - 2 * HOUR), addSession(db, "s2", u, { first: "s1" }), addSitting(db, "s2")), body: { session_id: "s1", resume: true } },
  "the start of a practice": { set: () => {}, body: { group: "islam", practice: { topic: "any" }, new_sitting: true } },
  "a second try": { set: ({ db }, u) => (addSession(db, "s1", u, { mode: "practice", second: SECOND }), addSitting(db, "s1")), body: { session_id: "s1", text: "HIS TRY" } },
  "a skip": { set: ({ db }, u) => (addSession(db, "s1", u, { mode: "practice", second: SECOND }), addSitting(db, "s1")), body: { session_id: "s1", skip: true } },
};

// The trips made before the coach is asked; where he is not asked (a skip), before the turn's first write.
function tripsBeforeCoach(): number {
  const turnAsked = asked[0];
  if (turnAsked) return turnAsked.trips.length;
  return trips.findIndex((t) => t.some((sql) => /^\s*INSERT INTO (usage|sessions)/.test(sql)));
}

describe("C1: at most two trips to the database before the coach is asked, the sign-in being one", () => {
  for (const [name, kind] of Object.entries(KINDS))
    for (const [who, user, as] of [["a trainee", "u1", CODE], ["the owner", "owner", OWNER]] as const)
      it(`${name}, for ${who}: on the first turn after a deploy, and on a later one`, async () => {
        for (const fresh of [true, false]) {
          const made = await site();
          addCard(made.db, user);
          kind.set(made, user);
          // A turn taken first, so that the instance has made what it makes.
          if (!fresh) await turn(made.env, { group: "buddhism", text: "Hello." }, as);
          vi.advanceTimersByTime(0);
          trips = [];
          asked = [];
          const done = await turn(made.env, kind.body, as);
          expect(done.status).toBe(200);
          expect(tripsBeforeCoach()).toBeGreaterThan(0);
          expect(tripsBeforeCoach()).toBeLessThanOrEqual(2);
        }
      });
});

// Why a turn is refused, in the order the site weighs the reasons. Each sets its own cause on a turn that would go through.
type Turn = { db: DatabaseSync; env: Env; body: Record<string, unknown>; url: string };
const REASONS: [string, (t: Turn) => void, { status: number; reason?: string; error: string }][] = [
  ["nothing said", (t) => (t.body.text = "  "), { status: 400, error: "Say something first." }],
  ["too much said", (t) => (t.body.text = "x".repeat(1501)), { status: 400, error: "Keep a message under 1500 characters." }],
  ["the pause", (t) => t.db.exec("INSERT INTO settings (key, value) VALUES ('kill', '1')"), { status: 503, reason: "paused", error: "Training is paused for now." }],
  ["no key", (t) => (t.url = "https://site.test"), { status: 503, reason: "no key", error: "The site isn't set up yet: it has no key for the coach. Tell the person who runs it." }],
  ["no group chosen", (t) => (delete t.body.session_id, (t.body.group = "")), { status: 400, error: "Choose a group first." }],
  ["trained since in another session", (t) => addSession(t.db, "other", "u1", {}, Date.now() - 1000), { status: 409, reason: "trained-since", error: "You've trained since then somewhere else. Continue from home to carry on from there." }],
  ["a session that is gone", (t) => t.db.exec("UPDATE sessions SET state = '' WHERE id = 's1'"), { status: 410, reason: "expired", error: "That session has ended. Start a new one; your card carries your progress over." }],
  ["no second try to skip", (t) => (t.body.skip = true), { status: 409, reason: "no-try", error: "There is no second try to skip." }],
  ["a spending limit", (t) => t.db.exec("INSERT INTO usage (user_id, session_id, day, at, role, model, cost_micros) VALUES ('u1', 's1', '2026-12-24', 0, 'coach', 'm', 3000000)"), { status: 429, reason: "user-day", error: "You've used today's training allowance. Come back tomorrow; your card is saved." }],
  ["a sitting that has closed", (t) => addSitting(t.db, "s1", { closed: Date.now() - 1000, day: "2026-12-23" }), { status: 409, reason: "sitting-closed", error: "This sitting is done. Start the next one from home; your card is saved." }],
  ["a try that comes too late", (t) => (t.db.prepare("UPDATE sessions SET state = ? WHERE id = 's1'").run(state({ mode: "practice", second: SECOND })), addSitting(t.db, "s1", { last: Date.now() - 2 * HOUR, day: "2026-12-23" })), { status: 409, reason: "try-late", error: "That try came after the sitting had gone quiet for an hour, so it is not counted." }],
  ["no sitting left", (t) => (addSitting(t.db, "a"), addSitting(t.db, "b")), { status: 429, reason: "sittings-day", error: "Today's sittings are used. They open again at 12:00 AM. Your card is saved." }],
];
// The pairs that cannot hold at once: a text is empty or too long, not both; a turn with no session has none to be newer,
// gone, tried or closed; a gone session keeps no second try; and a skip is what makes "nothing said" not apply.
const SESSION = ["trained since in another session", "a session that is gone", "no second try to skip", "a sitting that has closed", "a try that comes too late"];
const APART = [
  ["nothing said", "too much said"],
  ...SESSION.map((s) => ["no group chosen", s]),
  ["a session that is gone", "a try that comes too late"],
  ["no second try to skip", "a try that comes too late"],
  ["nothing said", "no second try to skip"],
];
const apart = (a: string, b: string) => APART.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

async function refusedFor(...names: string[]) {
  const made = await site();
  addSession(made.db, "s1", "u1", {}, Date.now() - 2 * 60_000);
  const t: Turn = { ...made, body: { session_id: "s1", text: "HIS WORDS" }, url: LOCAL };
  // In the order the causes can be laid one on another: a try's state first, so that what follows is not undone by it.
  const laid = ["a try that comes too late", ...REASONS.map(([n]) => n).filter((n) => n !== "a try that comes too late")];
  for (const name of laid) if (names.includes(name)) REASONS.find(([n]) => n === name)![1](t);
  return turn(t.env, t.body, CODE, t.url);
}

describe("C2: he is told what today's site tells him", () => {
  it("lets the turn go through when no reason holds", async () => {
    expect((await refusedFor()).status).toBe(200);
  });
  for (const [name, , want] of REASONS)
    it(`refuses for ${name}`, async () => {
      expect(await refusedFor(name)).toMatchObject(want);
      expect(asked).toHaveLength(0);
    });
  REASONS.forEach(([first, , want], i) => {
    for (const [second] of REASONS.slice(i + 1))
      if (!apart(first, second))
        it(`gives ${first}, not ${second}, where both hold`, async () => {
          const got = await refusedFor(first, second);
          expect(got).toMatchObject(want);
          if (!want.reason) expect(got.reason).toBeUndefined();
        });
  });
  it("tells him a session with no row is not found", async () => {
    const { env } = await site();
    expect(await turn(env, { session_id: "none", text: "Hi." })).toMatchObject({ status: 404, reason: "expired", error: "That session was not found." });
  });
  it("refuses a request of an odd shape as before", async () => {
    const { env } = await site();
    for (const id of [5, true, [], [1, 2]]) expect(await turn(env, { session_id: id, text: "Hi." })).toMatchObject({ status: 404, reason: "expired" });
    await expect(turn(env, { session_id: { a: 1 }, text: "Hi." })).rejects.toThrow();
    await expect(turn(env, { session_id: ["s1"], text: "Hi." })).rejects.toThrow();
    await expect(turn(env, { group: ["islam"], text: "Hi." })).rejects.toThrow();
    await expect(turn(env, { session_id: "s1", text: 5 })).rejects.toThrow();
    expect(await turn(env, { group: 5, text: "Hi." })).toMatchObject({ status: 400, error: "Choose a group first." });
  });
});

describe("C3: the card, the conversation and the site's notes reach the coach and are saved", () => {
  const sent = () => asked[0]!.messages.map((m) => m.content).join("\n");
  const saved = (db: DatabaseSync, id: string) => JSON.parse((db.prepare("SELECT state FROM sessions WHERE id = ?").get(id) as { state: string }).state) as { lines: { text: string }[]; header: string };
  const run = async (name: string) => {
    const made = await site();
    addCard(made.db, "u1");
    KINDS[name]!.set(made, "u1");
    ending = true;
    const done = await turn(made.env, KINDS[name]!.body);
    expect(done.status).toBe(200);
    return { ...made, done };
  };
  const cardSaved = (db: DatabaseSync, id: string) => db.prepare("SELECT body FROM cards WHERE session_id = ?").get(id);
  const said = (db: DatabaseSync, id: string) => saved(db, id).lines.map((l) => l.text).join("\n");

  it("in a conversation under way", async () => {
    const { db } = await run("a conversation under way");
    for (const part of ["HEADER", "EARLIER WORDS", "EARLIER ANSWER", "HIS WORDS"]) expect(sent()).toContain(part);
    expect(said(db, "s1")).toContain("HIS WORDS");
    expect(said(db, "s1")).toContain("The coach answers.");
    expect(cardSaved(db, "s1")).toEqual({ body: "THE CARD AS SAVED" });
  });
  for (const name of ["a new conversation", "a new conversation after an earlier one", "a new sitting"])
    it(`in ${name}`, async () => {
      const { db, done } = await run(name);
      expect(sent()).toContain(CARD);
      expect(sent()).toContain("HIS WORDS");
      if (name !== "a new conversation") expect(sent()).toContain("EARLIER ANSWER");
      expect(said(db, done.session_id!)).toContain("HIS WORDS");
      expect(cardSaved(db, done.session_id!)).toEqual({ body: "THE CARD AS SAVED" });
    });
  for (const [name, id] of [["a return", "s1"], ["a return to a session with a newer one", "s2"]] as const)
    it(`in ${name}`, async () => {
      const { db, done } = await run(name);
      expect(done.session_id).toBe(id);
      expect(sent()).toContain("EARLIER ANSWER");
      expect(sent()).toContain("[Site note");
      expect(said(db, id)).toContain("The coach answers.");
      expect(cardSaved(db, id)).toEqual({ body: "THE CARD AS SAVED" });
    });
  it("at the start of a practice", async () => {
    const { db, done } = await run("the start of a practice");
    expect(sent()).toContain("This is a practice conversation");
    expect(said(db, done.session_id!)).toContain("The coach answers.");
    expect(db.prepare("SELECT mode, turns FROM sittings").all()).toEqual([{ mode: "practice", turns: 0 }]);
  });
  for (const name of ["a second try", "a skip"])
    it(`in ${name}`, async () => {
      const { db } = await run(name);
      expect(said(db, "s1")).toContain(SECOND.line);
      if (name === "a second try") expect(said(db, "s1")).toContain("HIS TRY");
      expect(db.prepare("SELECT closed_at IS NOT NULL AS closed FROM sittings").all()).toEqual([{ closed: 1 }]);
    });
});
