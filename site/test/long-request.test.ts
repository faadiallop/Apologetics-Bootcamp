import { describe, expect, it } from "vitest";
import { costMicros } from "../src/pricing";

// Blueprint #391, T2, C7: a long request of Haiku's, seen through the site's cost of a request.

const HAIKU = "claude-haiku-5-5", SONNET = "claude-sonnet-5-5";
// 100,000 tokens of input, cached ones included.
const AT = { input_tokens: 40_000, cache_read_input_tokens: 50_000, cache_creation_input_tokens: 10_000, cache_creation: { ephemeral_1h_input_tokens: 4_000 }, output_tokens: 1_000 };
// At the lower price, in millionths of a dollar: new, cached, written for five minutes, for an hour, output.
const AT_MICROS = 4_000 + 500 + 750 + 800 + 500;

describe("C7: a request of more than 100,000 tokens of input", () => {
  it("C7: one of exactly 100,000 is at the lower price", () => expect(costMicros(HAIKU, AT)).toBe(AT_MICROS));

  for (const [kind, more] of [["new", "input_tokens"], ["cached", "cache_read_input_tokens"], ["written", "cache_creation_input_tokens"]] as const)
    it(`C7: one more ${kind} token puts the whole request at five times every rate`, () => {
      const over = { ...AT, [more]: AT[more] + 1 };
      const oneMore = { input_tokens: 0.1, cache_read_input_tokens: 0.01, cache_creation_input_tokens: 0.125 }[more];
      expect(costMicros(HAIKU, over)).toBe(Math.ceil((AT_MICROS + oneMore) * 5));
      expect(costMicros(HAIKU + "-20261215", over)).toBe(Math.ceil((AT_MICROS + oneMore) * 5));
    });

  it("C7: Sonnet's price is as it was, however long the request", () => {
    expect(costMicros(SONNET, { input_tokens: 1_000_000, output_tokens: 1_000_000 })).toBe(12_000_000);
  });
});
