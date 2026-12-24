import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { claimPlace, leadUp } from "../src/ending-parts.mjs";

// The fit check's cases (rounds/fit-cases.json), which test/fit-check-live.test.ts asks, checked for nothing: each gives
// the check what the site gives it, his words in whole sentences and the lines they stand in.

type Case = { lines: string[]; claim: string; answer: string; replies: boolean; from: string };
const { cases } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "fit-cases.json"), "utf8")) as { cases: Case[] };

describe("the fit check's cases", () => {
  it("are 12 answers to his words and 10 to another claim, one of them the fault the check is for", () => {
    expect(cases.filter((c) => c.replies)).toHaveLength(12);
    expect(cases.filter((c) => !c.replies)).toHaveLength(10);
    expect(cases.filter((c) => !c.replies && c.from.includes("the fault this check is for"))).toHaveLength(1);
  });

  it("quote his words as the site does, from the last of the lines given", () => {
    for (const c of cases) {
      const at = c.lines.length - 1;
      expect(claimPlace(c.claim, [c.lines[at]])?.quote, c.claim).toBe(c.claim);
      expect(leadUp(c.lines, at)).toEqual(c.lines);
      for (const l of c.lines) expect(l).toMatch(/^(?:Trainee|Member): \S/);
    }
  });
});
