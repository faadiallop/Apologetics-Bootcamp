import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";

const OWNER = "o".repeat(40);
const DAY_MS = 86_400_000;

function site() {
  const bound: unknown[][] = [];
  const statement = (sql: string) => {
    const s = {
      bind: (...args: unknown[]) => { bound.push([sql, ...args]); return s; },
      first: async () => null,
      all: async () => ({ results: [] }),
      run: async () => ({ meta: { changes: 0 } }),
    };
    return s;
  };
  const env = { DB: { prepare: statement }, OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "key" } as unknown as Env;
  return { env, bound };
}

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

afterEach(() => vi.useRealTimers());

// What /api/status gives for the limit, and what the daily job bound to its clearing, if it cleared.
async function limitAndClearing(env: Env, bound: unknown[][], now: number) {
  const res = await worker.fetch(
    new Request("https://site.test/api/status", { headers: { authorization: "Bearer " + OWNER } }),
    env,
    ctx,
  );
  const status = (await res.json()) as { keep_conversations_days: number | null };
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  vi.spyOn(console, "log").mockImplementation(() => {});
  await worker.scheduled({} as ScheduledController, env);
  const clearing = bound.find(([sql]) => String(sql).startsWith("UPDATE sessions SET state = ''"));
  return { days: status.keep_conversations_days, clearing };
}

describe("the site's limit on keeping a conversation", () => {
  const now = Date.UTC(2026, 11, 14, 3, 17);

  it.each([undefined, "0", "", "none"])(
    "C1: with KEEP_CONVERSATIONS_DAYS %j, /api/status gives no limit and the daily job clears nothing",
    async (setting) => {
      const { env, bound } = site();
      const { days, clearing } = await limitAndClearing({ ...env, KEEP_CONVERSATIONS_DAYS: setting } as Env, bound, now);
      expect(days).toBeNull();
      expect(clearing).toBeUndefined();
    },
  );

  it("C1: with KEEP_CONVERSATIONS_DAYS set to a number, /api/status gives the days the site clears by", async () => {
    const { env, bound } = site();
    const { days, clearing } = await limitAndClearing({ ...env, KEEP_CONVERSATIONS_DAYS: "30" } as Env, bound, now);
    expect(days).toBe(30);
    expect(clearing?.[1]).toBe(now - 30 * DAY_MS);
  });

  it("the site's own setting keeps conversations for good", async () => {
    const { readFileSync } = await import("node:fs");
    const setting = /"KEEP_CONVERSATIONS_DAYS":\s*"([^"]*)"/.exec(readFileSync("wrangler.jsonc", "utf8"))?.[1];
    const { env, bound } = site();
    const { days, clearing } = await limitAndClearing({ ...env, KEEP_CONVERSATIONS_DAYS: setting } as Env, bound, now);
    expect(days).toBeNull();
    expect(clearing).toBeUndefined();
  });
});
