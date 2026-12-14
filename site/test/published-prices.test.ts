import { describe, expect, it } from "vitest";
import { costMicros } from "../src/pricing";

const MILLION = 1_000_000;
const dollarsFor = (model: string, usage: Parameters<typeof costMicros>[1]) => costMicros(model, usage) / MILLION;

const PUBLISHED = {
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5, cacheWriteHour: 4 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, cacheWriteHour: 0.2 },
};

describe.each(Object.entries(PUBLISHED))("%s is charged Anthropic's published price per million tokens", (model, price) => {
  it("C1: input", () => expect(dollarsFor(model, { input_tokens: MILLION })).toBe(price.input));
  it("C1: output", () => expect(dollarsFor(model, { output_tokens: MILLION })).toBe(price.output));
  it("C1: cache read", () => expect(dollarsFor(model, { cache_read_input_tokens: MILLION })).toBe(price.cacheRead));
  it("C1: five-minute cache write", () =>
    expect(dollarsFor(model, { cache_creation_input_tokens: MILLION })).toBe(price.cacheWrite));
  it("C1: one-hour cache write", () =>
    expect(
      dollarsFor(model, { cache_creation_input_tokens: MILLION, cache_creation: { ephemeral_1h_input_tokens: MILLION } }),
    ).toBe(price.cacheWriteHour));
});
