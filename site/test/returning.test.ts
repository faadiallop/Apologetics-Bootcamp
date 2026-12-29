import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/auth";
import { freshCard, mergeCard } from "../src/card";
import { note, SAVED } from "../src/engine";
import worker from "../src/index";
import type { Env } from "../src/index";

// Blueprint 553, T1: each later sitting of training is a saved session of its own, which starts from his card.

const SCHEMA = readFileSync("schema.sql", "utf8");
const WRANGLER = readFileSync("wrangler.jsonc", "utf8");
const LIVE_VARS = Object.fromEntries([...WRANGLER.matchAll(/"([A-Z_]+)": "([^"]*)"/g)].map((m) => [m[1], m[2]]));

const OWNER = "o".repeat(40);
const CODE = "TRAINEE-CODE-0001";
const LOCAL = "http://127.0.0.1:8787";
const UNDER_WAY = "This is a new sitting of a training already under way: go on from what was said, and do not open the training or introduce it again.";
const COUNT = "The website counts his rounds itself";

type Row = Record<string, unknown>;

// Every trip to the database (a query, or a batch of them), with the queries it made.
let trips: { sql: string[] }[] = [];

async function site() {
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  db.prepare("INSERT INTO users (id, name, code_hash, active, created_at) VALUES ('u1', 'Ann', ?, 1, 0)").run(await hashCode(CODE));
  type Statement = { sql: string; run: () => Promise<unknown> };
  const statement = (sql: string, args: unknown[] = []): Record<string, unknown> => {
    const trip = () => trips.push({ sql: [sql] });
    const run = async () => {
      // D1 gives back the rows of a statement in a batch, too.
      const s = db.prepare(sql);
      if (s.columns().length) return { results: s.all(...(args as never[])), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(s.run(...(args as never[])).changes) } };
    };
    return {
      sql,
      inBatch: run,
      bind: (...given: unknown[]) => statement(sql, given),
      first: async () => (trip(), db.prepare(sql).get(...(args as never[])) ?? null),
      all: async () => (trip(), { results: db.prepare(sql).all(...(args as never[])) }),
      run: async () => (trip(), run()),
    };
  };
  const DB = {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: (Statement & { inBatch: () => Promise<unknown> })[]) => {
      trips.push({ sql: statements.map((s) => s.sql) });
      const done = [];
      for (const s of statements) done.push(await s.inBatch());
      return done;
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

type Tool = { name: string; input: Record<string, unknown> };
type Coach = { text?: string; tools?: Tool[]; down?: boolean };
type Asked = { messages: { role: string; content: string }[]; replies: Record<string, string>; trips: { sql: string[] }[] };
let coach: Coach = {};
let asked: Asked[] = [];

function stubCoach() {
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const sent = JSON.parse(init.body) as Asked;
    asked.push({ messages: sent.messages, replies: sent.replies, trips: [...trips] });
    if (coach.down) return new Response("down", { status: 500 });
    const text = coach.text ?? "Coaching.";
    const done = {
      model: "claude-sonnet-5-5",
      usage: { input_tokens: 10, output_tokens: 5 },
      stop_reason: coach.tools?.length ? "tool_use" : "end_turn",
      content: [{ type: "text", text }, ...(coach.tools ?? []).map((t, i) => ({ type: "tool_use", id: "t" + i, name: t.name, input: t.input }))],
    };
    return new Response(JSON.stringify({ text }) + "\n" + JSON.stringify({ done }) + "\n");
  });
}

const waiting: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext;

type Sent = { session_id?: string; group?: string; text?: string; resume?: boolean; again?: boolean; new_sitting?: boolean; practice?: object };
type Ended = { status: number; session_id: string; reason?: string; reply?: string; events: Record<string, unknown>[] };

const call = (env: Env, path: string, init: { method?: string; body?: BodyInit; headers?: Record<string, string> } = {}, as = CODE) =>
  worker.fetch(new Request(LOCAL + path, { ...init, headers: { authorization: "Bearer " + as, "content-type": "application/json", ...init.headers } }), env, ctx);

async function turn(env: Env, sent: Sent, with_: Coach = {}, as = CODE): Promise<Ended> {
  coach = with_;
  trips = [];
  const res = await call(env, "/api/turn", { method: "POST", body: JSON.stringify({ group: "islam", text: "Go on.", ...sent }) }, as);
  if (!(res.headers.get("content-type") ?? "").startsWith("text/event-stream"))
    return { status: res.status, events: [], ...((await res.json()) as object) } as unknown as Ended;
  const body = await res.text();
  await Promise.all(waiting.splice(0));
  const events = body.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)) as Record<string, unknown>);
  return { ...(events.find((e) => e.end)!.end as object), events } as unknown as Ended;
}

const at = (iso: string) => vi.setSystemTime(new Date(iso));
const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);

const first = () => asked.at(-1)!.messages;
const opening = () => first()[0]!.content;

const card = (text: string): Tool => ({ name: "save_card", input: { card: text } });
const progress: Tool = { name: "save_progress", input: { stage: "method", beginner: false, next: "Ask about the Injil." } };
const refusedFields: Tool = { name: "save_progress", input: { stage: "nowhere" } };
const startRound: Tool = { name: "start_round", input: { drill: "gather" } };
const roundPassed: Tool[] = [
  { name: "end_round", input: { how: "goal met" } },
  {
    name: "save_round",
    input: {
      last_round: { date: "2026-12-19", drill: "gather", round_in_drill: 1, counts: [{ id: "gather", hits: 3, chances: 3 }], knowledge: 8, wisdom: 8, character: 8, overall: 8, passed: true, done_well: "Asked well.", to_change: null },
      on_topic: null, passages: [], new_objections: [],
    },
  },
  { name: "save_progress", input: { tactics: [{ id: "gather", status: "drilling", hits: 3, chances: 3, passes_in_row: 1, passes_needed: 2, sets_in_row: null }] } },
];

// A sitting of exchanges: his words "<name> said 1.", "<name> said 2." and the coach's "<name> answered 1." and on.
// with_ gives the tools of an exchange, by its number. The first turn opens it as sent says.
async function sitting(env: Env, name: string, count: number, sent: Sent = {}, with_: Record<number, Tool[]> = {}, as = CODE): Promise<string> {
  let session = sent.session_id;
  for (let i = 1; i <= count; i++) {
    const ended = await turn(env, { ...(i === 1 ? sent : {}), session_id: session, text: `${name} said ${i}.` }, { text: `${name} answered ${i}.`, tools: with_[i] }, as);
    expect(ended.status).toBe(200);
    session = ended.session_id;
  }
  return session!;
}

// The exchanges of earlier sittings that a text holds, in order, as "one 3" for the third of the sitting "one".
const broughtIn = (text: string) => {
  const words = [...text.matchAll(/^Trainee: (\w+) said (\d+)\./gm)].map((m) => `${m[1]} ${m[2]}`);
  const answers = [...text.matchAll(/^Coach: (\w+) answered (\d+)\./gm)].map((m) => `${m[1]} ${m[2]}`);
  expect(words).toEqual(answers);
  return answers;
};
const range = (name: string, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `${name} ${from + i}`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2026-12-19T12:00:00Z");
  asked = [];
  trips = [];
  stubCoach();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// A first sitting of four exchanges, the fields saved and passed round counted in the first, the written card in the third.
const before = (env: Env, as = CODE) =>
  sitting(env, "one", 4, {}, { 1: [startRound], 2: [...roundPassed, progress], 3: [card("THE WRITTEN CARD")] }, as);

const holdsTheSitting = (sessionLeft: string, ended: Ended) => {
  expect(ended.status).toBe(200);
  expect(ended.session_id).not.toBe(sessionLeft);
  expect(first()).toHaveLength(1);
  expect(opening()).toContain("THE WRITTEN CARD");
  expect(opening()).toContain('"next":"Ask about the Injil."');
  expect(opening()).toContain(COUNT);
  expect(opening()).toContain("Gather: 1 of 2 in a row");
  expect(broughtIn(opening())).toEqual(["one 3", "one 4"]);
  expect(opening()).not.toMatch(/one (said|answered) [12]\b/);
};

describe("C1: the first request of a new sitting holds his card, the count and what is brought over", () => {
  it("when he goes on by a tap after a closed sitting", async () => {
    const { env, db } = await site();
    const session = await before(env);
    db.exec("UPDATE sittings SET closed_at = last_at");
    holdsTheSitting(session, await turn(env, { session_id: session, resume: true, new_sitting: true, text: "" }));
  });

  it.each([
    ["taps, more than an hour after his last turn", { resume: true, new_sitting: true, text: "" }, "2026-12-19T13:01:00Z"],
    ["speaks, more than an hour after his last turn", { text: "I am back." }, "2026-12-19T13:01:00Z"],
    ["taps on a later day", { resume: true, new_sitting: true, text: "" }, "2026-12-21T12:00:00Z"],
    ["speaks on a later day", { text: "I am back." }, "2026-12-21T12:00:00Z"],
  ])("when he %s", async (_how, sent, when) => {
    const { env } = await site();
    const session = await before(env);
    at(when);
    holdsTheSitting(session, await turn(env, { session_id: session, ...sent }));
  });

  it("when he starts on a device that holds none of his sessions", async () => {
    const { env } = await site();
    const session = await before(env);
    later(1);
    holdsTheSitting(session, await turn(env, { new_sitting: true, text: "I want to train." }));
  });

  it("when the owner, who has no sittings, comes back after more than an hour", async () => {
    const { env } = await site();
    const session = await before(env, OWNER);
    later(61);
    holdsTheSitting(session, await turn(env, { session_id: session, text: "I am back." }, {}, OWNER));
  });
});

describe("C2: inside a sitting nothing changes, and no turn costs more of the database", () => {
  it("keeps every message of the request before, and goes on in the same session within the hour", async () => {
    const { env } = await site();
    const session = await sitting(env, "one", 3);
    const earlier = first();
    later(59);
    const ended = await turn(env, { session_id: session, resume: true, new_sitting: true, text: "" });
    expect(ended.session_id).toBe(session);
    expect(first().slice(0, earlier.length)).toEqual(earlier);
  });

  const tripsOfTheLast = () => asked.at(-1)!.trips.length;

  // The trips a turn made before the coach was asked, on Dec 24 (the ticket's figures).
  it.each([
    ["a trainee's", CODE, { underWay: 9, newSitting: 7, newConversation: 6, practice: 4 }],
    ["the owner's", OWNER, { underWay: 4, newSitting: 4, newConversation: 4, practice: 2 }],
  ])("makes no more trips before the coach is asked in %s turn than on Dec 24", async (_who, as, most) => {
    const { env } = await site();
    await call(env, "/api/status"); // makes the table of sittings, as the page does as it opens
    await turn(env, { practice: { topic: "any" }, text: "" }, {}, as);
    expect(tripsOfTheLast()).toBeLessThanOrEqual(most.practice);
    later(24 * 60); // a day apart, since a trainee has two sittings a day
    let session = (await turn(env, {}, {}, as)).session_id;
    expect(tripsOfTheLast()).toBeLessThanOrEqual(most.newConversation);
    later(1);
    await turn(env, { session_id: session }, {}, as);
    expect(tripsOfTheLast()).toBeLessThanOrEqual(most.underWay);
    later(24 * 60);
    const newSitting = await turn(env, { session_id: session }, {}, as);
    expect(newSitting.session_id).not.toBe(session);
    expect(tripsOfTheLast()).toBeLessThanOrEqual(most.newSitting);
    session = newSitting.session_id;
    later(24 * 60);
    await turn(env, {}, {}, as);
    expect(tripsOfTheLast()).toBeLessThanOrEqual(most.newConversation);
  });

  it.each([["a trainee's", CODE], ["the owner's", OWNER]])("reads through no saved sessions of others in %s turns", async (_who, as) => {
    const { env, db } = await site();
    const session = await sitting(env, "one", 2, {}, {}, as);
    const sql: string[] = [];
    const collect = () => sql.push(...asked.at(-1)!.trips.flatMap((t) => t.sql));
    collect();
    later(61);
    await turn(env, { session_id: session }, {}, as);
    collect();
    await turn(env, {}, {}, as);
    collect();
    const read = [...new Set(sql)].filter((q) => /\bsessions\b/.test(q) && !/^\s*(CREATE|INSERT)/i.test(q));
    expect(read.length).toBeGreaterThan(0);
    const newer: string[] = [];
    for (const q of read) {
      const params = q.match(/\?\d+/g)?.map((p) => Number(p.slice(1))) ?? [];
      const binds = Array.from({ length: params.length ? Math.max(...params) : (q.match(/\?/g)?.length ?? 0) }, () => "x");
      const plan = db.prepare("EXPLAIN QUERY PLAN " + q).all(...(binds as never[])) as { detail: string }[];
      for (const { detail } of plan) expect(detail, q).not.toMatch(/SCAN (sessions|newer|own|s)\b/);
      newer.push(...plan.map((p) => p.detail).filter((d) => /\bnewer\b/.test(d)));
    }
    // A search by group alone reads every trainee's sessions: the one for a newer session is by his own.
    expect(newer.length).toBeGreaterThan(0);
    for (const detail of newer) expect(detail).toContain("user_id=?");
  });
});

describe("C3: the thirtieth sitting is no larger than the second", () => {
  it("in its first request and its saved session, over thirty sittings of 40 turns", async () => {
    const { env, rows } = await site();
    const sizes: { request: number; saved: number }[] = [];
    let session: string | undefined;
    for (let n = 1; n <= 30; n++) {
      at(new Date(Date.UTC(2026, 10, n, 12)).toISOString());
      const opened = await turn(env, { session_id: session, new_sitting: true, text: "Exchange." }, { tools: n === 1 ? [progress, card("THE WRITTEN CARD")] : [] });
      expect(opened.status).toBe(200);
      session = opened.session_id;
      const request = opening().length;
      for (let i = 2; i <= 40; i++) expect((await turn(env, { session_id: session, text: "Exchange." })).status).toBe(200);
      sizes.push({ request, saved: String(rows("SELECT state FROM sessions WHERE id = ?", session)[0]!.state).length });
    }
    expect(sizes[29]!.request - sizes[1]!.request).toBeLessThanOrEqual(1000);
    expect(sizes[29]!.saved - sizes[1]!.saved).toBeLessThanOrEqual(1000);
  }, 60_000);
});

describe("C4: the opening message says the training is already under way", () => {
  it("says the coach goes on, and neither opens it nor introduces it again", async () => {
    const { env } = await site();
    const session = await before(env);
    later(61);
    await turn(env, { session_id: session });
    expect(opening()).toContain(UNDER_WAY);
  });

  it("says it all with no card yet, speaks of no card, and says what a first save must send", async () => {
    const { env } = await site();
    const session = await sitting(env, "one", 2);
    later(61);
    await turn(env, { session_id: session });
    expect(opening()).toContain(UNDER_WAY);
    expect(opening()).not.toMatch(/card/i);
    expect(opening()).toContain("There are no fields for this group yet, so your first save sends at least stage, beginner and next.");
  });

  it("says a card of fields alone has no written part", async () => {
    const { env } = await site();
    const session = await sitting(env, "one", 2, {}, { 1: [progress] });
    later(61);
    await turn(env, { session_id: session });
    expect(opening()).toContain("His card for this group has no written part.");
  });
});

describe("C5: a round that was under way when he left is over", () => {
  it.each([
    ["by his words", { text: "I am back." }],
    ["by a tap", { resume: true, new_sitting: true, text: "" }],
    ["by Same drill again", { resume: true, again: true, new_sitting: true, text: "" }],
  ])("tells the coach so and its drill, and marks none as running, when he comes back %s", async (_how, sent) => {
    const { env, rows } = await site();
    const session = await sitting(env, "one", 2, {}, { 1: [startRound] });
    later(61);
    const ended = await turn(env, { session_id: session, ...sent });
    expect(ended.session_id).not.toBe(session);
    expect(opening()).toContain("A practice conversation was running when he stopped, and it is over: do not go back into it. Its drill was gather.");
    expect((ended as unknown as { in_round: boolean }).in_round).toBe(false);
    expect(JSON.parse(String(rows("SELECT state FROM sessions WHERE id = ?", ended.session_id)[0]!.state)).roundStart).toBeNull();
  });

  it("says nothing of a round when none was running", async () => {
    const { env } = await site();
    const session = await sitting(env, "one", 2);
    later(61);
    await turn(env, { session_id: session });
    expect(opening()).not.toContain("was running");
  });
});

describe("C6: a note still waiting for the coach goes with the new sitting's first request", () => {
  const next = async (tools: Tool[], stop?: string) => {
    const { env } = await site();
    const session = await sitting(env, "one", 1);
    if (stop) vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ done: { model: "claude-sonnet-5-5", usage: {}, stop_reason: stop, content: [{ type: "text", text: "Cut." }, { type: "tool_use", id: "t", ...tools[0]! }] } }) + "\n"));
    expect((await turn(env, { session_id: session }, { tools })).status).toBe(200);
    stubCoach();
    later(61);
    await turn(env, { session_id: session });
    return opening();
  };

  it("when the fields were refused", async () => {
    expect(await next([refusedFields])).toContain("the fields were invalid");
  });

  it("when a card was cut off", async () => {
    expect(await next([card("Half")], "max_tokens")).toContain("the card you began to save was cut off");
  });

  it("but not the note that his card was saved", async () => {
    expect(await next([card("THE WRITTEN CARD"), progress])).not.toContain("you saved his card");
  });
});

const owner = async (env: Env, path: string) => (await call(env, path, {}, OWNER)).json() as Promise<{ sessions: { id: string; turns: number }[]; lines: { text: string }[] }>;

describe("C7: every word stays saved, in one session each, and the rest works as before", () => {
  it("shows each word once on the owner's page", async () => {
    const { env } = await site();
    let session = await sitting(env, "one", 3);
    later(61);
    session = await sitting(env, "two", 3, { session_id: session });
    const listed = (await owner(env, "/api/admin/sessions?user=u1")).sessions;
    expect(listed).toHaveLength(2);
    const words: string[] = [];
    for (const s of listed) words.push(...(await owner(env, "/api/admin/session?id=" + s.id)).lines.map((l) => l.text));
    expect(words.filter((w) => /said|answered/.test(w)).sort()).toEqual(
      ["one", "two"].flatMap((n) => [1, 2, 3].flatMap((i) => [`${n} answered ${i}.`, `${n} said ${i}.`])).sort(),
    );
  });

  it("lists a trainee's last 500 sessions", async () => {
    const { env, db } = await site();
    const add = db.prepare("INSERT INTO sessions (id, user_id, grp, state, turns, cost_micros, created_at, updated_at) VALUES (?, 'u1', 'islam', '', 1, 0, ?, ?)");
    for (let i = 0; i < 501; i++) add.run("s" + i, i, i);
    const listed = (await owner(env, "/api/admin/sessions?user=u1")).sessions;
    expect(listed).toHaveLength(500);
    expect(listed.map((s) => s.id)).not.toContain("s0");
  });

  it("keeps his card, progress and start date, picks up on another device, and starts a group over", async () => {
    const { env } = await site();
    const session = await before(env);
    at("2026-12-21T12:00:00Z");
    const next = await turn(env, { session_id: session }, { tools: [{ name: "save_progress", input: { next: "Ask about the Tawrat." } }] });
    const cards = (await (await call(env, "/api/cards")).json()) as { groups: { islam: { fields: { next: string; started_at: string }; last_turn_at: number } } };
    expect(cards.groups.islam.fields).toMatchObject({ next: "Ask about the Tawrat.", started_at: "2026-12-19", stage: "method" });
    expect(cards.groups.islam.last_turn_at).toBe(Date.now());
    expect(await (await call(env, "/api/session?id=" + session)).json()).toMatchObject({ id: next.session_id });
    expect((await call(env, "/api/cards/islam", { method: "DELETE" })).status).toBe(204);
    await turn(env, { new_sitting: true });
    expect(opening()).not.toContain("WRITTEN CARD");
    expect(opening()).not.toContain(UNDER_WAY);
  });

  it("counts the new sitting against the new session, and saves nothing when the coach does not answer", async () => {
    const { env, rows } = await site();
    const session = await sitting(env, "one", 2);
    later(61);
    await turn(env, { session_id: session }, { down: true });
    expect(rows("SELECT id FROM sessions")).toHaveLength(1);
    const next = await turn(env, { session_id: session });
    expect(rows("SELECT session_id FROM sittings ORDER BY id")).toEqual([{ session_id: session }, { session_id: next.session_id }]);
  });
});

const hear = (env: Env, session: string) =>
  call(env, "/api/listen", { method: "POST", body: new Uint8Array(32_000), headers: { "x-session": session, "content-type": "application/octet-stream" } });

describe("C8: after the first answer of a new sitting, his words and what is heard go to the new session", () => {
  it("says, before the coach's first word, that the answer comes from another session", async () => {
    const { env } = await site();
    const session = await sitting(env, "one", 2);
    later(61);
    const next = await turn(env, { session_id: session });
    expect(next.events[0]).toEqual({ moved: true });
    const same = await turn(env, { session_id: next.session_id });
    expect(same.events.some((e) => "moved" in e)).toBe(false);
  });

  it.each([["idle for an hour", 61, false], ["closed", 1, true]])(
    "goes on in the new session when the answer never reached the page, after a sitting %s", async (_how, minutes, closed) => {
      const { env, db, rows } = await site();
      const session = await sitting(env, "one", 2);
      if (closed) db.exec("UPDATE sittings SET closed_at = last_at");
      later(minutes);
      const lost = await turn(env, { session_id: session, ...(closed ? { resume: true, new_sitting: true, text: "" } : {}) });

      expect((await hear(env, session)).status).toBe(200);
      expect(rows("SELECT session_id FROM usage WHERE role = 'listen'")).toEqual([{ session_id: lost.session_id }]);
      const spoke = await turn(env, { session_id: session, text: "Are you there?" });
      expect(spoke.status).toBe(200);
      expect(spoke.session_id).toBe(lost.session_id);
      expect(spoke.events[0]).toEqual({ moved: true });
    });

  it("refuses his words for a training begun apart, on a device that held none of his sessions", async () => {
    const { env } = await site();
    const session = await sitting(env, "one", 2);
    later(1);
    await turn(env, { new_sitting: true, text: "I want to train." });
    later(1);
    const refused = await turn(env, { session_id: session });
    expect(refused.status).toBe(409);
    expect(refused.reason).toBe("trained-since");
  });
});

// A session as one saved before this release: its lines alone, with no record of a saved card.
function oldSession(db: DatabaseSync, count: number, id = "old") {
  const lines = Array.from({ length: count }, (_, i) => [
    { speaker: "trainee", text: `old said ${i + 1}.` },
    { speaker: "coach", text: `old answered ${i + 1}.` },
  ]).flat();
  db.prepare("INSERT INTO sessions (id, user_id, grp, state, turns, cost_micros, created_at, updated_at) VALUES (?, 'u1', 'islam', ?, ?, 0, 0, 0)")
    .run(id, JSON.stringify({ header: "", lines, roundStart: null, mode: "training" }), count);
}

describe("C9: a session saved before this release, and a practice conversation", () => {
  it("brings the last twenty exchanges of a session saved before", async () => {
    const { env, db } = await site();
    oldSession(db, 30);
    const ended = await turn(env, { session_id: "old" });
    expect(ended.session_id).not.toBe("old");
    expect(broughtIn(opening())).toEqual(range("old", 11, 30));
  });

  it("sends a practice conversation what it is sent today, after more than an hour too", async () => {
    const { env } = await site();
    const session = (await turn(env, { practice: { topic: "any" }, text: "" }, { text: "Here's Idris. <member>Peace.</member>" })).session_id;
    const earlier = first();
    later(90);
    const ended = await turn(env, { session_id: session, text: "Peace to you." });
    expect(ended.session_id).toBe(session);
    expect(first().slice(0, earlier.length)).toEqual(earlier);
  });
});

describe("C10: the site quotes back only what he said in that turn", () => {
  const quoted = () => asked.at(-1)!.replies.save_card!;

  it("quotes his words in a session's first turn, and nothing of the opening message or a site note", async () => {
    const { env } = await site();
    const session = await before(env);
    at("2026-12-21T12:00:00Z");
    await turn(env, { session_id: session, text: "What did you ask me?" });
    expect(quoted()).toContain('with your answer to his last words: "What did you ask me?"');
    expect(quoted()).not.toMatch(/CARD|Injil|answered|break/);
  });

  it("quotes nothing when he said nothing", async () => {
    const { env } = await site();
    const session = await before(env);
    later(61);
    await turn(env, { session_id: session, resume: true, new_sitting: true, text: "" });
    expect(quoted()).not.toContain("his last words");
  });
});

describe("C11: what is brought over", () => {
  const opens = async (env: Env, session: string) => {
    later(24 * 60);
    const ended = await turn(env, { session_id: session, text: "I am back." });
    expect(ended.status).toBe(200);
    return { session: ended.session_id, brought: broughtIn(opening()) };
  };

  it("is all 8 exchanges when the written card was never saved, though its fields were", async () => {
    const { env } = await site();
    const session = await sitting(env, "one", 8, {}, { 5: [progress] });
    expect((await opens(env, session)).brought).toEqual(range("one", 1, 8));
  });

  it("is the 5th to the 9th when it was saved in the 5th, though the fields sent with it were refused", async () => {
    const { env } = await site();
    const session = await sitting(env, "one", 9, {}, { 5: [card("THE WRITTEN CARD"), refusedFields] });
    expect((await opens(env, session)).brought).toEqual(range("one", 5, 9));
  });

  it("is the last two when it was saved in the last, and then those three more and the one it was saved in", async () => {
    const { env } = await site();
    const session = await sitting(env, "one", 6, {}, { 6: [card("THE WRITTEN CARD")] });
    const second = await opens(env, session);
    expect(second.brought).toEqual(range("one", 5, 6));
    const gone = await sitting(env, "two", 2, { session_id: second.session });
    expect((await opens(env, gone)).brought).toEqual(["one 6", ...range("two", 1, 2)]);
  });

  it("is the last twenty of 30 when it was never saved", async () => {
    const { env } = await site();
    const session = await sitting(env, "one", 30);
    expect((await opens(env, session)).brought).toEqual(range("one", 11, 30));
  });

  it("is all that was said in three short sittings in a row without it", async () => {
    const { env } = await site();
    let session = await sitting(env, "one", 3);
    later(61);
    session = await sitting(env, "two", 3, { session_id: session });
    later(24 * 60);
    session = await sitting(env, "three", 3, { session_id: session });
    const text = (await opens(env, session), opening());
    // Each later sitting's first turn says "<name> said 1.", so all of them are there, and nothing else is.
    expect(broughtIn(text)).toEqual([...range("one", 1, 3), ...range("two", 1, 3), ...range("three", 1, 3)]);
  });
});

describe("C12: nothing brought over holds any part of a site note", () => {
  it("leaves out the notes folded into his lines, the fields of a saved card with their brackets included", async () => {
    const { env } = await site();
    const session = await sitting(env, "one", 4, {}, { 1: [progress, card("THE WRITTEN CARD [with brackets]")] });
    at("2026-12-21T12:00:00Z");
    await turn(env, { session_id: session });
    // The exchanges end where the opening message does, before the note of this turn.
    const brought = opening().slice(opening().indexOf("Trainee: "), opening().indexOf("]\n\n", opening().indexOf("Trainee: ")));
    expect(broughtIn(opening())).toEqual(range("one", 1, 4));
    expect(brought).not.toContain("Site note");
    expect(brought).not.toMatch(/WRITTEN CARD|"stage"|Injil|you saved his card/);
  });
});

// Blueprint 553, T2: after a save the coach is told only what changed.

type Fields = Record<string, unknown>;

// The note the site folds into his next words, and the fields it gives: the one line of it that is an object.
const lastLine = () => first().at(-1)!.content;
const noteFields = (note: string): Fields => {
  const line = note.split("\n").find((l) => l.startsWith("{"));
  return line ? (JSON.parse(line.replace(/\}\]$/, "}")) as Fields) : {};
};

// A sitting's next turn, in which the coach saves with these tools; the fields the site then holds.
async function saving(s: Awaited<ReturnType<typeof site>>, session: string | undefined, tools: Tool[], text = "Go on.") {
  const ended = await turn(s.env, { session_id: session, text }, { tools });
  expect(ended.status).toBe(200);
  const held = s.rows("SELECT fields FROM cards WHERE fields IS NOT NULL ORDER BY saved_at DESC LIMIT 1")[0];
  return { id: ended.session_id, sent: lastLine(), held: held ? (JSON.parse(held.fields as string) as Fields) : {} };
}

const lesson = (id: string) => ({ id, passes_in_row: 0, passes_needed: 1 });
const progressOf = (fields: Fields): Tool => ({ name: "save_progress", input: fields });
const firstSave = [card("Card words one."), progressOf({ stage: "method", beginner: false, next: "Ask about the Injil.", lessons: [lesson("background")] })];

describe("after a save the coach is told only what changed", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-12-19T12:00:00Z");
    trips = [];
    asked = [];
    stubCoach();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("C13: gives each field whose value differs as the site holds it, only the tactics and lessons that differ, and the whole count", async () => {
    const s = await site();
    const one = await saving(s, undefined, firstSave);
    later(1);
    // The same place in other order, a lesson more, and a round passed.
    const two = await saving(s, one.id, [
      startRound,
      ...roundPassed.slice(0, 2),
      progressOf({ ...(roundPassed[2]!.input as Fields), stopped_in: { progress: "not_started", id: null, kind: "none" }, next: "Ask about the Injil.", lessons: [lesson("beliefs")] }),
    ]);
    later(1);
    const three = await saving(s, two.id, []);
    const gather = (two.held.tactics as { id: string }[]).find((t) => t.id === "gather");
    expect(noteFields(three.sent)).toEqual({ last_round: two.held.last_round, tactics: [gather], lessons: [lesson("beliefs")] });
    expect(three.sent).toContain("what changed");
    expect(three.sent).toContain("stands as you were last told it");
    expect(three.sent).toContain(COUNT);
    expect(three.sent).toContain("Gather: 1 of 2 in a row");
    expect(three.sent).not.toContain("Card words one.");
  });

  it("C13: gives the written card only when its words are new to the coach, and after a save that changed nothing says so, with the count", async () => {
    const s = await site();
    const one = await saving(s, undefined, [...firstSave, startRound]);
    later(1);
    const two = await saving(s, one.id, roundPassed);
    later(1);
    const same = [card("Card words one."), progressOf({ next: "Ask about the Injil." })];
    const three = await saving(s, two.id, same);
    later(1);
    const four = await saving(s, three.id, [card("Card words two.")]);
    expect(four.sent).toContain("Nothing in it changed");
    expect(four.sent).toContain("Gather: 1 of 2 in a row");
    expect(four.sent).not.toContain("Card words one.");
    expect(noteFields(four.sent)).toEqual({});
    later(1);
    // New words, whose fields are refused: its note does not give them, so the next save's note must.
    const five = await saving(s, four.id, [card("Card words three."), refusedFields]);
    expect(five.sent).toContain("Card words two.");
    expect(five.sent).not.toContain("Nothing in it changed");
    later(1);
    const six = await saving(s, five.id, [progressOf({ next: "Ask about the Injil." })]);
    expect(six.sent).toContain("the fields were invalid");
    expect(six.sent).not.toContain("Card words three.");
    later(1);
    const seven = await saving(s, six.id, [card("Card words three.")]);
    expect(seven.sent).toContain("Card words three.");
    later(1);
    const eight = await saving(s, seven.id, []);
    expect(eight.sent).not.toContain("Card words three.");
  });

  it("C13: does not give again the words that the message opening the sitting gave", async () => {
    const s = await site();
    const one = await saving(s, undefined, firstSave);
    later(90);
    const two = await turn(s.env, { session_id: one.id, new_sitting: true }, { tools: [card("Card words one.")] });
    expect(two.session_id).not.toBe(one.id);
    expect(opening()).toContain("Card words one.");
    later(1);
    const three = await saving(s, two.session_id, []);
    expect(three.sent).not.toContain("Card words one.");
  });

  // Each note's changes laid over the card: a tactic or lesson replaces the one with its id, any other field is replaced.
  const byId = (list: unknown) => Object.fromEntries(((list as { id: string }[] | undefined) ?? []).map((e) => [e.id, e]));
  const laid = (under: Fields, changes: Fields): Fields => {
    const out: Fields = { ...under, ...changes };
    for (const key of ["tactics", "lessons"]) out[key] = Object.values({ ...byId(under[key]), ...byId(changes[key]) });
    return out;
  };
  const listedById = (fields: Fields) => ({ ...fields, tactics: byId(fields.tactics), lessons: byId(fields.lessons) });

  it("C14: the card the sitting began with, with each note's changes laid over it in turn, is the card the site holds", async () => {
    const s = await site();
    const before = await saving(s, undefined, firstSave);
    later(90);
    const started = await turn(s.env, { session_id: before.id, new_sitting: true }, { tools: [startRound] });
    let shown = JSON.parse(/Its fields, as the website holds them:\n(\{.*\})/.exec(opening())![1]!) as Fields;
    let id = started.session_id, held: Fields = {};
    const saves: Tool[][] = [
      roundPassed,
      [progressOf({ hard_tactics: ["gather", "rescues"], lessons: [lesson("beliefs")] })],
      [card("Card words two."), progressOf({ hard_tactics: ["rescues", "gather"], next: "Ask who sent it." })],
      [],
    ];
    for (const tools of saves) {
      later(1);
      const next = await saving(s, id, tools);
      shown = laid(shown, noteFields(next.sent));
      id = next.id;
      held = next.held;
    }
    later(1);
    shown = laid(shown, noteFields((await saving(s, id, [])).sent));
    expect(held.next).toBe("Ask who sent it.");
    expect(listedById(shown)).toEqual(listedById(held));
  });

  it("C15: holds all the fields when the coach has been given none yet, as at his first save", async () => {
    const s = await site();
    const one = await saving(s, undefined, firstSave);
    expect(opening()).toContain("There are no fields for this group yet");
    later(1);
    const two = await saving(s, one.id, []);
    expect(Object.keys(one.held).length).toBeGreaterThan(15);
    expect(noteFields(two.sent)).toEqual(one.held);
  });

  // measure/evals/says-the-sites-count asks a real coach where he stands. It writes out by hand the note of a save that
  // changed his fields alone.
  it("C13: is told so in the conversation test of the count too, word for word", () => {
    const id = "questions_that_make_the_point";
    const save = (card: Row, round: number, passed: boolean, tactic: object) => mergeCard(card, {
      last_round: {
        date: "2026-12-14", drill: id, round_in_drill: round, counts: [{ id, hits: passed ? 3 : 1, chances: 3 }],
        knowledge: 8, wisdom: 8, character: 8, overall: 8, passed, done_well: "He asked for both premises, then waited.", to_change: null,
      },
      tactics: [{ id, status: "drilling", hits: 5, chances: 9, passes_in_row: 0, passes_needed: 3, sets_in_row: null, ...tactic }],
    });
    let given: Row = freshCard("islam", "2026-12-14");
    [false, true, false, true].forEach((passed, i) => (given = save(given, i + 1, passed, {})));
    // The coach calls it cleared after his fifth round, three in a row; the site counts two.
    const held = save(given, 5, true, { status: "cleared", hits: 7, passes_in_row: 3 });
    const prompt = readFileSync("../measure/evals/says-the-sites-count/prompt.md", "utf8");
    expect(prompt).toContain("\n" + note(SAVED("", held, false, given)).trim() + "\n");
  });
});

// Mends from the review of the branch at 26fffc1 (ticket 555).

describe("C2: the index of sessions is made apart from his turn", () => {
  // A database that undoes a batch as a whole, as D1 does, and can refuse the statement that makes the index.
  async function failing() {
    const made = await site();
    const { db, env } = made;
    const real = env.DB as unknown as { prepare: (sql: string) => Record<string, unknown>; batch: (s: unknown[]) => Promise<unknown> };
    const index = { fails: true, tried: 0, held: Promise.resolve() };
    const refusing = (statement: Record<string, unknown>) => {
      const through = (name: string) => async () => {
        index.tried++;
        await index.held;
        if (index.fails) throw new Error("no index today");
        return (statement[name] as () => Promise<unknown>)();
      };
      return { ...statement, run: through("run"), inBatch: through("inBatch") };
    };
    (env as { DB: unknown }).DB = {
      prepare: (sql: string) => (sql.includes("sessions_newest") ? refusing(real.prepare(sql)) : real.prepare(sql)),
      batch: async (statements: unknown[]) => {
        db.exec("BEGIN");
        try {
          const done = await real.batch(statements);
          db.exec("COMMIT");
          return done;
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      },
    };
    return { ...made, index };
  }

  afterEach(() => vi.restoreAllMocks());

  it("saves the turn when the index can't be made, logs it, and tries again until it is made", async () => {
    const { env, rows, index } = await failing();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const made = () => rows("SELECT name FROM sqlite_master WHERE name = 'sessions_newest'").length;

    const one = await turn(env, {}, { tools: [card("THE WRITTEN CARD")] });
    expect(one.status).toBe(200);
    expect(rows("SELECT id, turns FROM sessions")).toEqual([{ id: one.session_id, turns: 1 }]);
    expect(rows("SELECT session_id FROM cards")).toEqual([{ session_id: one.session_id }]);
    expect(index.tried).toBe(1);
    expect(made()).toBe(0);
    expect(logged.mock.calls.join("\n")).toContain("no index today");

    index.fails = false;
    expect((await turn(env, { session_id: one.session_id })).status).toBe(200);
    expect(index.tried).toBe(2);
    expect(made()).toBe(1);

    expect((await turn(env, { session_id: one.session_id })).status).toBe(200);
    expect(index.tried).toBe(2);
  });

  it("ends his turn before the index is made, and keeps the Worker running until it is", async () => {
    const { env, rows, index } = await failing();
    index.fails = false;
    let letGo = () => {};
    index.held = new Promise<void>((done) => (letGo = done));
    coach = {};
    const res = await call(env, "/api/turn", { method: "POST", body: JSON.stringify({ group: "islam", text: "Go on." }) });
    expect(await res.text()).toContain('{"end":{"status":200');
    let over = false;
    const after = Promise.all(waiting.splice(0)).then(() => (over = true));
    await vi.waitFor(() => expect(index.tried).toBe(1));
    await new Promise((soon) => setTimeout(soon, 20));
    expect(over).toBe(false);
    letGo();
    await after;
    expect(rows("SELECT name FROM sqlite_master WHERE name = 'sessions_newest'")).toHaveLength(1);
  });
});

class FakeSocket {
  binaryType = "blob";
  sent: unknown[] = [];
  private handlers: Record<string, ((e: { data?: unknown }) => void)[]> = {};
  accept() {}
  send(data: unknown) { this.sent.push(data); }
  close() {}
  addEventListener(type: string, handler: (e: { data?: unknown }) => void) { (this.handlers[type] ??= []).push(handler); }
  fire(type: string, data?: unknown) { for (const h of this.handlers[type] ?? []) h({ data }); }
}

// Node's Response has no status 101, which a Worker answers a WebSocket with.
class WorkersResponse extends Response {
  constructor(body?: BodyInit | null, init?: ResponseInit) {
    super(body, init?.status === 101 ? { ...init, status: 200 } : init);
  }
}

// The live hearing, opened as the page opens it: the page's end of the socket, and the hearing model's.
async function live(env: Env, session: string) {
  const model = new FakeSocket();
  let pair: { 0: FakeSocket; 1: FakeSocket } | undefined;
  vi.stubGlobal("WebSocketPair", class { 0 = new FakeSocket(); 1 = new FakeSocket(); constructor() { pair = this; } });
  vi.stubGlobal("Response", WorkersResponse);
  let opened = 0;
  const flux = { ...env, HEARING: "flux", AI: { run: async () => (opened++, { webSocket: model }) } } as unknown as Env;
  await worker.fetch(new Request(LOCAL + "/api/listen-stream", { headers: { upgrade: "websocket" } }), flux, ctx);
  const page = pair![1];
  page.fire("message", JSON.stringify({ token: CODE, session_id: session }));
  const sound = new ArrayBuffer(2560);
  page.fire("message", sound);
  await vi.waitFor(() => expect(page.sent.length + model.sent.length).toBeGreaterThan(0));
  return { page, model, sound, opened: () => opened };
}

describe("C8: a new sitting is gone on in, however it is reached", () => {
  it("goes on in the third sitting with words sent with the second's session, when its first answer never arrived", async () => {
    const { env } = await site();
    const one = await sitting(env, "one", 2);
    later(24 * 60);
    const two = await sitting(env, "two", 2, { session_id: one });
    later(24 * 60);
    const lost = await turn(env, { session_id: two });
    expect(lost.session_id).not.toBe(two);
    const spoke = await turn(env, { session_id: two, text: "Are you there?" });
    expect(spoke.status).toBe(200);
    expect(spoke.session_id).toBe(lost.session_id);
  });

  it("takes his sound on the live hearing opened with a closed sitting's session, after the next has begun", async () => {
    const { env, db, rows } = await site();
    const session = await sitting(env, "one", 2);
    db.exec("UPDATE sittings SET closed_at = last_at");
    later(1);
    const next = await turn(env, { session_id: session, resume: true, new_sitting: true, text: "" });
    const { page, model, sound } = await live(env, session);
    expect(page.sent).toEqual([]);
    expect(model.sent).toEqual([sound]);
    page.fire("close");
    await Promise.all(waiting.splice(0));
    expect(rows("SELECT session_id FROM usage WHERE role = 'listen'")).toEqual([{ session_id: next.session_id }]);
  });
});

describe("C7: the pause works as before", () => {
  it("refuses a turn, the listening route and the live hearing while training is paused", async () => {
    const { env } = await site();
    const session = await sitting(env, "one", 1);
    expect((await call(env, "/api/admin/pause", { method: "POST", body: JSON.stringify({ paused: true }) }, OWNER)).status).toBe(200);
    for (const sent of [{ session_id: session }, {}]) expect(await turn(env, sent)).toMatchObject({ status: 503, reason: "paused" });
    const heard = await hear(env, session);
    expect(heard.status).toBe(503);
    expect(await heard.json()).toMatchObject({ reason: "paused" });
    const { page, opened } = await live(env, session);
    expect(JSON.parse(String(page.sent[0]))).toMatchObject({ type: "refused", reason: "paused" });
    expect(opened()).toBe(0);
  });
});

describe("C9: a practice gone on with after an hour", () => {
  it("is answered then and a minute later, in one sitting more", async () => {
    const { env, rows } = await site();
    const session = (await turn(env, { practice: { topic: "any" }, text: "" }, { text: "Here's Idris. <member>Peace.</member>" })).session_id;
    later(90);
    expect((await turn(env, { session_id: session, text: "Peace to you." })).status).toBe(200);
    later(1);
    expect((await turn(env, { session_id: session, text: "Who is Isa?" })).status).toBe(200);
    expect(rows("SELECT session_id FROM sittings")).toHaveLength(2);
  });
});
