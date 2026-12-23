import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";
import { roundCost } from "../rounds/round-cost.mjs";

// Release run 51202183594 (Dec 22, 2026): the site round's second try ran its turns from 23:59:12 to 00:00:01 UTC and
// read its cost after midnight from the trainee's spending "today", which the site counts by the UTC day: $0.00, so
// "The site recorded what the round cost" failed, and the release stopped. A round's cost is now read from its own
// sessions (rounds/round-cost.mjs).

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

const ownerAsks = async (env: Env, path: string) => {
  const res = await worker.fetch(new Request("https://site.test" + path, { headers: { authorization: "Bearer " + OWNER } }), env,
    { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext);
  return res.json() as Promise<Record<string, unknown>>;
};

afterEach(() => vi.useRealTimers());

describe("a round's cost", () => {
  it("is all its turns spent, though the round ran past midnight on the site's clock", async () => {
    const { db, env } = database();
    db.prepare("INSERT INTO users (id, name, code_hash, active, created_at) VALUES ('sam', 'Site round', 'h', 1, 1)").run();
    db.prepare("INSERT INTO sessions (id, user_id, grp, state, turns, cost_micros, created_at, updated_at) VALUES ('s1', 'sam', 'atheism', '{}', 9, 470000, 1, 1)").run();
    const usage = db.prepare("INSERT INTO usage (user_id, session_id, day, at, role, model, cost_micros) VALUES ('sam', 's1', ?, 1, ?, 'm', ?)");
    usage.run("2026-12-22", "coach", 470_000);
    usage.run("2026-12-22", "listen", 20_000);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-23T00:00:14Z"));

    const { users } = (await ownerAsks(env, "/api/admin/users")) as { users: { name: string; today_usd: number }[] };
    expect(users.find((u) => u.name === "Site round")?.today_usd).toBe(0);

    const { sessions } = (await ownerAsks(env, "/api/admin/sessions?user=sam")) as { sessions: { cost_usd: number }[] };
    expect(roundCost(sessions)).toBe(0.49);
  });

  it("adds up every session of the round, and is nothing when there are none", () => {
    expect(roundCost([{ cost_usd: 0.3 }, { cost_usd: 0.19 }])).toBe(0.49);
    expect(roundCost(undefined)).toBe(0);
  });
});
