import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/auth";
import worker from "../src/index";
import type { Env } from "../src/index";
import { held, json, openPage, type OpenedPage } from "./page-harness";

const LOCAL = "http://127.0.0.1:8787";
const DEC = (day: number) => Date.UTC(2026, 11, day, 12);

let db: DatabaseSync, env: Env;
let toldTheCoach = "";

function addSession(id: string, day: number, opts: { user?: string; group?: string; cleared?: boolean } = {}) {
  const state = opts.cleared ? "" : JSON.stringify({ header: "", lines: [{ speaker: "coach", text: `Words from ${id}.` }], roundStart: null, drill: "gather" });
  db.prepare("INSERT INTO sessions (id, user_id, grp, state, turns, cost_micros, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 0, ?, ?)")
    .run(id, opts.user ?? "ann", opts.group ?? "islam", state, DEC(day), DEC(day));
}

const ask = (path: string, init: { method?: string; body?: string } = {}) => {
  const waiting: Promise<unknown>[] = [];
  const answered = worker.fetch(
    new Request(LOCAL + path, { ...init, headers: { authorization: "Bearer ANN", "content-type": "application/json" } }),
    env,
    { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext,
  );
  return answered.then(async (res) => ({ status: res.status, text: await res.text(), done: await Promise.all(waiting) }));
};
const currentFor = async (id: string) => (JSON.parse((await ask("/api/session?id=" + id)).text) as { id: string }).id;
const send = (sent: object) => ask("/api/turn", { method: "POST", body: JSON.stringify({ group: "islam", ...sent }) });
const speak = (id: string) => send({ session_id: id, text: "Go on." });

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
    run: async () => {
      // D1 gives back the rows of a statement in a batch, too.
      const s = db.prepare(sql);
      if (s.columns().length) return { results: s.all(...(args as never[])), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(s.run(...(args as never[])).changes) } };
    },
  });
  const DB = {
    prepare: (sql: string) => statement(sql),
    batch: async (all: { run: () => Promise<unknown> }[]) => { const done = []; for (const s of all) done.push(await s.run()); return done; },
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

describe("a session he has trained past since, on another device", () => {
  beforeEach(() => {
    addSession("dec-15", 15);
    addSession("dec-16", 16);
  });

  it("is answered with his newest session for the group", async () => {
    expect(await currentFor("dec-15")).toBe("dec-16");
  });

  it("goes on from his newest session in a new sitting, for a page that asks by the older one", async () => {
    const answer = await send({ session_id: "dec-15", text: "", resume: true });

    const newest = db.prepare("SELECT id, state FROM sessions ORDER BY updated_at DESC LIMIT 1").get() as { id: string; state: string };
    expect(["dec-15", "dec-16"]).not.toContain(newest.id);
    expect((JSON.parse(newest.state) as { first: string }).first).toBe("dec-16");
    expect(answer.text).toContain(`"session_id":"${newest.id}"`);
    expect(toldTheCoach).toContain("Words from dec-16.");
    expect(toldTheCoach).not.toContain("Words from dec-15.");
  });

  it("takes no more of his words, so it cannot save over his place", async () => {
    const answer = await speak("dec-15");

    expect(answer.status).toBe(409);
    expect((JSON.parse(answer.text) as { reason: string }).reason).toBe("trained-since");
    expect(toldTheCoach).toBe("");
  });

  it("leaves the newest session to go on", async () => {
    expect((await speak("dec-16")).status).toBe(200);
    expect(toldTheCoach).toContain("Words from dec-16.");
  });
});

describe("a session that nothing newer replaces", () => {
  it.each([
    ["a practice conversation", "practice-dec-17", {}],
    ["another group's session", "dec-17", { group: "atheism" }],
    ["another person's session", "dec-17", { user: "ben" }],
    ["a session whose words were cleared", "dec-17", { cleared: true }],
  ])("goes on, though there is %s since", async (_what, id, opts) => {
    addSession("dec-15", 15);
    addSession(id, 17, opts);

    expect(await currentFor("dec-15")).toBe("dec-15");
    expect((await speak("dec-15")).status).toBe(200);
  });

  it("goes on when it is a practice conversation, though he has trained since", async () => {
    addSession("practice-dec-15", 15);
    addSession("dec-16", 16);

    expect((await speak("practice-dec-15")).status).toBe(200);
  });
});

describe("the page, on a device that keeps an older session", () => {
  let page: OpenedPage;
  afterEach(() => page?.close());

  const open = (turn: () => Response) =>
    openPage(
      (request) => {
        if (request.path === "/api/cards") return json({ groups: {} });
        if (request.path.startsWith("/api/session")) return json({ group: "islam", id: "dec-16" });
        if (request.path === "/api/turn") return turn();
        return json({});
      },
      { hash: "#path/islam", stored: { "invite-code": "invited", sessions: JSON.stringify({ islam: { id: "dec-15", at: Date.now() } }) } },
    );

  it("goes on in the newest from its first turn", async () => {
    page = await open(() => json({ session_id: "dec-16", reply: "Go on." }));

    page.click('[data-act="start"]');
    await page.settle();

    expect(page.requests.find((r) => r.path === "/api/turn")?.body).toMatchObject({ session_id: "dec-16", resume: true });
  });

  it("says he has trained since then when a turn is refused for it, and keeps the group to go on with", async () => {
    page = await open(() => json({ error: "Trained since.", reason: "trained-since" }, 409));

    page.click('[data-act="start"]');
    await page.settle();

    expect(page.document.body.textContent).toContain("You've trained since then somewhere else");
    expect(JSON.parse(page.window.localStorage.getItem("sessions")!)).toHaveProperty("islam");
  });
});

describe("the page, when an answer comes after its training was ended", () => {
  let page: OpenedPage;
  afterEach(() => page?.close());

  const kept = () => JSON.parse(page.window.localStorage.getItem("sessions") ?? "{}").islam?.id;
  const open = async () => {
    const turns: ReturnType<typeof held>[] = [];
    page = await openPage(
      (request) => {
        if (request.path === "/api/cards") return json({ groups: {} });
        if (request.path !== "/api/turn") return json({});
        turns.push(held());
        return turns.at(-1)!.response;
      },
      { hash: "#path/islam", stored: { "invite-code": "invited" } },
    );
    page.click('[data-act="start"]');
    await page.settle();
    return turns;
  };

  it("keeps the training begun since", async () => {
    const turns = await open();
    page.click('[data-act="start"]');
    await page.settle();
    turns[1]!.answer(json({ session_id: "second", reply: "Go on." }));
    await page.settle();

    turns[0]!.answer(json({ session_id: "first", reply: "Go on." }));
    await page.settle();

    expect(kept()).toBe("second");
  });

  it("keeps the ended one while no other has begun, so that it can go on", async () => {
    const turns = await open();
    page.click("#end");
    await page.settle();

    turns[0]!.answer(json({ session_id: "first", reply: "Go on." }));
    await page.settle();

    expect(kept()).toBe("first");
  });
});
