import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";

const OWNER = "o".repeat(40);

// Enough of D1 for a sign-in and the start of a turn: nothing is paused, and writes succeed.
function env(key: string | undefined): Env {
  const statement = () => ({
    bind: () => statement(),
    first: async () => null,
    all: async () => ({ results: [] }),
    run: async () => ({ meta: { changes: 1 } }),
  });
  return { DB: { prepare: statement }, OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: key } as unknown as Env;
}

const post = (e: Env, path: string, body: unknown) =>
  worker.fetch(
    new Request("https://site.test" + path, {
      method: "POST",
      headers: { authorization: "Bearer " + OWNER, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    e,
    { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext,
  );

describe("a site with no key for the coach", () => {
  for (const key of [undefined, "", "   "]) {
    it(`refuses sign-in, saying why (key ${JSON.stringify(key)})`, async () => {
      const res = await post(env(key), "/api/signin", {});
      expect(res.status).toBe(503);
      expect(((await res.json()) as { error: string }).error).toMatch(/no key for the coach/);
    });
  }

  it("refuses a turn the same way, before any call is made", async () => {
    const res = await post(env(""), "/api/turn", { group: "islam", text: "Hello" });
    expect(res.status).toBe(503);
    expect(((await res.json()) as { reason: string }).reason).toBe("no key");
  });

  it("signs in as before when the key is set", async () => {
    expect((await post(env("sk-test"), "/api/signin", {})).status).toBe(200);
  });
});
