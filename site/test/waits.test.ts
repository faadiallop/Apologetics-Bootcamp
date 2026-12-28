import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/auth";
import worker from "../src/index";
import type { Env } from "../src/index";

// How long trainees wait for the coach's first sound is kept for each version of the site (blueprint #553, D5).

const OWNER = "o".repeat(40);
const CODE = "TRAINEE-CODE-0001";
const SITE = "https://site.test";

// What the coach says, as Anthropic streams it.
const answered = (text: string) => {
  const events: [string, object][] = [
    ["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } } }],
    ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
    ["content_block_delta", { index: 0, delta: { type: "text_delta", text } }],
    ["content_block_stop", { index: 0 }],
    ["message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } }],
    ["message_stop", {}],
  ];
  return new Response(events.map(([type, body]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
};
const failing = () => new Response(JSON.stringify({ type: "error", error: { type: "api_error", message: "no" } }), { status: 500, headers: { "content-type": "application/json", "x-should-retry": "false" } });

let db: DatabaseSync;
let env: Env;
let version = "v1";
let coach: () => Response;
// What the database does with a statement on the table that `faulty` names: a fault, or nothing until it lets go.
let fault: "none" | "fails" | "slow" = "none";
const WAITS = /\bwaits_from_last_word\b/;
let faulty = WAITS;
let release: () => void = () => {};
let errors: string[] = [];
let run: string[] = [];

beforeEach(async () => {
  db = new DatabaseSync(":memory:");
  db.exec(readFileSync("schema.sql", "utf8"));
  db.prepare("INSERT INTO users (id, name, code_hash, active, created_at) VALUES ('u1', 'Ann', ?, 1, 0)").run(await hashCode(CODE));
  const let_go = new Promise<void>((resolve) => (release = resolve));
  const gate = async (sql: string) => {
    run.push(sql);
    if (!faulty.test(sql)) return;
    if (fault === "fails") throw new Error("no room for it");
    if (fault === "slow") await let_go;
  };
  type Statement = { sql: string; bind(...a: unknown[]): Statement; first(): Promise<unknown>; all(): Promise<unknown>; run(): Promise<unknown> };
  const statement = (sql: string, args: unknown[] = []): Statement => ({
    sql,
    bind: (...given) => statement(sql, given),
    first: async () => (await gate(sql), db.prepare(sql).get(...(args as never[])) ?? null),
    all: async () => (await gate(sql), { results: db.prepare(sql).all(...(args as never[])) }),
    run: async () => (await gate(sql), { meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
  });
  env = {
    DB: { prepare: (sql: string) => statement(sql), batch: async (all: Statement[]) => { for (const s of all) await s.run(); return []; } },
    OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "a-key", TURNS_PER_MINUTE: "9999", HEARING: "whisper",
    get VERSION() { return { id: version }; },
  } as unknown as Env;
  version = "v1";
  fault = "none";
  faulty = WAITS;
  errors = [];
  run = [];
  coach = () => answered("More.");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T15:00:00Z"));
  vi.stubGlobal("fetch", async () => coach());
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation((line: string) => void errors.push(line));
});
afterEach(async () => {
  release();
  await Promise.all(waiting.splice(0));
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks();
});

const waiting: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext;
const ask = (path: string, as: string | null, body?: object) =>
  worker.fetch(new Request(SITE + path, { method: body ? "POST" : "GET", headers: { ...(as ? { authorization: "Bearer " + as } : {}), "content-type": "application/json" }, body: body && JSON.stringify(body) }), env, ctx);

type Ended = { status: number; session_id: string; reply: string; reason?: string };
// The turn's answer as the page gets it, without waiting for what the site does after it has answered.
async function answer(body: object, as = CODE): Promise<Ended> {
  const res = await ask("/api/turn", as, { group: "islam", ...body });
  const events = await res.text();
  if (!res.headers.get("content-type")!.startsWith("text/event-stream")) return { ...(JSON.parse(events) as Ended), status: res.status };
  return events.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)) as { end?: Ended }).find((e) => e.end)!.end!;
}
async function turn(body: object, as = CODE): Promise<Ended> {
  const end = await answer(body, as);
  await Promise.all(waiting.splice(0));
  return end;
}
const training = (as = CODE) => turn({ text: "I want to train.", new_sitting: true }, as);
const practice = (as = CODE) => turn({ practice: { topic: "any" }, new_sitting: true }, as);
const said = (session: string, wait_ms: unknown, extra: object = {}, as = CODE) => turn({ session_id: session, text: "Go on.", wait_ms, ...extra }, as);
const kept = () => {
  try {
    return (db.prepare("SELECT * FROM waits_from_last_word ORDER BY id").all() as Record<string, unknown>[]).map(({ id: _, ...row }) => row);
  } catch {
    return [];
  }
};

describe("C20: each wait that comes with his next words is kept, with the version and the kind, and nothing else", () => {
  it("keeps a training's and a practice's, the owner's too", async () => {
    const t = await training();
    await said(t.session_id, 3100.4);
    const p = await practice();
    version = "v2";
    await said(p.session_id, 2100);
    const o = await training(OWNER);
    await said(o.session_id, 900, {}, OWNER);
    expect(kept()).toEqual([
      { version: "v1", mode: "training", ms: 3100 },
      { version: "v2", mode: "practice", ms: 2100 },
      { version: "v2", mode: "training", ms: 900 },
    ]);
  });

  it("leaves schema.sql as it is, so that a release deploys by itself", () => {
    expect(readFileSync("schema.sql", "utf8")).not.toMatch(/waits/);
  });

  it("drops what is not a number under ten minutes", async () => {
    const t = await training();
    for (const wait of ["3000", null, -1, 600_000, undefined]) await said(t.session_id, wait);
    expect(kept()).toEqual([]);
  });

  it("drops one that comes with a request that starts a conversation, returns to one or opens a new sitting", async () => {
    await turn({ text: "I want to train.", new_sitting: true, wait_ms: 1000 });
    await turn({ practice: { topic: "any" }, new_sitting: true, wait_ms: 1001 });
    const t = await training(OWNER);
    await turn({ session_id: t.session_id, resume: true, wait_ms: 1002 }, OWNER);
    await turn({ session_id: t.session_id, resume: true, again: true, wait_ms: 1003 }, OWNER);
    // The owner has no sittings: an hour away opens a new session of his training all the same.
    vi.setSystemTime(new Date("2026-12-23T17:00:00Z"));
    await said(t.session_id, 1004, {}, OWNER);
    expect(kept()).toEqual([]);
  });

  it("drops a trainee's where his words open his next sitting", async () => {
    const t = await training();
    vi.setSystemTime(new Date("2026-12-23T17:00:00Z"));
    const end = await said(t.session_id, 1000);
    expect(end.status).toBe(200);
    expect(kept()).toEqual([]);
  });

  it("keeps the one the skip of his second try brings", async () => {
    const p = await practice();
    const state = JSON.parse((db.prepare("SELECT state FROM sessions WHERE id = ?").get(p.session_id) as { state: string }).state) as object;
    const second = { quote: "Then answer it.", answer: "An answer.", line: "Say this.", worked: "You asked.", next_topic: "jesus-god", next_member: "Academic" };
    db.prepare("UPDATE sessions SET state = ? WHERE id = ?").run(JSON.stringify({ ...state, second }), p.session_id);
    expect((await turn({ session_id: p.session_id, skip: true, wait_ms: 1500 })).status).toBe(200);
    expect(kept()).toEqual([{ version: "v1", mode: "practice", ms: 1500 }]);
  });

  it("keeps none that comes with a turn that is refused or fails", async () => {
    const t = await training();
    env.TURNS_PER_MINUTE = "0";
    expect((await said(t.session_id, 1000)).status).toBe(429);
    env.TURNS_PER_MINUTE = "9999";
    coach = failing;
    expect((await said(t.session_id, 1000)).status).toBe(503);
    expect(kept()).toEqual([]);
  });

  it("keeps none of a kind once a version has a thousand of it", async () => {
    const t = await training();
    await said(t.session_id, 1000);
    const insert = db.prepare("INSERT INTO waits_from_last_word (version, mode, ms) VALUES ('v1', 'training', 1000)");
    for (let i = 0; i < 998; i++) insert.run();
    await said(t.session_id, 2000);
    await said(t.session_id, 3000);
    const count = (version: string, mode: string) => kept().filter((r) => r.version === version && r.mode === mode).length;
    expect(count("v1", "training")).toBe(1000);
    expect(kept().filter((r) => r.ms === 3000)).toEqual([]);
    const p = await practice();
    await said(p.session_id, 4000);
    version = "v2";
    await said(t.session_id, 5000);
    expect([count("v1", "practice"), count("v2", "training")]).toEqual([1, 1]);
  });

  it("writes it after the turn is saved, in a step of its own", async () => {
    const t = await training();
    run = [];
    await said(t.session_id, 1000);
    const at = (what: RegExp) => run.findIndex((sql) => what.test(sql));
    expect(at(/INTO waits_from_last_word/)).toBeGreaterThan(at(/INTO sessions/));
    expect(at(/INTO sessions/)).toBeGreaterThan(-1);
  });

  it("changes nothing for him if it cannot be kept, and only logs it", async () => {
    const t = await training();
    fault = "fails";
    const end = await said(t.session_id, 1000);
    expect(end).toMatchObject({ status: 200, reply: "More.", session_id: t.session_id });
    expect((db.prepare("SELECT turns FROM sessions WHERE id = ?").get(t.session_id) as { turns: number }).turns).toBe(2);
    expect(errors.map((l) => JSON.parse(l).event)).toEqual(["wait not kept"]);
    expect(kept()).toEqual([]);
  });

  it("never makes him wait for it", async () => {
    const t = await training();
    fault = "slow";
    const end = await answer({ session_id: t.session_id, text: "Go on.", wait_ms: 1000 });
    expect(end).toMatchObject({ status: 200, reply: "More." });
    expect(kept()).toEqual([]);
    release();
    await Promise.all(waiting.splice(0));
    expect(kept()).toEqual([{ version: "v1", mode: "training", ms: 1000 }]);
  });
});

// Waits already kept, in the order given: so many of a version and kind, 100, 200, 300 ms and on.
async function held(...rows: [version: string, mode: "training" | "practice", count: number, step?: number][]) {
  await ask("/api/admin/waits", OWNER);
  const insert = db.prepare("INSERT INTO waits_from_last_word (version, mode, ms) VALUES (?, ?, ?)");
  for (const [v, mode, count, step = 100] of rows) for (let i = count; i >= 1; i--) insert.run(v, mode, i * step);
}
type Figures = { replies: number; median_ms?: number; p90_ms?: number };
type Both = Record<"training" | "practice", { live: Figures; before: Figures | null }>;
const figures = async () => ((await (await ask("/api/admin/waits", OWNER)).json()) as { waits: Both }).waits;

describe("C21: the owner is given the median wait, the one in ten, and the number of replies", () => {
  it("gives them for the live version and the one before, for each kind apart", async () => {
    version = "v2";
    await held(["v1", "training", 200], ["v1", "practice", 100, 10], ["v2", "training", 100], ["v2", "practice", 101, 20]);
    expect(await figures()).toEqual({
      training: { live: { replies: 100, median_ms: 5050, p90_ms: 9000 }, before: { replies: 200, median_ms: 10050, p90_ms: 18000 } },
      practice: { live: { replies: 101, median_ms: 1020, p90_ms: 1820 }, before: { replies: 100, median_ms: 505, p90_ms: 900 } },
    });
  });

  it("gives only the number under a hundred, and looks past such a version for the one before", async () => {
    version = "v3";
    await held(["v1", "training", 100], ["v2", "training", 99], ["v2", "practice", 100], ["v3", "training", 99]);
    const got = await figures();
    expect(got.training).toEqual({ live: { replies: 99 }, before: { replies: 100, median_ms: 5050, p90_ms: 9000 } });
    expect(got.practice).toEqual({ live: { replies: 0 }, before: { replies: 100, median_ms: 5050, p90_ms: 9000 } });
  });

  it("orders versions by each one's first wait, of either kind", async () => {
    version = "live";
    await held(["a", "practice", 1], ["b", "training", 100, 10], ["a", "training", 100], ["live", "training", 1], ["later", "training", 100, 20]);
    expect((await figures()).training.before).toEqual({ replies: 100, median_ms: 505, p90_ms: 900 });
  });

  it("puts a live version with no wait yet after all the others", async () => {
    version = "v9";
    await held(["v1", "training", 100], ["v2", "training", 100, 10]);
    expect((await figures()).training).toEqual({ live: { replies: 0 }, before: { replies: 100, median_ms: 505, p90_ms: 900 } });
  });

  it("compares none of those kept before the page counted from his last word", async () => {
    db.exec("CREATE TABLE IF NOT EXISTS waits (id INTEGER PRIMARY KEY AUTOINCREMENT, version TEXT NOT NULL, mode TEXT NOT NULL, ms INTEGER NOT NULL)");
    const old = db.prepare("INSERT INTO waits (version, mode, ms) VALUES ('v1', 'training', 1000)");
    for (let i = 0; i < 100; i++) old.run();
    version = "v2";
    await held(["v2", "training", 100]);
    expect((await figures()).training).toEqual({ live: { replies: 100, median_ms: 5050, p90_ms: 9000 }, before: null });
  });

  it("makes the table where no wait was ever kept", async () => {
    expect(await figures()).toEqual({ training: { live: { replies: 0 }, before: null }, practice: { live: { replies: 0 }, before: null } });
    expect(kept()).toEqual([]);
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'waits_from_last_word'").get()).toBeTruthy();
  });

  it("gives them to the owner alone", async () => {
    expect((await ask("/api/admin/waits", CODE)).status).toBe(403);
    expect((await ask("/api/admin/waits", null)).status).toBe(401);
  });
});

// What the release asks after a deploy, with no sign-in.
const check = async () => (await ask("/api/coach-check", null, {})).json() as Promise<Record<string, unknown>>;
const times = (median_ms: number, p90_ms: number) => ({ median_ms, p90_ms });
const later = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));

describe("C22: the site's answer to a release's check holds the same times, and no number of replies", () => {
  it("gives them for the live version and the one before, where there are a hundred replies", async () => {
    version = "v2";
    await held(["v1", "training", 200], ["v1", "practice", 100, 10], ["v2", "training", 100], ["v2", "practice", 99, 20]);
    const got = await check();
    expect(got).toEqual({
      ok: true,
      waits: { live: { training: times(5050, 9000) }, before: { training: times(10050, 18000), practice: times(505, 900) } },
    });
    expect(JSON.stringify(got)).not.toContain("replies");
  });

  it("is the answer about the coach alone where there are no times", async () => {
    await held(["v1", "training", 99]);
    expect(await check()).toEqual({ ok: true });
  });

  it("gives them with the answer that the site has no key", async () => {
    await held(["v1", "training", 100]);
    env.ANTHROPIC_API_KEY = "";
    expect(await check()).toEqual({ ok: false, why: "key", waits: { live: { training: times(5050, 9000) } } });
  });

  it("works them out once a minute at most, however often it is asked", async () => {
    await held(["v1", "training", 100]);
    const first = await check();
    await held(["v1", "training", 100, 500]);
    run = [];
    later(59_000);
    for (let i = 0; i < 3; i++) expect(await check()).toEqual(first);
    expect(run.filter((sql) => /\bwaits_from_last_word\b/.test(sql))).toEqual([]);
    later(1_000);
    expect(await check()).not.toEqual(first);
  });

  it("never gives a release what was kept for the version that went", async () => {
    await held(["v1", "training", 100]);
    await check();
    version = "v2";
    later(1_000);
    expect(await check()).toEqual({ ok: true, waits: { before: { training: times(5050, 9000) } } });
  });

  it("answers about the coach as before where they can't be read", async () => {
    await held(["v1", "training", 100]);
    fault = "fails";
    expect(await check()).toEqual({ ok: true });
  });

  it("answers about the coach where the reading of them never finishes", async () => {
    await held(["v1", "training", 100]);
    fault = "slow";
    expect(await check()).toEqual({ ok: true });
  });

  it("still gives them where the reading of the early starts, asked for beside them, never finishes", async () => {
    await held(["v1", "training", 100]);
    fault = "slow";
    faulty = /\bearly_starts\b/;
    expect(await check()).toEqual({ ok: true, waits: { live: { training: times(5050, 9000) } } });
  });

  it("waits no longer for both than for one", async () => {
    fault = "slow";
    faulty = /\b(waits|early_starts)\b/;
    const began = performance.now();
    expect(await check()).toEqual({ ok: true });
    expect(performance.now() - began).toBeLessThan(4500);
  });
});
