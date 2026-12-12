import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";
import { hashCode } from "../src/auth";

const OWNER = "o".repeat(40);
const SAM = "SAM-CODE", RUTH = "RUTH-CODE";

// The site's own schema in a real SQLite database, behind as much of D1 as these addresses use, so the
// test runs the very statements the site runs.
function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "schema.sql"), "utf8"));
  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...given: unknown[]) => statement(sql, given),
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
  });
  const DB = {
    prepare: (sql: string) => statement(sql),
    // D1 runs a batch as one transaction.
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
  return { db, env: { DB, OWNER_TOKEN: OWNER } as unknown as Env };
}

const FIELDS = JSON.stringify({ v: 1, stage: "method" });

async function seeded() {
  const { db, env } = database();
  const user = db.prepare("INSERT INTO users (id, name, code_hash, active, created_at) VALUES (?, ?, ?, 1, 1)");
  user.run("sam", "Sam", await hashCode(SAM));
  user.run("ruth", "Ruth", await hashCode(RUTH));
  const session = db.prepare("INSERT INTO sessions (id, user_id, grp, state, turns, cost_micros, created_at, updated_at) VALUES (?, ?, ?, '{\"lines\":[]}', 3, 900, ?, ?)");
  const card = db.prepare("INSERT INTO cards (session_id, user_id, grp, body, fields, saved_at) VALUES (?, ?, ?, 'The card.', ?, ?)");
  const usage = db.prepare("INSERT INTO usage (user_id, session_id, day, at, role, model, cost_micros) VALUES (?, ?, '2026-12-01', 1, 'coach', 'm', 900)");
  // Sam: two sessions with Jehovah's Witnesses, one with Islam. Ruth and the owner: one each with Jehovah's Witnesses.
  for (const [id, who, grp, at] of [
    ["s1", "sam", "jehovahs-witnesses", 100], ["s2", "sam", "jehovahs-witnesses", 200], ["s3", "sam", "islam", 300],
    ["s4", "ruth", "jehovahs-witnesses", 400], ["s5", "owner", "jehovahs-witnesses", 500],
  ] as const) {
    session.run(id, who, grp, at, at);
    card.run(id, who, grp, FIELDS, at);
    usage.run(who, id);
  }
  return { db, env };
}

const ask = (env: Env, method: string, path: string, token?: string) =>
  worker.fetch(
    new Request("https://site.test" + path, { method, headers: token ? { authorization: "Bearer " + token } : {} }),
    env,
    {} as ExecutionContext,
  );
const rows = (db: DatabaseSync, table: string) =>
  (db.prepare(`SELECT ${table === "sessions" ? "id" : "session_id"} AS id FROM ${table} ORDER BY 1`).all() as { id: string }[]).map((r) => r.id).join(" ");
type Cards = { groups: Record<string, { fields: unknown; saved_at: number | null } | null> };
const cardsOf = async (env: Env, token: string) => (await (await ask(env, "GET", "/api/cards", token)).json()) as Cards;

describe("DELETE /api/cards/<group>: start a group again", () => {
  let db: DatabaseSync, env: Env;
  beforeEach(async () => ({ db, env } = await seeded()));

  it("removes his cards and sessions for that group, and nothing else", async () => {
    const res = await ask(env, "DELETE", "/api/cards/jehovahs-witnesses", SAM);
    expect(res.status).toBe(204);
    expect(rows(db, "cards")).toBe("s3 s4 s5");
    expect(rows(db, "sessions")).toBe("s3 s4 s5");
  });

  it("leaves the group as one never begun, and his other group as it was", async () => {
    const before = await cardsOf(env, SAM);
    expect(before.groups["jehovahs-witnesses"]?.saved_at).toBe(200);
    await ask(env, "DELETE", "/api/cards/jehovahs-witnesses", SAM);
    const after = await cardsOf(env, SAM);
    expect(after.groups["jehovahs-witnesses"]).toBeNull();
    expect(after.groups.islam).toEqual(before.groups.islam);
    expect((await cardsOf(env, RUTH)).groups["jehovahs-witnesses"]?.saved_at).toBe(400);
    expect((await cardsOf(env, OWNER)).groups["jehovahs-witnesses"]?.saved_at).toBe(500);
  });

  it("ends the group's sessions, so the page starts a new one", async () => {
    expect((await ask(env, "GET", "/api/session?id=s2", SAM)).status).toBe(200);
    await ask(env, "DELETE", "/api/cards/jehovahs-witnesses", SAM);
    expect((await ask(env, "GET", "/api/session?id=s2", SAM)).status).toBe(404);
    expect((await ask(env, "GET", "/api/session?id=s3", SAM)).status).toBe(200);
  });

  it("keeps what was spent, so no allowance comes back", async () => {
    await ask(env, "DELETE", "/api/cards/jehovahs-witnesses", SAM);
    expect(rows(db, "usage")).toBe("s1 s2 s3 s4 s5");
  });

  it("is the owner's to use on his own progress, and does nothing when asked twice", async () => {
    expect((await ask(env, "DELETE", "/api/cards/jehovahs-witnesses", OWNER)).status).toBe(204);
    expect((await ask(env, "DELETE", "/api/cards/jehovahs-witnesses", OWNER)).status).toBe(204);
    expect(rows(db, "cards")).toBe("s1 s2 s3 s4");
  });

  it("refuses a group it doesn't know, a caller it doesn't know, and every group at once", async () => {
    expect((await ask(env, "DELETE", "/api/cards/no-such-group", SAM)).status).toBe(404);
    expect((await ask(env, "DELETE", "/api/cards/", SAM)).status).toBe(404);
    expect((await ask(env, "DELETE", "/api/cards", SAM)).status).toBe(404);
    expect((await ask(env, "DELETE", "/api/cards/jehovahs-witnesses")).status).toBe(401);
    expect((await ask(env, "DELETE", "/api/cards/jehovahs-witnesses", "WRONG-CODE")).status).toBe(401);
    expect(rows(db, "cards")).toBe("s1 s2 s3 s4 s5");
    expect(rows(db, "sessions")).toBe("s1 s2 s3 s4 s5");
  });
});
