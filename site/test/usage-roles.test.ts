import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";
import { LEGACY_USAGE_ROLES, USAGE_ROLES } from "../src/pricing";

const OWNER = "o".repeat(40);
const LOCAL = "http://127.0.0.1:8787";

interface Written {
  sql: string;
  args: unknown[];
}

function roleOf({ sql, args }: Written): unknown {
  const m = /INSERT INTO usage\s*\(([^)]*)\)\s*VALUES\s*\(([^)]*)\)/i.exec(sql);
  if (!m) throw new Error("An insert into usage the test cannot read: " + sql);
  const columns = m[1].split(",").map((c) => c.trim());
  const values = m[2].split(",").map((v) => v.trim());
  const at = columns.indexOf("role");
  const value = values[at];
  const literal = /^'(.*)'$/.exec(value);
  if (literal) return literal[1];
  const numbered = /^\?(\d+)$/.exec(value);
  if (numbered) return args[Number(numbered[1]) - 1];
  if (value === "?") return args[values.slice(0, at).filter((v) => v === "?").length];
  throw new Error("A role value the test cannot read: " + value);
}

function fakeEnv(written: Written[], extra: Partial<Env>): Env {
  const keep = (s: Written) => {
    if (/INSERT INTO usage\b/i.test(s.sql)) written.push(s);
  };
  const statement = (sql: string, args: unknown[] = []) => {
    const s = {
      sql,
      args,
      bind: (...given: unknown[]) => statement(sql, given),
      first: async () => null,
      all: async () => ({ results: [] }),
      run: async () => {
        keep(s);
        return { meta: { changes: 1 } };
      },
    };
    return s;
  };
  const DB = {
    prepare: (sql: string) => statement(sql),
    batch: async (all: Written[]) => all.map((s) => (keep(s), { results: [], meta: { changes: 1 } })),
  };
  return { DB, OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "", ...extra } as unknown as Env;
}

const ctx = () => {
  const waiting: Promise<unknown>[] = [];
  return {
    waiting,
    ctx: { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext,
  };
};

async function coachTurn(written: Written[]) {
  const answer = {
    model: "claude-sonnet-5-5",
    usage: { input_tokens: 10, output_tokens: 5 },
    stop_reason: "end_turn",
    content: [{ type: "text", text: "Welcome." }],
  };
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ text: "Welcome." }) + "\n" + JSON.stringify({ done: answer }) + "\n"));
  const e = fakeEnv(written, { COACH_ENGINE: "claude-code", COACH_BRIDGE_URL: "http://bridge.test" });
  const c = ctx();
  const res = await worker.fetch(
    new Request(LOCAL + "/api/turn", {
      method: "POST",
      headers: { authorization: "Bearer " + OWNER, "content-type": "application/json" },
      body: JSON.stringify({ group: "islam", text: "Hello" }),
    }),
    e,
    c.ctx,
  );
  expect(res.status).toBe(200);
  const events = await res.text();
  await Promise.all(c.waiting);
  expect(events).toContain('"status":200');
}

async function listen(written: Written[]) {
  const AI = { run: async (model: string) => (model.includes("whisper") ? { text: "I'm here." } : { is_complete: true, probability: 0.9 }) };
  const c = ctx();
  const res = await worker.fetch(
    new Request(LOCAL + "/api/listen", {
      method: "POST",
      headers: { authorization: "Bearer " + OWNER, "content-type": "application/octet-stream", "x-session": "s1" },
      body: new Uint8Array(32_000),
    }),
    fakeEnv(written, { AI } as unknown as Partial<Env>),
    c.ctx,
  );
  expect(res.status).toBe(200);
  await Promise.all(c.waiting);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("C1: the roles the site writes to the usage table", () => {
  it("names coach, listen and ahead as the roles it writes, and router and member as legacy", () => {
    expect([...USAGE_ROLES].sort()).toEqual(["ahead", "coach", "listen"]);
    expect([...LEGACY_USAGE_ROLES].sort()).toEqual(["member", "router"]);
  });

  it("writes only allowed roles, never a legacy one, for a coach turn and a listen", async () => {
    const written: Written[] = [];
    await coachTurn(written);
    await listen(written);
    const roles = written.map(roleOf);
    expect(roles).toContain("coach");
    expect(roles).toContain("listen");
    for (const role of roles) {
      expect(USAGE_ROLES as readonly unknown[]).toContain(role);
      expect(LEGACY_USAGE_ROLES as readonly unknown[]).not.toContain(role);
    }
  });
});
