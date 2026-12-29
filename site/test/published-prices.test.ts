import { describe, expect, it } from "vitest";
import { costMicros } from "../src/pricing";

const MILLION = 1_000_000;
const dollarsFor = (model: string, usage: Parameters<typeof costMicros>[1]) => costMicros(model, usage) / MILLION;
// Haiku's price is for a request of no more than 100,000 tokens of input (test/long-request.test.ts has the longer).
const TOKENS: Record<string, number> = { "claude-haiku-5-5": 100_000 };

const PUBLISHED = {
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5, cacheWriteHour: 4 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, cacheWriteHour: 0.2 },
};

describe.each(Object.entries(PUBLISHED))("%s is charged Anthropic's published price per million tokens", (model, price) => {
  const sent = TOKENS[model] ?? MILLION;
  const perMillion = (usage: Parameters<typeof costMicros>[1]) => dollarsFor(model, usage) * (MILLION / sent);
  it("C1: input", () => expect(perMillion({ input_tokens: sent })).toBe(price.input));
  it("C1: output", () => expect(perMillion({ output_tokens: sent })).toBe(price.output));
  it("C1: cache read", () => expect(perMillion({ cache_read_input_tokens: sent })).toBe(price.cacheRead));
  it("C1: five-minute cache write", () =>
    expect(perMillion({ cache_creation_input_tokens: sent })).toBe(price.cacheWrite));
  it("C1: one-hour cache write", () =>
    expect(
      perMillion({ cache_creation_input_tokens: sent, cache_creation: { ephemeral_1h_input_tokens: sent } }),
    ).toBe(price.cacheWriteHour));
});
