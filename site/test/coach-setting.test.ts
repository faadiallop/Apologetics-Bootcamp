import { describe, expect, it, vi } from "vitest";
import { coachRequest } from "../src/anthropic";
import { checkCoach } from "../src/coach-name.mjs";
import { checkRequest } from "../src/coach-down";
import { costMicros } from "../src/pricing";

// Blueprint #391, T1: one setting names the coach. The tests run with the setting as it ships (test/pinned-coach.ts).

const TODAY = { model: "claude-sonnet-5-5", max_tokens: 16000, output_config: { effort: "low" }, thinking: { type: "adaptive" } };

describe("C1: with the setting as it ships", () => {
  it("C1: the coach's request is what it was, in training and in practice", () => {
    for (const mode of ["training", "practice"] as const) {
      const { system: _system, tools: _tools, ...rest } = coachRequest("islam", mode, "coach");
      expect(rest).toEqual(TODAY);
    }
  });

  it("C1: the deploy's check of the coach asks as it did", () => {
    for (const mode of ["training", "practice"] as const) {
      const { system: _system, tools: _tools, messages: _messages, ...rest } = checkRequest(mode);
      expect(rest).toEqual({ ...TODAY, max_tokens: 64, cache_control: { type: "ephemeral" } });
    }
  });

  it("C1: its price is what it was, with or without a date on the model's name", () => {
    const usage = { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 10000, cache_creation_input_tokens: 1000, cache_creation: { ephemeral_1h_input_tokens: 500 } };
    expect(costMicros("claude-sonnet-5-5", usage)).toBe(7250);
    expect(costMicros("claude-sonnet-5-5-20261215", usage)).toBe(7250);
    expect(costMicros("claude-haiku-5-5-20261215", usage)).toBe(Math.ceil(100 + 50 + 100 + 62.5 + 100));
  });

  it("C1: the repo's own setting is one the site can read, whatever it says", async () => {
    const { default: kept } = await vi.importActual<{ default: Record<string, unknown> }>("../coach.json");
    expect(Object.keys(kept).sort()).toEqual(["practice", "training"]);
    for (const mode of ["training", "practice"]) expect(() => checkCoach(kept[mode])).not.toThrow();
  });
});
