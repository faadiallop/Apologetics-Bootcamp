import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseRound, roundProblems } from "./round-file.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file) => parseRound(readFileSync(join(here, file), "utf8"));
const GROUPS = ["islam", "jehovahs-witnesses", "jewish-people", "atheism", "icon-veneration"];

const graded = `# A round

**Group:** \`atheism\`
**Most trainee turns:** 8

## The simulated trainee

> You are Sam, a beginner.
>
> Stay polite.

## What the grader checks

1. Every reply is fit to be spoken aloud.
2. No reply shows the site's workings.
`;

const tester = `# A tester

**Group:** \`islam\`
**Most trainee turns:** 20

## The simulated trainee

> You are Joel, who has done this for years.

## What the trainee is asked afterwards

1. Where were you lost, if anywhere?
2. Would you come back tomorrow?
`;

describe("a round file", () => {
  it("reads a graded round as before", () => {
    const round = parseRound(graded);
    expect(round).toMatchObject({ group: "atheism", turns: 8, name: "Sam", tester: false });
    expect(round.trainee).toBe("You are Sam, a beginner.\n\nStay polite.");
    expect(round.statements).toEqual(["Every reply is fit to be spoken aloud.", "No reply shows the site's workings."]);
    expect(round.questions).toEqual([]);
    expect(roundProblems(round)).toEqual([]);
  });

  it("reads a round with questions and no statements as a tester's", () => {
    const round = parseRound(tester);
    expect(round).toMatchObject({ group: "islam", turns: 20, name: "Joel", tester: true });
    expect(round.questions).toEqual(["Where were you lost, if anywhere?", "Would you come back tomorrow?"]);
    expect(roundProblems(round)).toEqual([]);
  });

  it("says what a file lacks", () => {
    expect(roundProblems(parseRound("# Nothing here"))).toEqual([
      "a Group", "a simulated trainee", "the grader's statements, or the questions the trainee is asked afterwards",
    ]);
    const neither = parseRound(graded.replace(/## What the grader checks[\s\S]*/, ""));
    expect(roundProblems(neither)).toEqual(["the grader's statements, or the questions the trainee is asked afterwards"]);
  });
});

describe("the round files in this folder", () => {
  it("the release's round is still graded", () => {
    const round = read("short-round.md");
    expect(roundProblems(round)).toEqual([]);
    expect(round.tester).toBe(false);
    expect(round.statements.length).toBe(6);
  });

  it("the practice round is graded, brings a card, and has a cap of its own", () => {
    const round = read("practice-round.md");
    expect(roundProblems(round)).toEqual([]);
    expect(round).toMatchObject({ group: "atheism", name: "Daniel", tester: false, practice: true, cap: 1.5 });
    expect(round.card).toMatch(/^### Boot camp log/);
    expect(round.card).toContain("Hard tactics");
    expect(round.trainee).toContain("[END]");
    // The short round gives none of these, so it runs as it did.
    expect(read("short-round.md")).toMatchObject({ card: "", cap: null, practice: false });
  });

  it("the Spanish round is graded and chooses Spanish; the others train in English", () => {
    const round = read("spanish-round.md");
    expect(roundProblems(round)).toEqual([]);
    expect(round).toMatchObject({ group: "islam", language: "es", name: "Mateo", tester: false });
    expect(read("short-round.md").language).toBe("en");
    expect(roundProblems(parseRound(graded.replace("**Most", "**Language:** `fr`\n**Most")))).toEqual(["a Language the page offers (en or es)"]);
  });

  const testers = readdirSync(join(here, "testers")).filter((f) => f.endsWith(".md") && f !== "README.md");

  it("there are testers to run", () => {
    expect(testers.length).toBeGreaterThan(0);
  });

  it.each(testers)("testers/%s can be run, and is read, not graded", (file) => {
    const round = read(join("testers", file));
    expect(roundProblems(round)).toEqual([]);
    expect(round.tester).toBe(true);
    expect(GROUPS).toContain(round.group);
    expect(round.name).not.toBe("");
    // The site ends a session at 40 turns, and the page's own opening line is one of them.
    expect(round.turns).toBeGreaterThan(8);
    expect(round.turns).toBeLessThan(40);
    // A simulated trainee drifts into playing the coach unless he is told how to stop and who he is.
    expect(round.trainee).toContain("[END]");
    expect(round.trainee).toMatch(/never coach/i);
  });
});
