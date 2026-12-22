import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { herTurns, outcomeOf, readFound, words } from "../src/ending-parts.mjs";

// The answer check's cases (rounds/point-check-cases.json), which test/point-check-live.test.ts asks, checked for
// nothing: each names a kept conversation, and each yes a line of hers that gives the answer.

type Case = { talk: string; answer: string; gave: boolean; set: number; in?: string };
const { cases, talks } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "point-check-cases.json"), "utf8")) as { cases: Case[]; talks: Record<string, { from: string; lines: string[] }> };
const hers = (talk: string) => herTurns(talks[talk].lines).flatMap((t) => t.lines.map((l) => l.text));

describe("the answer check's cases", () => {
  it("are, in each set, 20 answers she gave and 20 she did not, and none is in both sets", () => {
    for (const set of [1, 2]) for (const gave of [true, false]) expect(cases.filter((c) => c.set === set && c.gave === gave), `${set}, ${gave}`).toHaveLength(20);
    expect(new Set(cases.map((c) => `${c.talk}|${c.answer}`)).size).toBe(80);
  });

  it("name for each yes a piece of a line of hers, and for a no none", () => {
    for (const c of cases) {
      if (c.gave) expect(hers(c.talk).some((l) => l.toLowerCase().includes(c.in!.toLowerCase())), c.answer).toBe(true);
      else expect(c.in, c.answer).toBeUndefined();
    }
  });

  // The mark: telling her she left out what she said is the worst fault the coaching can have. Recorded, so it is free.
  it("were never told to her as left out when she gave the answer, in the two tests of the check", () => {
    const { asked } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "point-check-runs.json"), "utf8")) as { asked: (Case & { said: string[] })[] };
    const key = (c: Case) => `${c.set}|${c.talk}|${c.answer}|${c.gave}`;
    expect(asked.map(key).sort()).toEqual(cases.map(key).sort());
    const left = asked.filter((a) => outcomeOf(a.said.map(readFound)) === "left");
    expect(left.filter((a) => a.gave)).toEqual([]);
    expect(left).toHaveLength(27);
  });

  it("hold the conversations as the check reads them: his lines and hers, and no scene, hint or note", () => {
    for (const [name, { lines }] of Object.entries(talks)) {
      expect(cases.some((c) => c.talk === name), name).toBe(true);
      for (const l of lines) {
        expect(l, name).toMatch(/^(?:Trainee|Member): \S/);
        expect(l, name).not.toMatch(/<\/?member>|Coach here|Site note|in brackets/);
      }
      expect(words(lines.join(" ")).length, name).toBeGreaterThan(300);
    }
  });
});
