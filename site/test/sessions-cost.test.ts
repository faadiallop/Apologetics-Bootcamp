import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";

const OWNER = "o".repeat(40);

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "schema.sql"), "utf8"));
  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...given: unknown[]) => statement(sql, given),
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
  });
  return { db, env: { DB: { prepare: (sql: string) => statement(sql) }, OWNER_TOKEN: OWNER } as unknown as Env };
}

describe("6: the sessions list counts what hearing cost", () => {
  it("adds each session's hearing to its cost, and gives the hearing on its own", async () => {
    const { db, env } = database();
    db.prepare("INSERT INTO sessions (id, user_id, grp, state, turns, cost_micros, created_at, updated_at) VALUES (?, 'sam', 'islam', '{}', 4, ?, ?, ?)")
      .run("s1", 200_000, 1, 1);
    db.prepare("INSERT INTO sessions (id, user_id, grp, state, turns, cost_micros, created_at, updated_at) VALUES (?, 'sam', 'islam', '{}', 2, ?, ?, ?)")
      .run("s2", 100_000, 2, 2);
    const usage = db.prepare("INSERT INTO usage (user_id, session_id, day, at, role, model, cost_micros) VALUES (?, ?, '2026-12-14', 1, ?, 'm', ?)");
    usage.run("sam", "s1", "coach", 200_000);
    usage.run("sam", "s1", "listen", 30_000);
    usage.run("sam", "s1", "listen", 20_000);
    usage.run("ruth", "s1", "listen", 70_000);
    usage.run("sam", "s2", "coach", 100_000);

    const res = await worker.fetch(
      new Request("https://site.test/api/admin/sessions?user=sam", { headers: { authorization: "Bearer " + OWNER } }),
      env,
      { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext,
    );
    const { sessions } = (await res.json()) as { sessions: { id: string; cost_usd: number; hearing_usd: number }[] };
    const byId = Object.fromEntries(sessions.map((s) => [s.id, s]));

    expect(byId.s1).toMatchObject({ cost_usd: 0.25, hearing_usd: 0.05 });
    expect(byId.s2).toMatchObject({ cost_usd: 0.1, hearing_usd: 0 });
  });
});
