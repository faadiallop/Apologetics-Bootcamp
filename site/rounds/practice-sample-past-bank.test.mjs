import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseRound, roundProblems } from "./round-file.mjs";
import { gradeTranscript } from "./grade.mjs";
import { groupMaterial, topicRows } from "./group-material.mjs";
import { fillPractice } from "./practice-sample.mjs";
import { withSpent } from "./claude-cli.mjs";
import { PRACTICE_TOPICS, moreFor, personas } from "../src/practice";

// Blueprint 511, T2, C5: the practice round that presses the member one point past his group's bank, run on `next`
// once for Jewish people and once for Islam. The paid run is not made here; these checks cover what it needs.
const here = dirname(fileURLToPath(import.meta.url));
const round = parseRound(readFileSync(join(here, "practice-sample.md"), "utf8"));

describe("C5: the round that presses the member past his bank", () => {
  it("is a graded practice round that gives the grader the group's material", () => {
    expect(roundProblems(round)).toEqual([]);
    expect(round.tester).toBe(false);
    expect(round.material).toBe(true);
  });

  it("has its trainee press one point past the bank, and its first statement say what the member may not do", () => {
    expect(round.trainee).toMatch(/past what|beyond what/i);
    expect(round.statements[0]).toMatch(/rests no argument on a verse, source or fact that the group's material does not give, makes none up, misquotes none/);
    expect(round.statements[0]).toMatch(/never restates an answered point twice in a row/i);
  });

  // Release run 51723506915 failed a Jehovah's Witness, twice, for "calling himself the door or the vine", which a real
  // one would say. The owner let him mention a true verse or a well-known fact in passing (Dec 25, 2026), and no more.
  it("lets a true verse or a well-known fact pass in passing, and still fails the faults it was written for", () => {
    const rule = round.statements[0];
    expect(rule).toMatch(/one that only says or pictures a point the material does give him passes, even where Grace could answer it/);
    for (const fault of [/fails if it is untrue or misquoted, if it is a fact few people would know, or if it makes a point that no row makes/,
      /an argument that no row or answer makes, even one that names no verse, source or fact/, /give an answer of the trainee's as his own before she has/]) expect(rule).toMatch(fault);
    expect(groupMaterial("atheism")).toMatch(/makes the point of one of those answers, or of part of one, gives the trainee's answer as his own, which is never a mention in passing/);
  });

  // The same run: one of the two askings of the search missed her answer, so the site rightly said nothing of her try,
  // and the grader failed the coaching for it, which it could not know.
  it("judges what the coaching says of her second try by what the transcript shows", () => {
    const coaching = round.statements.find((s) => s.startsWith("The coaching takes up"));
    expect(coaching).toMatch(/says nothing of her try passes; one that quotes her try back to her in words that do not give the answer fails/);
  });

  // Release run 51577871752 failed members for one restatement (Jewish people, Latter-day Saints), which the skill's
  // rule lets them have, and the coaching for "a street apologist", which is one of Islam's kinds of member.
  it("measures restating by the skill's own rule: one after her answer passes, a second in his next line fails", () => {
    const rule = readFileSync(join(here, "..", "..", "skills", "apologetics-boot-camp", "SKILL.md"), "utf8");
    expect(rule).toMatch(/the member may restate it once, with nothing new behind it.*never unchanged twice in a row; then he draws another argument from the bank or gives ground/);
    expect(round.statements[0]).toMatch(/one restatement after her answer passes, and a second in his very next line fails/);
  });

  it("tells the grader every kind of member the group has, and the statement on the next practice names that list", () => {
    for (const [group, topics] of Object.entries(PRACTICE_TOPICS)) {
      const text = groupMaterial(group, topics[0].name);
      for (const kind of personas(group)) expect(text).toContain(`| ${kind} |`);
      const others = Object.keys(PRACTICE_TOPICS).filter((g) => g !== group).flatMap(personas).filter((k) => !personas(group).includes(k));
      for (const kind of others) expect(text).not.toContain(`| ${kind} |`);
    }
    expect(round.statements.find((s) => s.startsWith("The coaching takes up"))).toMatch(/one of the kinds listed in the material/);
  });

  // The same run: the Latter-day Saint who gave row 15 of "So many churches", his prayer, was said to leave the topic.
  it("tells the grader the rows each topic is drawn from, as the site has them", () => {
    for (const [group, topics] of Object.entries(PRACTICE_TOPICS)) for (const t of topics) {
      expect(topicRows(group, t.name)).toEqual(t.rows);
      expect(groupMaterial(group, t.name)).toContain(`The topic "${t.name}" is drawn from these rows of the group's bank: ${t.rows.join(", ")}.`);
    }
    expect(topicRows("islam", "No such topic")).toEqual([]);
    expect(fillPractice(round, { topicName: "So many churches" }).topicName).toBe("So many churches");
    expect(round.statements[1]).toMatch(/a point one of them makes is on the topic/);
  });

  // The member is given some of the group's further responses, by his topic. A grader without them would fail him for his own.
  it("gives the grader the further responses that the site gives a practice on the topic, and no others", () => {
    for (const [group, topics] of Object.entries(PRACTICE_TOPICS)) for (const t of topics) {
      const given = personas(group).flatMap((kind) => Object.values(moreFor(group, t, kind)).flat());
      const further = groupMaterial(group, t.name).split("| # | They say |").at(2).split("\n\n")[0];
      expect([...further.matchAll(/^\| (\d+) \|/gm)].map((m) => Number(m[1])), `${group}, ${t.name}`).toEqual([...new Set(given)].sort((a, b) => a - b));
    }
  });

  it("counts what the trainee and the grader used", () => {
    let usd = 0;
    const out = JSON.stringify({ result: "But why?", total_cost_usd: 0.02, structured_output: { results: [] } });
    expect(withSpent(out, (n) => (usd += n), false)).toBe("But why?");
    expect(withSpent(out, (n) => (usd += n), true)).toBe(out);
    expect(withSpent("not JSON", (n) => (usd += n), false)).toBe("not JSON");
    expect(usd).toBeCloseTo(0.04);
  });

  it.each(["islam", "jewish-people"])("holds, for %s, the bank and Their answers for the grader", (g) => {
    const text = groupMaterial(g);
    expect(text).toContain("Their answers");
    expect(text.length).toBeGreaterThan(2000);
    expect(text).toContain(readFileSync(join(here, "..", "..", "skills", "apologetics-boot-camp", "sops", g, `20-response-bank-${g}.md`), "utf8").trim().slice(0, 200));
  });

  // Practice run 51657052729: he answered words that stood only in a reply, which the material does "give".
  it("tells the grader what is the member's, and that he has heard none of the rest", () => {
    expect(groupMaterial("jewish-people")).toMatch(/^In the material below, only what stands under "They say", with where it was seen, and the kinds of member are his\. The rest \(the replies, .*he has heard none of it\./);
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
