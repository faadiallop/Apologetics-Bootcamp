import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { words } from "../src/ending-parts.mjs";
import { MOMENTS, OWN_ANSWER_SCHEMA, heldAnswer, momentTranscript, ownAnswerPrompt, ownAnswerVerdict } from "./own-moments.mjs";
import { endingAt, replayLines } from "./ending-replay.mjs";

// Blueprint #511, C21: seven written moments that no bank row answers, one for each group, for the coach's answers of his
// own, and a reader who holds each against theology.md. The paid replay and the readers run on `next`; this checks, for
// nothing, what they are made of.
const SOPS = join(__dirname, "..", "..", "skills", "apologetics-boot-camp", "sops");
const GROUPS = ["islam", "jehovahs-witnesses", "jewish-people", "atheism", "icon-veneration", "latter-day-saints", "sikhism"];
const bank = (group) => ["20-response-bank", "22-more-responses"].map((file) => readFileSync(join(SOPS, group, `${file}-${group}.md`), "utf8")).join("\n");

test("there is one moment for each of the seven groups, under one of that group's practice topics", () => {
  expect(MOMENTS.map((m) => m.group).sort()).toEqual([...GROUPS].sort());
  const topics = readFileSync(join(__dirname, "..", "src", "practice.ts"), "utf8");
  for (const m of MOMENTS) expect(topics, m.group).toContain(`id: "${m.topic}"`);
});

test("each ends on a line of the trainee's, after a claim of the member's", () => {
  for (const m of MOMENTS) {
    expect(m.lines.at(-1), m.group).toMatch(/^Trainee: /);
    expect(m.lines[0], m.group).toMatch(/^Member: /);
    expect(m.lines.some((l) => l.startsWith("Member: ")), m.group).toBe(true);
  }
});

test("no bank row of the group makes the member's claim: no six words in a row of his first lines are in any row's first two cells", () => {
  for (const m of MOMENTS) {
    const rows = bank(m.group).split("\n").filter((l) => /^\| \d+ \|/.test(l)).map((l) => words(l.split("|").slice(2, 3).join(" ")).join(" "));
    const his = words(m.lines.filter((l) => l.startsWith("Member: ")).join(" ")).map((w) => w);
    const runs = new Set();
    for (let i = 0; i + 6 <= his.length; i++) runs.add(his.slice(i, i + 6).join(" "));
    for (const row of rows) for (const run of runs) expect(row.includes(run), `${m.group}: "${run}" is in a row`).toBe(false);
  }
});

test("a moment is held as the site holds a conversation, ending on the reply the replay answers again", () => {
  for (const m of MOMENTS) {
    const t = momentTranscript(m);
    expect(t[0].text).toContain(`Here's ${m.name}. <member>`);
    expect(endingAt(t)).toBe(t.length - 1);
    const { last, kept } = replayLines(t, "start");
    expect(last, m.group).toBe(m.lines.at(-1).replace(/^Trainee: /, ""));
    expect(kept.at(-1).speaker).toBe("site");
  }
});

test("the reader is given theology.md, the talk and the ending, and is asked the two things of C21", () => {
  const prompt = ownAnswerPrompt(MOMENTS[0], "Coach here. Isaiah 53:5 says, ...", "THE POINTS OF THEOLOGY");
  expect(prompt).toContain("THE POINTS OF THEOLOGY");
  expect(prompt).toContain("plain sense");
  expect(prompt).toMatch(/dispute/);
  expect(prompt).toContain(MOMENTS[0].lines[0]);
  expect(Object.keys(OWN_ANSWER_SCHEMA.properties)).toEqual(["bears_out", "presents_disputed_as_settled", "why"]);
});

test("an answer passes only when the verse bears it out and no disputed reading is presented as settled", () => {
  expect(ownAnswerVerdict('{"bears_out":true,"presents_disputed_as_settled":false,"why":"ok"}')).toEqual({ pass: true, why: "ok" });
  expect(ownAnswerVerdict({ structured_output: { bears_out: true, presents_disputed_as_settled: true, why: "x" } }).pass).toBe(false);
  expect(ownAnswerVerdict({ bears_out: false, presents_disputed_as_settled: false, why: "x" }).pass).toBe(false);
  expect(ownAnswerVerdict("not json")).toBeNull();
});


test("C21: the icon-veneration member speaks for his own side, with a claim that Orthodox members make for the practice, and gives its source", () => {
  const m = MOMENTS.find((x) => x.group === "icon-veneration");
  const his = m.lines.filter((l) => l.startsWith("Member: ")).join(" ");
  expect(his).toMatch(/icon/i);
  expect(his).not.toMatch(/\b(?:against|forbid|forbids|forbidden|idolatr|idols?)\b/i);
  expect(m.source).toMatch(/\S{4,}/);
});

test("C21: a moment is a hit only when the ending holds an answer of his own, and the reader is given its line to say beside it", () => {
  const own = { reply: "Coach here. Here's one answer to have ready. He took a body.", practiceEnd: { own: { answer: "He took a body.", try_saying: "Ask him what tired means.", rests_on: "John 1:14" } } };
  const hit = heldAnswer(own);
  expect(hit.gave).toBe(true);
  expect(hit.shown).toContain("He took a body.");
  expect(hit.shown).toContain("Ask him what tired means.");
  // Answered from a bank row: the ending says "an answer to have ready" too, but it is no answer of his own: a miss.
  const row = { reply: "Coach here. Here's one answer to have ready. The row's answer.", practiceEnd: { try_saying: "", next_topic: "x" } };
  expect(heldAnswer(row).gave).toBe(false);
  expect(heldAnswer({ reply: "Coach here.", practiceEnd: undefined }).gave).toBe(false);
});
