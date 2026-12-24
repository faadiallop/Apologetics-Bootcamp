import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { STALLED_MOMENT } from "../src/ending-parts.mjs";
import { WORDINGS } from "../src/ending";
import { EIGHT_TALKS, MAX_PICKS, READERS, coachMoment, passes, picksOf, readerPrompt, talkLines } from "./stalled-readers.mjs";

// Blueprint #511, C14: eight kept practice talks, each ending on a point of the trainee's and named before the run; two
// blind readers, Opus and Haiku, each with at most two picks and the coach's own definition of a stalled moment. The
// paid reading is run on `next` (practice-ending-live.test.mjs); this checks what it is made of, for nothing.
const { talks } = JSON.parse(readFileSync(new URL("./point-check-cases.json", import.meta.url), "utf8"));

test("names eight kept talks, each ending on a line of the trainee's, before the run", () => {
  expect(EIGHT_TALKS).toHaveLength(8);
  expect(new Set(EIGHT_TALKS).size).toBe(8);
  for (const name of EIGHT_TALKS) expect(talks[name]?.lines.at(-1), name).toMatch(/^Trainee: /);
});

test("the readers are Opus and Haiku, each with at most two picks", () => {
  expect(READERS.map((r) => r.model)).toEqual(["opus", "haiku"]);
  expect(MAX_PICKS).toBe(2);
});

test("a reader is given the coach's own definition and the talk with his lines numbered, and nothing the coach picked", () => {
  const lines = talks.karim.lines;
  const prompt = readerPrompt(lines);
  expect(prompt).toContain(STALLED_MOMENT);
  expect(prompt).toContain("at most two");
  expect(prompt).toMatch(/^1\. Member: I'll tell you something/m);
  expect(prompt).not.toMatch(/Coach here|coach picked|He said,/);
});

test("takes at most two picks, each one a number of his lines", () => {
  const lines = talks.karim.lines;
  expect(picksOf('{"picks":[3,5,7]}', lines)).toEqual([3, 5]);
  expect(picksOf({ structured_output: { picks: [3] } }, lines)).toEqual([3]);
  expect(picksOf('{"picks":[99,"x",2.5,0,4,5]}', lines)).toEqual([5]);
  expect(picksOf("not json", lines)).toEqual([]);
});

test("finds which of his lines the coaching's claim is quoted from", () => {
  const lines = talks.karim.lines;
  const said = 'Coach here. One claim he made was, "Think of the sign of Jonah: Jonah went into the fish alive and came out alive, so Jesus must have been alive in the tomb too."';
  expect(coachMoment(said, lines)).toBe(1);
  expect(coachMoment("Coach here. Nothing quoted.", lines)).toBeNull();
});

// Issue #522: in run 51487970391 the words that showed him moved, quoted first, were read as the coach's moment.
test("takes the claim and not what he said when a line moved him, in each wording the website brings a claim in with", () => {
  const lines = ["Member: Blood and water coming out normally shows there was still life in the body.", "Trainee: Which Gospel says so?", "Member: Hmm, again, none says it so."];
  for (const then of WORDINGS.movedThen) for (const claim of [...WORDINGS.claim, ...WORDINGS.toWorkOn])
    expect(coachMoment(`Coach here. ${then('"Hmm, again, none says it so."')} ${claim('"Blood and water coming out normally shows there was still life in the body."')}`, lines)).toBe(1);
});

test("passes when, in at least seven of eight talks, at least one reader picked the coach's moment", () => {
  const hit = { coach: 1, readers: [[1], [4]] }, miss = { coach: 2, readers: [[1], [4]] };
  expect(passes([...Array(7).fill(hit), miss])).toBe(true);
  expect(passes([...Array(6).fill(hit), miss, miss])).toBe(false);
  expect(passes([...Array(7).fill(hit), { coach: null, readers: [[1], [2]] }])).toBe(true);
  expect(passes([...Array(8).fill(hit)].slice(0, 7))).toBe(false);
});

test("shows a kept report's talk as the readers see it, without the scene or the coaching", () => {
  const transcript = [
    { speaker: "site", text: "You're at a cafe. Here's Omar. <member>Paul changed the message.</member>" },
    { speaker: "trainee", text: "Which message?" },
    { speaker: "site", text: "<member>That Jesus is a prophet.</member> Coach here." },
  ];
  expect(talkLines(transcript)).toEqual(["Member: Paul changed the message.", "Trainee: Which message?", "Member: That Jesus is a prophet."]);
});
