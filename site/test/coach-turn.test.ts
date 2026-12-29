import { beforeEach, describe, expect, it, vi } from "vitest";
import { LIVE, LOCAL, PRACTICE, TRAINING, site, turn } from "./coach-turn";

// Blueprint #391, T1: one setting names the coach, seen through the site's turn endpoint.

const setting = vi.hoisted(() => ({}) as Record<"training" | "practice", { model: string; effort: string; thinking: boolean; helps: boolean }>);
vi.mock("../coach.json", () => ({ default: setting }));

const SONNET = { model: "claude-sonnet-5-5", effort: "low", thinking: true, helps: false };
const HAIKU = { model: "claude-haiku-5-5", effort: "medium", thinking: false, helps: false };
// The stand-in's usage is a million tokens in and a million out, which for Haiku is a long request, at five times its rates.
const SONNET_USD = 12, HAIKU_USD = 3;
const LOCAL_COPY = { COACH_ENGINE: "claude-code" };

beforeEach(() => Object.assign(setting, { training: SONNET, practice: SONNET }));

const liveAsked = (a: { model: string; output_config?: { effort: string }; thinking?: unknown }) => ({ model: a.model, effort: a.output_config?.effort, thinking: a.thinking });

describe("C2: another model, effort or thinking for one of the two", () => {
  for (const [changed, other] of [["training", "practice"], ["practice", "training"]] as const) {
    const bodies = { training: TRAINING, practice: PRACTICE };

    it(`C2: given to ${changed}, it reaches that one's live request and price, and leaves ${other} as it was`, async () => {
      setting[changed] = HAIKU;
      const mine = await turn(site(), LIVE, bodies[changed]);
      expect(mine.asked.length).toBeGreaterThan(0);
      for (const a of mine.asked) expect(liveAsked(a)).toEqual({ model: "claude-haiku-5-5", effort: "medium", thinking: { type: "disabled" } });
      expect(mine.end.cost_usd).toBeCloseTo(HAIKU_USD);
      const theirs = await turn(site(), LIVE, bodies[other]);
      expect(theirs.asked.length).toBeGreaterThan(0);
      for (const a of theirs.asked) expect(liveAsked(a)).toEqual({ model: "claude-sonnet-5-5", effort: "low", thinking: { type: "adaptive" } });
      expect(theirs.end.cost_usd).toBeCloseTo(SONNET_USD);
    });

    it(`C2: given to ${changed}, it reaches the local copy for that one, and leaves ${other} as it was`, async () => {
      setting[changed] = HAIKU;
      const mine = await turn(site(LOCAL_COPY), LOCAL, bodies[changed]);
      expect(mine.asked.map((a) => [a.model, a.effort, a.thinking])).toEqual([["claude-haiku-5-5", "medium", false]]);
      expect(mine.end.cost_usd).toBeCloseTo(HAIKU_USD);
      const theirs = await turn(site(LOCAL_COPY), LOCAL, bodies[other]);
      expect(theirs.asked.map((a) => [a.model, a.effort, a.thinking])).toEqual([["claude-sonnet-5-5", "low", true]]);
    });
  }

  it("C2: thinking turned off for Sonnet, which refuses that, stops the turn before anything is asked", async () => {
    setting.training = { ...SONNET, thinking: false };
    const done = await turn(site(), LIVE, TRAINING);
    expect(done.status).toBe(503);
    expect(done.end.reason).toBe("coach-down");
    expect(done.asked).toEqual([]);
  });
});
