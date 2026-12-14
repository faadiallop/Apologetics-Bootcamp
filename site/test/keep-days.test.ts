import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { KEEP_CONVERSATIONS_DAYS } from "../src/index";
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

describe("the site's limit on keeping a conversation", () => {
  it("C1: /api/status gives the number of days the site clears an unused conversation by", async () => {
    const { env, bound } = site();
    const res = await worker.fetch(
      new Request("https://site.test/api/status", { headers: { authorization: "Bearer " + OWNER } }),
      env,
      ctx,
    );
    const status = (await res.json()) as { keep_conversations_days: number };
    expect(status.keep_conversations_days).toBe(KEEP_CONVERSATIONS_DAYS);

    vi.useFakeTimers({ toFake: ["Date"] });
    const now = Date.UTC(2026, 11, 14, 3, 17);
    vi.setSystemTime(now);
    vi.spyOn(console, "log").mockImplementation(() => {});
    await worker.scheduled({} as ScheduledController, env);
    const clearing = bound.find(([sql]) => String(sql).startsWith("UPDATE sessions SET state = ''"));
    expect(clearing?.[1]).toBe(now - KEEP_CONVERSATIONS_DAYS * DAY_MS);
  });

  it("C1: with KEEP_CONVERSATIONS_DAYS set, /api/status gives the days the site clears by", async () => {
    const { env, bound } = site();
    const configured = { ...env, KEEP_CONVERSATIONS_DAYS: "30" } as Env;
    const res = await worker.fetch(
      new Request("https://site.test/api/status", { headers: { authorization: "Bearer " + OWNER } }),
      configured,
      ctx,
    );
    const status = (await res.json()) as { keep_conversations_days: number };

    vi.useFakeTimers({ toFake: ["Date"] });
    const now = Date.UTC(2026, 11, 14, 3, 17);
    vi.setSystemTime(now);
    vi.spyOn(console, "log").mockImplementation(() => {});
    await worker.scheduled({} as ScheduledController, configured);
    const clearing = bound.find(([sql]) => String(sql).startsWith("UPDATE sessions SET state = ''"));
    expect(status.keep_conversations_days).toBe(30);
    expect(clearing?.[1]).toBe(now - status.keep_conversations_days * DAY_MS);
  });
});
