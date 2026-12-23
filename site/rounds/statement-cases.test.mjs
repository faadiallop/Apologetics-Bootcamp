import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseRound } from "./round-file.mjs";

// The kept endings a practice round's grader must call for statement 7 (rounds/statement-cases.json). This checks the
// cases themselves, for nothing; asking the grader about them is paid.
const here = dirname(fileURLToPath(import.meta.url));
const { talks, cases } = JSON.parse(readFileSync(join(here, "statement-cases.json"), "utf8"));
const statements = parseRound(readFileSync(join(here, "practice-sample.md"), "utf8")).statements;
const SENTENCE = "The answer it gives is an answer to the claim it takes up, not to another point of his.";

describe("the statement cases", () => {
  it("test the sentence the owner approved, which statement 7 holds word for word", () => {
    expect(statements[6]).toContain(SENTENCE);
    expect(cases.every((c) => c.statement === 7)).toBe(true);
  });

  it("hold at least one ending that must pass and one that must fail, each on a kept talk with its reason", () => {
    expect(cases.some((c) => c.expect === "pass")).toBe(true);
    expect(cases.some((c) => c.expect === "fail")).toBe(true);
    for (const c of cases) {
      expect(talks[c.talk], c.name).toBeTruthy();
      expect(c.why, c.name).toBeTruthy();
      expect(c.last, c.name).toMatch(/^<member>.*<\/member> Coach here\./);
    }
  });

  it("quote, in each coaching, a claim the member made word for word", () => {
    const his = talks.eyal.lines.filter((l) => l.speaker === "site").map((l) => l.text).join(" ");
    for (const c of cases) {
      const claim = c.last.match(/One claim he made was, "([^"]+)"/)?.[1];
      expect(claim && his.includes(claim), c.name).toBe(true);
    }
  });

  it("differ, in the must-fail case without words to try, only in what the new sentence fails", () => {
    const [kept, noTry, fits] = cases;
    expect(kept.last).toContain("Next time, you could try saying");
    expect(noTry.last).not.toMatch(/Next time|try something like/);
    expect(fits.last).not.toMatch(/Next time|try something like/);
    expect(noTry.last.replace(/One claim he made was, "[^"]+"/, "")).toBe(fits.last.replace(/One claim he made was, "[^"]+"/, ""));
  });
});
