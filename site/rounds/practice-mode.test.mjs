import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseRound, roundProblems } from "./round-file.mjs";
import { PRACTICE_TOPICS } from "../src/practice";

// Blueprint 344, T2: C16, C17, C18 and C20 are proved by one site round, practice-mode, run by hand
// with a $1.50 cap. This checks that the round can be run as written, and starts a practice conversation.

const here = dirname(fileURLToPath(import.meta.url));
const round = parseRound(readFileSync(join(here, "practice-mode.md"), "utf8"));

describe("the practice-mode round (C16, C17, C18, C20)", () => {
  it("is graded, with a $1.50 cap", () => {
    expect(roundProblems(round)).toEqual([]);
    expect(round.tester).toBe(false);
    expect(round.cap).toBe(1.5);
    expect(round.statements.length).toBeGreaterThanOrEqual(4);
  });

  it("starts a practice conversation on one of its group's topics, and brings no card", () => {
    expect(PRACTICE_TOPICS[round.group].map((t) => t.id)).toContain(round.practiceTopic);
    expect(round.card).toBe("");
    expect(round.practice).toBe(false);
  });

  it("has its trainee call time out once, and stop with [END] once coached", () => {
    expect(round.trainee).toMatch(/time out/i);
    expect(round.trainee).toContain("[END]");
  });

  it("leaves rounds that name no practice topic training as before", () => {
    expect(parseRound(readFileSync(join(here, "short-round.md"), "utf8")).practiceTopic).toBe("");
  });
});
