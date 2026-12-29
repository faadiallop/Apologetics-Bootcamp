import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";
import { countsFor } from "../src/card";

// Blueprint 311, T1: the site works out a tactic's passes in a row, passing sets and whether it is
// cleared from the round results its card keeps, never from the coach's own count.

const OWNER = "o".repeat(40);
const LOCAL = "http://127.0.0.1:8787";

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "schema.sql"), "utf8"));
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
  return { db, env: { DB, OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "", COACH_ENGINE: "claude-code", COACH_BRIDGE_URL: "http://bridge.test", TURNS_PER_MINUTE: "999" } as unknown as Env };
}

type Tool = { name: string; input: Record<string, unknown> };
const waiting: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext;

// One turn of the coach, as the model sends it: its words, then the tools it calls.
async function coachTurn(env: Env, session: string | undefined, tools: Tool[]): Promise<{ session: string; told: string }> {
  const answer = {
    model: "claude-sonnet-5-5",
    usage: { input_tokens: 10, output_tokens: 5 },
    stop_reason: "tool_use",
    content: [{ type: "text", text: "Coaching." }, ...tools.map((t, i) => ({ type: "tool_use", id: "t" + i, name: t.name, input: t.input }))],
  };
  let told = "";
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    told = JSON.stringify(JSON.parse(init.body).messages);
    return new Response(JSON.stringify({ text: "Coaching." }) + "\n" + JSON.stringify({ done: answer }) + "\n");
  });
  const res = await worker.fetch(
    new Request(LOCAL + "/api/turn", {
      method: "POST",
      headers: { authorization: "Bearer " + OWNER, "content-type": "application/json" },
      body: JSON.stringify({ group: "islam", text: "Go.", ...(session ? { session_id: session } : {}) }),
    }),
    env,
    ctx,
  );
  const events = await res.text();
  await Promise.all(waiting.splice(0));
  const ends = events.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)) as { end?: { session_id?: string } }).filter((e) => e.end);
  const id = ends[0]?.end?.session_id;
  if (!id) throw new Error("the turn did not end well: " + events);
  return { session: id, told };
}

type Entry = { id: string; status: string; hits: number; chances: number; passes_in_row: number; passes_needed: number; sets_in_row: number | null; results?: boolean[] };
type Fields = { tactics: Entry[]; last_round: { passed: boolean } | null };
async function cardOf(env: Env): Promise<Fields> {
  const res = await worker.fetch(new Request(LOCAL + "/api/cards", { headers: { authorization: "Bearer " + OWNER } }), env, ctx);
  return ((await res.json()) as { groups: { islam: { fields: Fields } } }).groups.islam.fields;
}
const entry = (fields: Fields, id: string) => fields.tactics.find((t) => t.id === id)!;

const SETS = ["finding_the_flaws"];
// What the coach writes of a tactic: its own count, which the site does not take.
const coachEntry = (id: string, own: Partial<Entry> = {}): Entry => ({
  id, status: "drilling", hits: 3, chances: 5, passes_in_row: 0, passes_needed: id === "questions_that_make_the_point" ? 3 : 2, sets_in_row: SETS.includes(id) ? 0 : null, ...own,
});
const lastRound = (drill: string, n: number, passed: boolean) => ({
  date: "2026-12-14", drill, round_in_drill: n, counts: [{ id: drill, hits: passed ? 3 : 1, chances: 3 }],
  knowledge: 8, wisdom: 8, character: 8, overall: 8, passed, done_well: `Round ${n} of ${drill}.`, to_change: null,
});
const begin: Tool = { name: "save_progress", input: { stage: "method", beginner: false, next: "Keep drilling." } };
// A round the coach has coached: it ends the round, saves the scores, and saves the tactic with its own count.
const round = (drill: string, n: number, passed: boolean, own: Partial<Entry> = {}, how = "goal met"): Tool[] => [
  { name: "end_round", input: { how } },
  { name: "save_round", input: { last_round: lastRound(drill, n, passed), on_topic: null, passages: [], new_objections: [] } },
  { name: "save_progress", input: { tactics: [coachEntry(drill, own)], lessons: [] } },
];

afterEach(() => vi.unstubAllGlobals());

// The rounds of the Dec 14-15 session, as the coach recorded each one's pass or fail.
const QUESTIONS = [false, true, false, true, true];
const FLAWS = [false, true, true, true, true, false, true, false];

async function replay(env: Env, extra: Tool[] = []) {
  let session: string | undefined;
  const take = async (tools: Tool[]) => (session = (await coachTurn(env, session, tools)).session);
  await take([begin]);
  // The coach's own count runs ahead: it clears the questions on the fifth round with two in a row, and says so.
  for (const [i, passed] of QUESTIONS.entries()) await take(round("questions_that_make_the_point", i + 1, passed, { passes_in_row: i === 4 ? 3 : 1, status: i === 4 ? "cleared" : "drilling" }));
  for (const [i, passed] of FLAWS.entries()) await take(round("finding_the_flaws", i + 1, passed, { sets_in_row: 3, status: "cleared" }));
  if (extra.length) await take(extra);
  return session!;
}

describe("C1: the saved card reads the Dec 14-15 session by its round results", () => {
  it("reads Questions that make the point as 2 of 3 in a row, not cleared", async () => {
    const { env } = database();
    await replay(env);
    const q = entry(await cardOf(env), "questions_that_make_the_point");
    expect(q.passes_in_row).toBe(2);
    expect(q.passes_needed).toBe(3);
    expect(q.status).not.toBe("cleared");
  });

  it("reads Finding the flaws as 2 passing sets, set 3 under way at one round passed and one failed", async () => {
    const { env } = database();
    await replay(env);
    const f = entry(await cardOf(env), "finding_the_flaws");
    expect(f.sets_in_row).toBe(2);
    expect(f.status).not.toBe("cleared");
    expect(f.results).toEqual(FLAWS);
    expect(f.results!.slice(6)).toEqual([true, false]);
  });
});

describe("C2: the coach's own passes, sets and status change none of the count", () => {
  it("keeps the count from the results when the coach sends cleared and a count of its own", async () => {
    const { env } = database();
    const session = await replay(env);
    await coachTurn(env, session, [{ name: "save_progress", input: { tactics: [coachEntry("questions_that_make_the_point", { passes_in_row: 3, status: "cleared" }), coachEntry("finding_the_flaws", { sets_in_row: 3, passes_in_row: 2, status: "cleared" })], lessons: [] } }]);
    const fields = await cardOf(env);
    const q = entry(fields, "questions_that_make_the_point");
    const f = entry(fields, "finding_the_flaws");
    expect([q.passes_in_row, q.results]).toEqual([2, QUESTIONS]);
    expect([f.sets_in_row, f.passes_in_row, f.results]).toEqual([2, 0, FLAWS]);
    expect([q.status, f.status]).not.toContain("cleared");
  });

  it("keeps a tactic cleared once its results have cleared it, whatever the coach sends later", async () => {
    const { env } = database();
    let s = (await coachTurn(env, undefined, [begin])).session;
    for (const [i, passed] of [true, true].entries()) s = (await coachTurn(env, s, round("rescues", i + 1, passed))).session;
    expect(entry(await cardOf(env), "rescues").status).toBe("cleared");
    await coachTurn(env, s, [{ name: "save_progress", input: { tactics: [coachEntry("rescues", { status: "hard", passes_in_row: 0 })], lessons: [] } }]);
    expect(entry(await cardOf(env), "rescues").status).toBe("cleared");
  });
});

describe("C3: a tactic is cleared only when its results meet the skill's rule", () => {
  const P = true, F = false;
  const q = "questions_that_make_the_point";

  it("takes 2 passes in a row for a tactic of rounds, and a fail starts the count again", () => {
    expect(countsFor("rescues", [P]).cleared).toBe(false);
    expect(countsFor("rescues", [P, P]).cleared).toBe(true);
    expect(countsFor("rescues", [P, F, P]).passes_in_row).toBe(1);
    expect(countsFor("rescues", [P, F, P]).cleared).toBe(false);
    expect(countsFor("rescues", [F, P, P])).toMatchObject({ passes_in_row: 2, passes_needed: 2, sets_in_row: null, cleared: true });
  });

  it("takes 3 in a row for Questions that make the point", () => {
    expect(countsFor(q, [P, P])).toMatchObject({ passes_in_row: 2, passes_needed: 3, cleared: false });
    expect(countsFor(q, [F, P, P, P])).toMatchObject({ passes_in_row: 3, cleared: true });
    expect(countsFor(q, [P, P, F, P, P]).cleared).toBe(false);
  });

  it("takes 3 passing sets in a row for Finding the flaws", () => {
    for (const id of ["finding_the_flaws"]) {
      expect(countsFor(id, [P, P, F, P, P, F, P, P, F])).toMatchObject({ sets_in_row: 3, passes_in_row: 0, cleared: true });
      expect(countsFor(id, [P, P, F, P, P, F])).toMatchObject({ sets_in_row: 2, cleared: false });
    }
  });

  it("passes a set on 2 of its 3 rounds and fails it on fewer, which starts the count again", () => {
    expect(countsFor("finding_the_flaws", [P, F, P]).sets_in_row).toBe(1);
    expect(countsFor("finding_the_flaws", [F, P, F]).sets_in_row).toBe(0);
    expect(countsFor("finding_the_flaws", [P, P, P, F, P, F, P, P, P]).sets_in_row).toBe(1);
    expect(countsFor("finding_the_flaws", [P, P, P, P, P, P, F, F, P, P, P, P]).cleared).toBe(false);
  });

  it("leaves a set under way out of the count: a set closes only at 3 rounds", () => {
    expect(countsFor("finding_the_flaws", [P, P, F, P, P]).sets_in_row).toBe(1);
    expect(countsFor("finding_the_flaws", [P, P]).sets_in_row).toBe(0);
    expect(countsFor("finding_the_flaws", [F, F]).sets_in_row).toBe(0);
  });
});

describe("C4: the site's note to the coach states the count the site worked out", () => {
  it("names the count in the note that follows a saved round, not the coach's own", async () => {
    const { env } = database();
    let s = (await coachTurn(env, undefined, [begin])).session;
    s = (await coachTurn(env, s, round("questions_that_make_the_point", 1, true, { passes_in_row: 3, status: "cleared" }))).session;
    const next = await coachTurn(env, s, []);
    expect(next.told).toContain("Questions that make the point: 1 of 3 in a row");
  });
});

describe("C5: a card saved in the old form carries no counts over", () => {
  it("keeps every cleared tactic cleared and reads every other at 0 in a row and 0 sets", async () => {
    const { db, env } = database();
    const old = {
      v: 1, group: "islam", stage: "method", beginner: false, next: "Go on.",
      tactics: [
        coachEntry("gather", { status: "cleared", passes_in_row: 2 }),
        coachEntry("rescues", { passes_in_row: 1 }),
        coachEntry("questions_that_make_the_point", { passes_in_row: 2 }),
        coachEntry("finding_the_flaws", { sets_in_row: 2 }),
        coachEntry("experts_and_facts", { status: "cleared", sets_in_row: 3 }),
      ],
    };
    db.prepare("INSERT INTO cards (session_id, user_id, grp, body, fields, saved_at) VALUES ('old', 'owner', 'islam', 'Old card.', ?, 1)").run(JSON.stringify(old));
    const fields = await cardOf(env);
    expect(entry(fields, "gather").status).toBe("cleared");
    expect(entry(fields, "experts_and_facts").status).toBe("cleared");
    expect(entry(fields, "rescues")).toMatchObject({ passes_in_row: 0, status: "drilling" });
    expect(entry(fields, "questions_that_make_the_point").passes_in_row).toBe(0);
    expect(entry(fields, "finding_the_flaws")).toMatchObject({ sets_in_row: 0, passes_in_row: 0 });
    expect(entry(fields, "finding_the_flaws").results ?? []).toEqual([]);
  });
});

describe("C6: a round he leaves part-way adds no result", () => {
  it("leaves the results and the count as they were, whether or not the coach scored it", async () => {
    const { env } = database();
    const session = await replay(env);
    const before = await cardOf(env);
    await coachTurn(env, session, round("finding_the_flaws", 9, false, {}, "he stopped it"));
    const after = await cardOf(env);
    expect(entry(after, "finding_the_flaws")).toMatchObject({ results: FLAWS, sets_in_row: 2 });
    expect(entry(after, "finding_the_flaws").results).toEqual(entry(before, "finding_the_flaws").results);
    // a left round the coach never scored changes nothing either
    await coachTurn(env, session, [{ name: "end_round", input: { how: "he stopped it" } }]);
    expect(entry(await cardOf(env), "finding_the_flaws")).toMatchObject({ results: FLAWS, sets_in_row: 2 });
  });

  it("still takes a round the coach scores again with its identical save, once only", async () => {
    const { env } = database();
    let s = (await coachTurn(env, undefined, [begin])).session;
    s = (await coachTurn(env, s, round("rescues", 1, true))).session;
    await coachTurn(env, s, [round("rescues", 1, true)[1]]);
    expect(entry(await cardOf(env), "rescues").results).toEqual([true]);
  });
});

// Blueprint 322, T2: Experts and facts is a tactic of rounds, cleared on 2 passing rounds in a row.
describe("Blueprint 322, C5: the site counts Experts and facts by rounds in a row", () => {
  const P = true, F = false;
  const ef = "experts_and_facts";

  it("clears Experts and facts on 2 passing rounds in a row and keeps no sets for it", () => {
    expect(countsFor(ef, [P])).toMatchObject({ passes_in_row: 1, passes_needed: 2, sets_in_row: null, cleared: false });
    expect(countsFor(ef, [P, P])).toMatchObject({ passes_in_row: 2, passes_needed: 2, sets_in_row: null, cleared: true });
  });

  it("starts the count again after a failed round", () => {
    expect(countsFor(ef, [P, F])).toMatchObject({ passes_in_row: 0, cleared: false });
    expect(countsFor(ef, [P, F, P])).toMatchObject({ passes_in_row: 1, cleared: false });
    expect(countsFor(ef, [P, P, F, P, P, F, P, P, F]).sets_in_row).toBeNull();
  });

  it("still counts Finding the flaws in sets", () => {
    expect(countsFor("finding_the_flaws", [P, P])).toMatchObject({ sets_in_row: 0, cleared: false });
    expect(countsFor("finding_the_flaws", [P, P, F, P, P, F, P, P, F])).toMatchObject({ sets_in_row: 3, passes_in_row: 0, cleared: true });
  });
});

describe("Blueprint 322, C7: a card saved with sets for Experts and facts is read by rounds in a row", () => {
  const P = true, F = false;
  const readOld = async (experts: Entry) => {
    const { db, env } = database();
    const old = { v: 1, group: "islam", stage: "method", beginner: false, next: "Go on.", tactics: [coachEntry("finding_the_flaws", { sets_in_row: 1, results: [P, P, F] }), experts] };
    db.prepare("INSERT INTO cards (session_id, user_id, grp, body, fields, saved_at) VALUES ('old', 'owner', 'islam', 'Old card.', ?, 1)").run(JSON.stringify(old));
    return cardOf(env);
  };

  it("keeps a tactic shown as cleared cleared", async () => {
    const fields = await readOld(coachEntry("experts_and_facts", { status: "cleared", sets_in_row: 3, results: [P, F, P] }));
    expect(entry(fields, "experts_and_facts").status).toBe("cleared");
  });

  it("counts any other from its round results as rounds in a row, with no sets", async () => {
    const fields = await readOld(coachEntry("experts_and_facts", { status: "drilling", sets_in_row: 1, results: [P, P, F, P] }));
    expect(entry(fields, "experts_and_facts")).toMatchObject({ status: "drilling", passes_in_row: 1, passes_needed: 2, sets_in_row: null, results: [P, P, F, P] });
    expect(entry(fields, "finding_the_flaws")).toMatchObject({ sets_in_row: 1, passes_in_row: 0 });
  });

  it("clears one whose round results end in 2 passes in a row", async () => {
    const fields = await readOld(coachEntry("experts_and_facts", { status: "drilling", sets_in_row: 0, results: [F, P, P] }));
    expect(entry(fields, "experts_and_facts")).toMatchObject({ status: "cleared", passes_in_row: 2, sets_in_row: null });
  });
});
