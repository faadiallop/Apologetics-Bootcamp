import { describe, expect, it, vi } from "vitest";
import { LIVE, LOCAL, TRAINING, site } from "./coach-turn";
import { init, post, request, result, useBridge } from "./stand-ins";

// Blueprint #391, T2, C8: a turn of several requests, seen through the site's turn endpoint and the local copy's bridge.

vi.mock("../coach.json", () => {
  const haiku = { model: "claude-haiku-5-5", effort: "low", thinking: true, helps: false };
  return { default: { training: haiku, practice: haiku } };
});

const usage = { input_tokens: 10_000, cache_read_input_tokens: 50_000, output_tokens: 0 };
// The same call three times over, before any word, and then the words.
const tool = { name: "end_round", input: { how: "he stopped it" } };
const THREE = [{ tool, usage }, { tool, usage }, { say: "Go on.", usage }];
// Each: 10,000 new at $0.10 a million and 50,000 cached at $0.01, which is the lower rate. Together they would be five times.
const USD = 0.0045;
const bridge = useBridge();

describe("C8: three requests of 60,000 tokens in one turn", () => {
  it("C8: are priced at the lower rate on the live site", async () => {
    const done = await post(site(), LIVE, TRAINING, [...THREE]);
    expect(done.sent).toHaveLength(3);
    expect(done.end.cost_usd).toBeCloseTo(USD, 6);
  });

  it("C8: are priced at the lower rate on the local copy", async () => {
    const total = { input_tokens: 30_000, cache_read_input_tokens: 150_000, output_tokens: 0 };
    bridge.play({ lines: [init("s"), ...THREE.flatMap(request), result("s", { usage: total })] });
    const done = await post(site(bridge.env()), LOCAL, TRAINING);
    expect(done.end.reply).toBe("Go on.");
    expect(done.end.cost_usd).toBeCloseTo(USD, 6);
  });
});
