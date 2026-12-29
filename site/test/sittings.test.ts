import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/auth";
import worker from "../src/index";
import type { Env } from "../src/index";

// Blueprint 344, T1: training counted in sittings, with hard caps.

const HERE = dirname(fileURLToPath(import.meta.url));
const SCHEMA = readFileSync(join(HERE, "..", "schema.sql"), "utf8");
const WRANGLER = readFileSync(join(HERE, "..", "wrangler.jsonc"), "utf8");
const LIVE_VARS = Object.fromEntries([...WRANGLER.matchAll(/"([A-Z_]+)": "([^"]*)"/g)].map((m) => [m[1], m[2]]));

const OWNER = "o".repeat(40);
const CODE = "TRAINEE-CODE-0001";
const LOCAL = "http://127.0.0.1:8787";

type Row = Record<string, unknown>;

async function site(opts: { withoutSittings?: boolean } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  if (opts.withoutSittings) db.exec("DROP TABLE IF EXISTS sittings");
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
    exec: async (sql: string) => { db.exec(sql); return { count: 1, duration: 0 }; },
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

type Tool = { name: string; input: Record<string, unknown> };
type Coach = { text?: string; tools?: Tool[]; usd?: number };
let coach: Coach = {};
let told: string[] = [];

// The coach, as the model answers: its words, then the tools it calls, at the price asked for.
function stubCoach() {
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    told.push(JSON.stringify(JSON.parse(init.body).messages));
    const text = coach.text ?? "Coaching.";
    const answer = {
      model: "claude-sonnet-5-5",
      // Sonnet's input is priced at 2 micro-dollars a token, so this many tokens cost the dollars asked for.
      usage: { input_tokens: Math.round(((coach.usd ?? 0.005) * 1_000_000) / 2), output_tokens: 0 },
      stop_reason: coach.tools?.length ? "tool_use" : "end_turn",
      content: [{ type: "text", text }, ...(coach.tools ?? []).map((t, i) => ({ type: "tool_use", id: "t" + i, name: t.name, input: t.input }))],
    };
    return new Response(JSON.stringify({ text }) + "\n" + JSON.stringify({ done: answer }) + "\n");
  });
}

const waiting: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext;

type Sent = { session_id?: string; group?: string; text?: string; resume?: boolean; again?: boolean; new_sitting?: boolean; tz?: string };
type Ended = { status: number; session_id?: string; error?: string; reason?: string; opens_at?: number; sitting_closed?: boolean; warning?: unknown; sittings_left?: { today: number; month: number } | null; [key: string]: unknown };

async function turn(env: Env, sent: Sent, as = CODE, with_: Coach = {}): Promise<Ended> {
  coach = with_;
  const res = await worker.fetch(
    new Request(LOCAL + "/api/turn", {
      method: "POST",
      headers: { authorization: "Bearer " + as, "content-type": "application/json" },
      body: JSON.stringify({ group: "islam", text: "Go on.", ...sent }),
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

const at = (iso: string) => vi.setSystemTime(new Date(iso));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2026-12-19T15:00:00Z");
  told = [];
  stubCoach();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("C31: the sittings table is made on first use, and by schema.sql", () => {
  it("makes the table on the first turn against a database from today's schema, and the turn succeeds", async () => {
    const { env, rows } = await site({ withoutSittings: true });
    expect(rows("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sittings'")).toEqual([]);
    const ended = await turn(env, {});
    expect(ended.status).toBe(200);
    expect(rows("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sittings'")).toHaveLength(1);
    expect(rows("SELECT * FROM sittings")).toHaveLength(1);
  });

  it("has schema.sql make the same table for a new database", async () => {
    const made = await site({ withoutSittings: true });
    await turn(made.env, {});
    const fromSchema = await site();
    const shape = (r: typeof made.rows) => r("PRAGMA table_info(sittings)").map((c) => [c.name, c.type, c.notnull, c.pk]);
    expect(shape(fromSchema.rows).length).toBeGreaterThan(0);
    expect(shape(fromSchema.rows)).toEqual(shape(made.rows));
  });
});

const usage = (rows: (sql: string) => Row[]) => rows("SELECT COUNT(*) AS n FROM usage")[0].n as number;
const sittings = (rows: (sql: string) => Row[]) => rows("SELECT COUNT(*) AS n FROM sittings")[0].n as number;

describe("C1: a third sitting in a day is refused", () => {
  it("refuses it with today's reason and the local time they open, and charges nothing", async () => {
    const { env, rows } = await site();
    expect((await turn(env, { new_sitting: true })).status).toBe(200);
    expect((await turn(env, { new_sitting: true })).status).toBe(200);
    const spentBefore = usage(rows);

    const third = await turn(env, { new_sitting: true, tz: "America/New_York" });

    expect(third.status).toBe(429);
    expect(third.error).toMatch(/today's sittings are used/i);
    // 00:00 UTC on Dec 20 is 7:00 PM in New York.
    expect(third.error).toMatch(/7:00 PM/);
    expect(usage(rows)).toBe(spentBefore);
    expect(sittings(rows)).toBe(2);
    expect(told).toHaveLength(2);
  });
});

describe("C34: sittings count on the UTC day, and open again at its midnight", () => {
  it("counts sittings before and after 00:00 UTC on different days, and names that midnight as the opening", async () => {
    const { env } = await site();
    at("2026-12-19T23:50:00Z");
    expect((await turn(env, { new_sitting: true })).status).toBe(200);
    expect((await turn(env, { new_sitting: true })).status).toBe(200);
    at("2026-12-19T23:59:30Z");
    const refused = await turn(env, { new_sitting: true, tz: "UTC" });
    expect(refused.status).toBe(429);
    expect(refused.opens_at).toBe(Date.UTC(2026, 11, 20));
    expect(refused.error).toMatch(/12:00 AM/);

    at("2026-12-20T00:00:30Z");
    expect((await turn(env, { new_sitting: true })).status).toBe(200);
    expect((await turn(env, { new_sitting: true })).status).toBe(200);
  });
});

describe("C2: the month's thirty sittings", () => {
  it("refuses a new sitting with the month's reason and when it opens, though the day has sittings left", async () => {
    const { env } = await site();
    for (let d = 1; d <= 15; d++) {
      at(`2026-12-${String(d).padStart(2, "0")}T12:00:00Z`);
      expect((await turn(env, { new_sitting: true })).status).toBe(200);
      expect((await turn(env, { new_sitting: true })).status).toBe(200);
    }
    at("2026-12-16T12:00:00Z");
    const refused = await turn(env, { new_sitting: true, tz: "UTC" });
    expect(refused.status).toBe(429);
    expect(refused.reason).toBe("sittings-month");
    expect(refused.error).toMatch(/this month's sittings are used/i);
    expect(refused.error).toMatch(/January 1/);
    expect(refused.opens_at).toBe(Date.UTC(2027, 0, 1));
  });
});

async function status(env: Env, as = CODE) {
  const res = await worker.fetch(new Request(LOCAL + "/api/status", { headers: { authorization: "Bearer " + as } }), env, ctx);
  return (await res.json()) as { sittings_left?: { today: number; month: number } | null; sittings_a_day?: number };
}

describe("C3: the status endpoint reports the sittings left", () => {
  it("reports the sittings left today and this month", async () => {
    const { env } = await site();
    expect((await status(env)).sittings_left).toEqual({ today: 2, month: 30 });
    await turn(env, { new_sitting: true });
    const after = await status(env);
    expect(after.sittings_left).toEqual({ today: 1, month: 29 });
    expect(after.sittings_a_day).toBe(2);
  });
});

describe("C38: the owner has no sittings", () => {
  it("never refuses his turns for sittings, never closes a sitting of his, and reports none for him", async () => {
    const { env, rows } = await site();
    for (let i = 0; i < 3; i++) expect((await turn(env, { new_sitting: true }, OWNER)).status).toBe(200);
    let session = (await turn(env, {}, OWNER)).session_id;
    for (let i = 0; i < 50; i++) {
      const ended = await turn(env, { session_id: session }, OWNER, { usd: 0.05 });
      expect(ended.status).toBe(200);
      expect(ended.sitting_closed).toBeFalsy();
      session = ended.session_id;
    }
    expect(sittings(rows)).toBe(0);
    expect((await status(env, OWNER)).sittings_left).toBeNull();
  });
});

describe("C9: a sitting left idle for an hour closes", () => {
  it("keeps a turn within the hour in the same sitting, and starts a new one, counted, for a turn after it", async () => {
    const { env } = await site();
    at("2026-12-19T15:00:00Z");
    const session = (await turn(env, { new_sitting: true })).session_id;
    at("2026-12-19T15:59:00Z");
    expect((await turn(env, { session_id: session })).status).toBe(200);
    expect((await status(env)).sittings_left?.today).toBe(1);

    at("2026-12-19T17:00:01Z");
    expect((await turn(env, { session_id: session })).status).toBe(200);
    expect((await status(env)).sittings_left?.today).toBe(0);
  });
});

// The coach's saves, as its tools send them.
const begin: Tool = { name: "save_progress", input: { stage: "foundation", beginner: true, next: "The first lesson." } };
const lessonPassed = (id = "scripture_on_error"): Tool => ({ name: "save_progress", input: { lessons: [{ id, passes_in_row: 1, passes_needed: 1 }] } });
const lessonBegun = (id = "scripture_on_error"): Tool => ({
  name: "save_progress",
  input: { stopped_in: { kind: "lesson", id, progress: "part_way" }, lessons: [{ id, passes_in_row: 0, passes_needed: 1 }] },
});
const startRound = (drill = "gather"): Tool => ({ name: "start_round", input: { drill } });
const roundPassed = (drill: string, n: number): Tool[] => [
  { name: "end_round", input: { how: "goal met" } },
  {
    name: "save_round",
    input: {
      last_round: { date: "2026-12-19", drill, round_in_drill: n, counts: [{ id: drill, hits: 3, chances: 3 }], knowledge: 8, wisdom: 8, character: 8, overall: 8, passed: true, done_well: "Asked well.", to_change: null },
      on_topic: null, passages: [], new_objections: [],
    },
  },
  { name: "save_progress", input: { tactics: [{ id: drill, status: "drilling", hits: 3, chances: 3, passes_in_row: n, passes_needed: 2, sets_in_row: null }], lessons: [] } },
];

// A session begun with the card's first save, then plain turns until it has had this many of his turns.
async function sittingOf(env: Env, turns: number, usd = 0.005): Promise<string> {
  let session = (await turn(env, { new_sitting: true }, CODE, { tools: [begin], usd })).session_id!;
  for (let i = 1; i < turns; i++) {
    const ended = await turn(env, { session_id: session }, CODE, { usd });
    expect(ended.status).toBe(200);
    expect(ended.sitting_closed).toBeFalsy();
    session = ended.session_id!;
  }
  return session;
}

describe("C4: a training sitting closes at a part's end once it has run long enough", () => {
  it("closes after a lesson passed in its 20th turn, and the next turn starts a new sitting counted against the day", async () => {
    const { env } = await site();
    const session = await sittingOf(env, 19);
    const twentieth = await turn(env, { session_id: session }, CODE, { tools: [lessonPassed()] });
    expect(twentieth.sitting_closed).toBe(true);
    expect((await status(env)).sittings_left?.today).toBe(1);

    const next = await turn(env, { session_id: session, resume: true, new_sitting: true });
    expect(next.status).toBe(200);
    expect((await status(env)).sittings_left?.today).toBe(0);
  });

  it("closes after a tactic cleared in its 20th turn", async () => {
    const { env } = await site();
    const session = await sittingOf(env, 18);
    expect((await turn(env, { session_id: session }, CODE, { tools: roundPassed("gather", 1) })).sitting_closed).toBeFalsy();
    expect((await turn(env, { session_id: session }, CODE, { tools: roundPassed("gather", 2) })).sitting_closed).toBe(true);
  });

  it("closes after a lesson passed once the sitting has cost $0.45, with fewer than 20 turns", async () => {
    const { env } = await site();
    const session = await sittingOf(env, 3, 0.15);
    expect((await turn(env, { session_id: session }, CODE, { tools: [lessonPassed()] })).sitting_closed).toBe(true);
  });

  it("counts the cost before the turn: a lesson passed in the turn that takes it past $0.45 leaves the sitting open, and the next part's end closes it", async () => {
    const { env, rows } = await site();
    const session = await sittingOf(env, 2, 0.15);
    const third = await turn(env, { session_id: session }, CODE, { tools: [lessonPassed()], usd: 0.2 });
    expect(rows("SELECT cost_micros FROM sittings")[0].cost_micros).toBe(500_000);
    expect(third.sitting_closed).toBeFalsy();

    const fourth = await turn(env, { session_id: session }, CODE, { tools: [lessonPassed("carry_yourself")] });
    expect(fourth.sitting_closed).toBe(true);
  });

  it("goes on in the same sitting after a part that ends with fewer turns and less cost", async () => {
    const { env } = await site();
    const session = await sittingOf(env, 5);
    expect((await turn(env, { session_id: session }, CODE, { tools: [lessonPassed()], usd: 0.1 })).sitting_closed).toBeFalsy();
    const next = await turn(env, { session_id: session });
    expect(next.status).toBe(200);
    expect(next.sitting_closed).toBeFalsy();
    expect((await status(env)).sittings_left?.today).toBe(1);
  });
});

describe("C35: a resume or an again turn carries none of his words, so is not counted", () => {
  it("leaves the sitting's count of his turns unchanged", async () => {
    const { env } = await site();
    const session = await sittingOf(env, 19);
    const resumed = await turn(env, { session_id: session, resume: true }, CODE, { tools: [lessonPassed("scripture_on_error")] });
    expect(resumed.status).toBe(200);
    expect(resumed.sitting_closed).toBe(false);
    const again = await turn(env, { session_id: session, resume: true, again: true }, CODE, { tools: [lessonPassed("carry_yourself")] });
    expect(again.status).toBe(200);
    expect(again.sitting_closed).toBe(false);
    // His twentieth turn, which ends a part, closes it.
    expect((await turn(env, { session_id: session }, CODE, { tools: [lessonPassed("background")] })).sitting_closed).toBe(true);
  });
});

describe("C33: a turn to a session whose sitting has closed waits for a new sitting", () => {
  it("refuses it, charging nothing, unless it is marked as a new sitting", async () => {
    const { env, rows } = await site();
    const session = await sittingOf(env, 19);
    expect((await turn(env, { session_id: session }, CODE, { tools: [lessonPassed()] })).sitting_closed).toBe(true);
    const spent = usage(rows), asked = told.length;

    for (const sent of [{ session_id: session }, { session_id: session, resume: true }]) {
      const refused = await turn(env, sent);
      expect(refused.status).toBe(409);
      expect(refused.reason).toBe("sitting-closed");
    }
    expect(usage(rows)).toBe(spent);
    expect(told).toHaveLength(asked);
    expect(sittings(rows)).toBe(1);

    expect((await turn(env, { session_id: session, resume: true, new_sitting: true })).status).toBe(200);
    expect(sittings(rows)).toBe(2);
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

describe("C6: a training sitting's caps, with a few turns to finish what is under way", () => {
  it("closes on his 40th turn when nothing is under way, and refuses the next", async () => {
    const { env } = await site();
    const session = await sittingOf(env, 39);
    expect((await turn(env, { session_id: session })).sitting_closed).toBe(true);
    expect((await turn(env, { session_id: session })).status).toBe(409);
  });

  it("allows up to five more turns while a round is under way, and closes with one reply at 45", async () => {
    const { env } = await site();
    const session = await sittingOf(env, 38);
    expect((await turn(env, { session_id: session }, CODE, { tools: [startRound()] })).sitting_closed).toBe(false);
    for (let n = 40; n <= 44; n++) expect((await turn(env, { session_id: session })).sitting_closed).toBe(false);
    const last = await turn(env, { session_id: session });
    expect(last.status).toBe(200);
    expect(last.sitting_closed).toBe(true);
    expect((await turn(env, { session_id: session })).status).toBe(409);
  });

  it("closes when the round under way past 40 turns ends", async () => {
    const { env } = await site();
    const session = await sittingOf(env, 38);
    await turn(env, { session_id: session }, CODE, { tools: [startRound()] });
    expect((await turn(env, { session_id: session })).sitting_closed).toBe(false);
    expect((await turn(env, { session_id: session })).sitting_closed).toBe(false);
    expect((await turn(env, { session_id: session }, CODE, { tools: roundPassed("gather", 1) })).sitting_closed).toBe(true);
    expect((await turn(env, { session_id: session })).status).toBe(409);
  });

  it("goes on past $0.90 while a round is under way, and at $1.00 allows one closing reply", async () => {
    const { env } = await site();
    const session = (await turn(env, { new_sitting: true }, CODE, { tools: [begin], usd: 0.3 })).session_id!;
    await turn(env, { session_id: session }, CODE, { tools: [startRound()], usd: 0.3 });
    await turn(env, { session_id: session }, CODE, { usd: 0.3 });
    expect((await turn(env, { session_id: session }, CODE, { usd: 0.05 })).sitting_closed).toBe(false);
    expect((await turn(env, { session_id: session }, CODE, { usd: 0.05 })).sitting_closed).toBe(false);
    const closing = await turn(env, { session_id: session }, CODE, { usd: 0.01 });
    expect(closing.sitting_closed).toBe(true);
    expect((await turn(env, { session_id: session })).status).toBe(409);
  });

  it("goes on past 25 minutes of listening while a lesson is under way, and closes when it is passed", async () => {
    const { env } = await site();
    const session = await sittingOf(env, 2);
    await turn(env, { session_id: session }, CODE, { tools: [lessonBegun()] });
    await listenFor(env, session, 26);
    expect((await turn(env, { session_id: session })).sitting_closed).toBe(false);
    expect((await turn(env, { session_id: session }, CODE, { tools: [lessonPassed()] })).sitting_closed).toBe(true);
  });

  it("closes with one reply after 25 minutes of listening when nothing is under way", async () => {
    const { env } = await site();
    const session = await sittingOf(env, 3);
    await listenFor(env, session, 26);
    expect((await turn(env, { session_id: session })).sitting_closed).toBe(true);
    expect((await turn(env, { session_id: session })).status).toBe(409);
  });
});

describe("C10: the dollar limits stay underneath as a backstop", () => {
  it("holds $2 a day and $30 a month for each person, and $15 and $200 for the site", () => {
    expect(Number(LIVE_VARS.USER_DAILY_USD)).toBe(2);
    expect(Number(LIVE_VARS.USER_MONTHLY_USD)).toBe(30);
    expect(Number(LIVE_VARS.SITE_DAILY_USD)).toBe(15);
    expect(Number(LIVE_VARS.SITE_MONTHLY_USD)).toBe(200);
  });

  it("refuses a person who has spent $2 today with the day's reason, though a sitting is left", async () => {
    const { env } = await site();
    await turn(env, { new_sitting: true }, CODE, { usd: 1.5 });
    // Under $2, the day's dollars do not stop a sitting.
    expect((await turn(env, { new_sitting: true }, CODE, { usd: 0.1 })).status).toBe(200);
    const { env: env2 } = await site();
    await turn(env2, { new_sitting: true }, CODE, { usd: 2.0 });
    expect((await status(env2)).sittings_left?.today).toBe(1);
    const refused = await turn(env2, { new_sitting: true });
    expect(refused.status).toBe(429);
    expect(refused.reason).toBe("user-day");
  });
});

describe("C36: dollar warnings give way to sittings", () => {
  it("gives no turn the four-fifths allowance warning, and tells the page the sittings left", async () => {
    const { env } = await site();
    const first = await turn(env, { new_sitting: true }, CODE, { usd: 1.5 });
    // This turn takes the day past four fifths of its $2.
    const crossing = await turn(env, { session_id: first.session_id }, CODE, { usd: 0.2 });
    expect(crossing.status).toBe(200);
    expect(crossing.warning ?? null).toBeNull();
    expect(crossing.sittings_left).toEqual({ today: 1, month: 29 });
    const second = await turn(env, { new_sitting: true });
    expect(second.sittings_left).toEqual({ today: 0, month: 28 });
  });
});

class FakeSocket {
  binaryType = "blob";
  sent: string[] = [];
  private handlers: Record<string, ((e: { data?: unknown }) => void)[]> = {};
  accept() {}
  send(data: string) { this.sent.push(data); }
  close() {}
  addEventListener(type: string, handler: (e: { data?: unknown }) => void) { (this.handlers[type] ??= []).push(handler); }
  fire(type: string, data?: unknown) { for (const h of this.handlers[type] ?? []) h({ data }); }
}

class WorkersResponse extends Response {
  #switching: boolean;
  constructor(body?: BodyInit | null, init?: ResponseInit) {
    const switching = init?.status === 101;
    super(body, switching ? { ...init, status: 200 } : init);
    this.#switching = switching;
  }
  get status() { return this.#switching ? 101 : super.status; }
}

describe("C37: hearing stops with the sitting", () => {
  async function closedSitting() {
    const made = await site();
    const session = await sittingOf(made.env, 19);
    expect((await turn(made.env, { session_id: session }, CODE, { tools: [lessonPassed()] })).sitting_closed).toBe(true);
    let heard = 0;
    (made.env as unknown as { AI: { run: () => Promise<unknown> } }).AI = { run: async () => { heard++; return { webSocket: new FakeSocket(), text: "Hello." }; } };
    return { ...made, session, heard: () => heard };
  }

  it("refuses the listening route for a session whose sitting has closed, recording nothing", async () => {
    const { env, rows, session, heard } = await closedSitting();
    const spent = usage(rows);
    const res = await worker.fetch(
      new Request(LOCAL + "/api/listen", {
        method: "POST",
        headers: { authorization: "Bearer " + CODE, "content-type": "application/octet-stream", "x-session": session },
        body: new Uint8Array(32_000),
      }),
      env,
      ctx,
    );
    expect(res.status).toBe(409);
    expect(((await res.json()) as { reason: string }).reason).toBe("sitting-closed");
    expect(heard()).toBe(0);
    expect(usage(rows)).toBe(spent);
  });

  it("refuses the streamed listening route for that session, recording nothing", async () => {
    const { env, rows, session, heard } = await closedSitting();
    const spent = usage(rows);
    let pair: { 0: FakeSocket; 1: FakeSocket } | undefined;
    vi.stubGlobal("WebSocketPair", class { 0 = new FakeSocket(); 1 = new FakeSocket(); constructor() { pair = this; } });
    vi.stubGlobal("Response", WorkersResponse);
    (env as unknown as { HEARING: string }).HEARING = "flux";

    const res = await worker.fetch(new Request(LOCAL + "/api/listen-stream", { headers: { upgrade: "websocket" } }), env, ctx);
    expect(res.status).toBe(101);
    pair![1].fire("message", JSON.stringify({ token: CODE, session_id: session }));
    await vi.waitFor(() => expect(pair![1].sent).toHaveLength(1));
    expect(JSON.parse(pair![1].sent[0])).toMatchObject({ type: "refused", reason: "sitting-closed" });
    expect(heard()).toBe(0);
    expect(usage(rows)).toBe(spent);
  });
});
