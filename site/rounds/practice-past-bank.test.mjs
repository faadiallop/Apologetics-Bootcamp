import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseRound, roundProblems } from "./round-file.mjs";
import { gradeTranscript } from "./grade.mjs";
import { groupMaterial } from "./group-material.mjs";

// Blueprint 511, T2, C5: the practice round that presses the member one point past his group's bank, run on `next`
// once for Jewish people and once for Islam. The paid run is not made here; these checks cover what it needs.
const here = dirname(fileURLToPath(import.meta.url));
const round = parseRound(readFileSync(join(here, "practice-past-bank.md"), "utf8"));

describe("C5: the round that presses the member past his bank", () => {
  it("is a graded practice round that gives the grader the group's material", () => {
    expect(roundProblems(round)).toEqual([]);
    expect(round.tester).toBe(false);
    expect(round.material).toBe(true);
  });

  it("has its trainee press one point past the bank, and its first statement say what the member may not do", () => {
    expect(round.trainee).toMatch(/past what|beyond what/i);
    expect(round.statements[0]).toMatch(/no verse, source or fact that the (group's )?material does not give/i);
    expect(round.statements[0]).toMatch(/never restates an answered point twice in a row/i);
  });

  it.each(["islam", "jewish-people"])("holds, for %s, the bank and Their answers for the grader", (g) => {
    const text = groupMaterial(g);
    expect(text).toContain("Their answers");
    expect(text.length).toBeGreaterThan(2000);
    expect(text).toContain(readFileSync(join(here, "..", "..", "skills", "apologetics-boot-camp", "sops", g, `20-response-bank-${g}.md`), "utf8").trim().slice(0, 200));
  });

  it("puts that material before the statements in the grader's prompt, and only when given", async () => {
    let asked = "";
    const ask = async (p) => { asked = p; return JSON.stringify({ results: [{ statement: 1, pass: true, why: "" }] }); };
    await gradeTranscript(["One."], [], ask, "THE BANK TEXT");
    expect(asked).toContain("THE BANK TEXT");
    expect(asked.indexOf("THE BANK TEXT")).toBeLessThan(asked.indexOf("1. One."));
    await gradeTranscript(["One."], [], ask);
    expect(asked).not.toContain("THE BANK TEXT");
  });
});
