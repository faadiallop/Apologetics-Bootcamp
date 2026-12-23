import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/auth";
import worker from "../src/index";
import type { Env } from "../src/index";
import { json, openPage, type OpenedPage } from "./page-harness";

const LOCAL = "http://127.0.0.1:8787";
const DEC = (day: number) => Date.UTC(2026, 11, day, 12);

let db: DatabaseSync, env: Env;
let toldTheCoach = "";

function addSession(id: string, day: number, opts: { user?: string; group?: string; cleared?: boolean } = {}) {
  const state = opts.cleared ? "" : JSON.stringify({ header: "", lines: [{ speaker: "coach", text: `Words from ${id}.` }], roundStart: null, drill: "gather" });
  db.prepare("INSERT INTO sessions (id, user_id, grp, state, turns, cost_micros, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 0, ?, ?)")
    .run(id, opts.user ?? "ann", opts.group ?? "islam", state, DEC(day), DEC(day));
}

async function turn(sent: { session_id: string; text?: string; resume?: true; again?: true }) {
  const waiting: Promise<unknown>[] = [];
  const res = await worker.fetch(
    new Request(LOCAL + "/api/turn", {
      method: "POST",
      headers: { authorization: "Bearer ANN", "content-type": "application/json" },
      body: JSON.stringify({ group: "islam", text: "", new_sitting: true, ...sent }),
    }),
    env,
    { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext,
  );
  const body = await res.text();
  await Promise.all(waiting);
  const last = body.trim().split("\n\n").at(-1)!.replace(/^data: /, "");
  return (JSON.parse(last) as { end: { status: number; session_id: string } }).end;
}

beforeEach(async () => {
  db = new DatabaseSync(":memory:");
  db.exec(readFileSync("schema.sql", "utf8"));
  const user = db.prepare("INSERT INTO users (id, name, code_hash, active, created_at) VALUES (?, ?, ?, 1, 0)");
  user.run("ann", "Ann", await hashCode("ANN"));
  user.run("ben", "Ben", await hashCode("BEN"));
  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...given: unknown[]) => statement(sql, given),
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
  });
  const DB = {
    prepare: (sql: string) => statement(sql),
    batch: async (all: { run: () => Promise<unknown> }[]) => { for (const s of all) await s.run(); return []; },
  };
  env = { DB, OWNER_TOKEN: "o".repeat(40), ANTHROPIC_API_KEY: "", COACH_ENGINE: "claude-code", COACH_BRIDGE_URL: "http://bridge.test" } as unknown as Env;
  toldTheCoach = "";
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    toldTheCoach = JSON.stringify(JSON.parse(init.body).messages);
    const done = { model: "claude-sonnet-5-5", usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: "end_turn", content: [{ type: "text", text: "Go on." }] };
    return new Response(JSON.stringify({ text: "Go on." }) + "\n" + JSON.stringify({ done }) + "\n");
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("picking training up again from a browser that remembers an older session", () => {
  it("goes on with his newest session for the group", async () => {
    addSession("dec-15", 15);
    addSession("dec-16", 16);

    const end = await turn({ session_id: "dec-15", resume: true });

    expect(end.session_id).toBe("dec-16");
    expect(toldTheCoach).toContain("Words from dec-16.");
    expect(toldTheCoach).not.toContain("Words from dec-15.");
  });

  it("does so for the same drill again too", async () => {
    addSession("dec-15", 15);
    addSession("dec-16", 16);

    expect((await turn({ session_id: "dec-15", resume: true, again: true })).session_id).toBe("dec-16");
  });

  it("leaves the older session as it was", async () => {
    addSession("dec-15", 15);
    addSession("dec-16", 16);

    await turn({ session_id: "dec-15", resume: true });

    expect(db.prepare("SELECT turns, updated_at FROM sessions WHERE id = 'dec-15'").get()).toEqual({ turns: 1, updated_at: DEC(15) });
  });

  it.each([
    ["a practice conversation", "practice-dec-17", {}],
    ["another group's session", "dec-17", { group: "atheism" }],
    ["another person's session", "dec-17", { user: "ben" }],
    ["a session whose words were cleared", "dec-17", { cleared: true }],
  ])("never goes on with %s, though it is newer", async (_what, id, opts) => {
    addSession("dec-15", 15);
    addSession(id, 17, opts);

    expect((await turn({ session_id: "dec-15", resume: true })).session_id).toBe("dec-15");
  });
});

describe("the page, answered from a newer session than the one it asked for", () => {
  let page: OpenedPage;
  afterEach(() => page?.close());

  it("remembers the newer one", async () => {
    page = await openPage(
      (request) => {
        if (request.path === "/api/cards") return json({ groups: {} });
        if (request.path === "/api/turn") return json({ session_id: "dec-16", reply: "Go on." });
        return json({});
      },
      { hash: "#path/islam", stored: { "invite-code": "invited", sessions: JSON.stringify({ islam: { id: "dec-15", at: Date.now() } }) } },
    );

    page.click('[data-act="start"]');
    await page.settle();

    expect(JSON.parse(page.window.localStorage.getItem("sessions")!).islam.id).toBe("dec-16");
  });
});
