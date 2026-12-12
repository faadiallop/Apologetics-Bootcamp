import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";
import { usedUpToday } from "../src/stream";

const OWNER = "o".repeat(40);
// Workers AI's own words when the day's free neurons are spent, as it answered on Dec 2, 2026.
const SPENT = "AiError: 4006: you have used up your daily free allocation of 10,000 neurons, please upgrade to Cloudflare's Workers Paid plan if you would like to continue usage.";

// Enough of D1 for the owner to be heard: nothing is paused, nothing spent, and writes succeed.
function env(fails: string): Env {
  const statement = () => ({
    bind: () => statement(),
    first: async () => null,
    all: async () => ({ results: [] }),
    run: async () => ({ meta: { changes: 1 } }),
  });
  const AI = { run: async () => { throw new Error(fails); } };
  return { DB: { prepare: statement }, OWNER_TOKEN: OWNER, AI } as unknown as Env;
}

// One second of silence, long enough to be sent to the speech model.
const hearOnce = (e: Env) =>
  worker.fetch(
    new Request("https://site.test/api/listen", {
      method: "POST",
      headers: { authorization: "Bearer " + OWNER, "content-type": "application/octet-stream" },
      body: new Uint8Array(32_000),
    }),
    e,
    { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext,
  );

describe("when the site's hearing fails", () => {
  it("says the day's free hearing is spent, so the page need not ask him to say it again", async () => {
    const res = await hearOnce(env(SPENT));
    expect(res.status).toBe(429);
    expect(((await res.json()) as { reason: string }).reason).toBe("hearing-day");
  });

  it("calls any other failure unheard, which the page asks him to say again", async () => {
    const res = await hearOnce(env("AiError: 3043: Transcription failed: CUDA failed with error out of memory"));
    expect(res.status).toBe(502);
    expect(((await res.json()) as { reason: string }).reason).toBe("unheard");
  });

  it("knows the spent day by its code or its words, and nothing else by them", () => {
    expect(usedUpToday(SPENT)).toBe(true);
    expect(usedUpToday('{"internalCode":4006,"httpCode":429}')).toBe(true);
    expect(usedUpToday("Binding AI needs to be run remotely")).toBe(false);
    expect(usedUpToday("The speech model gave no socket (500).")).toBe(false);
  });
});
