import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";

const OWNER = "o".repeat(40);

// Enough of D1 for a sign-in: nothing is paused, and writes succeed. No key for the coach.
function env(): Env {
  const statement = () => ({
    bind: () => statement(),
    first: async () => null,
    all: async () => ({ results: [] }),
    run: async () => ({ meta: { changes: 1 } }),
  });
  return { DB: { prepare: statement }, OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "", COACH_ENGINE: "claude-code" } as unknown as Env;
}

const signIn = (origin: string) =>
  worker.fetch(
    new Request(origin + "/api/signin", { method: "POST", headers: { authorization: "Bearer " + OWNER, "content-type": "application/json" }, body: "{}" }),
    env(),
    { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext,
  );

describe("the coach on the owner's subscription (COACH_ENGINE = claude-code)", () => {
  it("is obeyed on this machine, where the site needs no key for the coach", async () => {
    expect((await signIn("http://127.0.0.1:8787")).status).toBe(200);
    expect((await signIn("http://localhost:8787")).status).toBe(200);
  });

  it("is never obeyed at any other address, so the live site cannot run on it", async () => {
    const res = await signIn("https://bootcamp-site.example.workers.dev");
    expect(res.status).toBe(503);
    expect(((await res.json()) as { reason: string }).reason).toBe("no key");
  });
});
