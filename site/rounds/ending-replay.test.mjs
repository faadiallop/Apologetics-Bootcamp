import { expect, test } from "vitest";
import { NOT_REPLAYED, chosen, endingAt, whereQuoted, memberNameIn, pickCases, replayLines, replayable, topicId } from "./ending-replay.mjs";

const report = (group, extra = {}) => ({
  kind: "graded", group, topic: "any → evil",
  transcript: [
    { speaker: "site", text: "You're at a café. Here's Trevor. <member>Hi.</member>" },
    { speaker: "trainee", text: "Hi Trevor." },
    { speaker: "site", text: "<member>Why does God allow evil?</member>" },
    { speaker: "trainee", text: "Goodbye, Trevor." },
    { speaker: "site", text: "<member>Bye.</member> Coach here." },
  ],
  ...extra,
});

test("a report that ends in the site's reply to her last line can be replayed", () => {
  expect(replayable(report("atheism"))).toBe(true);
  expect(replayable(report("atheism", { kind: "tester" }))).toBe(false);
  expect(replayable({ ...report("atheism"), transcript: report("atheism").transcript.slice(0, 4) })).toBe(false);
  expect(replayable({ ...report("atheism"), transcript: [...report("atheism").transcript.slice(0, 4), { speaker: "site (refused)", text: "x" }] })).toBe(false);
});

test("the ending is the reply that marked the practice's end, else the last", () => {
  const t = report("atheism").transcript;
  expect(endingAt(t)).toBe(4);
  const marked = [...t.slice(0, 4), { speaker: "site", text: "<member>Bye.</member> Coach here.", round: "ended: practice" }, { speaker: "trainee", text: "Okay." }, { speaker: "site", text: "Done." }];
  expect(endingAt(marked)).toBe(4);
  expect(replayLines(marked, "START").last).toBe("Goodbye, Trevor.");
  expect(replayable({ ...report("atheism"), transcript: marked })).toBe(true);
});

test("the topic's id and the member's name come from the report", () => {
  expect(topicId("any → evil")).toBe("evil");
  expect(topicId("any → evil@Nihilist")).toBe("evil");
  expect(topicId("councils")).toBe("councils");
  expect(memberNameIn(report("atheism").transcript)).toBe("Trevor");
});

test("the lines before the ending are the session's, with the start first, and her last line is answered", () => {
  const { lines, last } = replayLines(report("atheism").transcript, "START");
  expect(lines.map((l) => l.speaker)).toEqual(["trainee", "coach", "trainee", "coach"]);
  expect(lines[0].text).toBe("START");
  expect(last).toBe("Goodbye, Trevor.");
});

test("takes the newest runs first, up to so many for each group", () => {
  const found = [
    { run: 1, file: "atheism.json", report: report("atheism") },
    { run: 3, file: "atheism.json", report: report("atheism") },
    { run: 2, file: "islam.json", report: report("islam") },
    { run: 2, file: "atheism.json", report: report("atheism") },
  ];
  expect(pickCases(found, 2).map((c) => `${c.run}/${c.file}`)).toEqual(["3/atheism.json", "2/atheism.json", "2/islam.json"]);
});

test("names the statements a replay cannot judge", () => {
  expect(NOT_REPLAYED).toEqual([1, 4, 5]);
});

test("tells whether a grader's quote is in the replayed ending or a kept turn", () => {
  const kept = [{ speaker: "site", text: "<member>Well, Isaac, Jonah was in the fish.</member>" }];
  expect(whereQuoted('He says "Well, Isaac, Jonah was in the fish".', "Coach here.", kept)).toBe("kept");
  expect(whereQuoted("It says “I slipped in that last line.”", "Coach here. I slipped in that last line.", kept)).toBe("ending");
  expect(whereQuoted("There is no coaching.", "Coach here.", kept)).toBe(null);
  // Run 51109589359: the grader's quote held quote marks of its own, and the summary said it quoted no line found.
  const slip = [{ speaker: "site", text: 'I slipped in that last line. You haven\'t told Garrett your name, so he wouldn\'t have used one. Please ignore "Ryan." Garrett\'s answer stands otherwise.' }];
  expect(whereQuoted('The coach talks about its own working: "I slipped in that last line. You haven\'t told Garrett your name, so he wouldn\'t have used one. Please ignore \\"Ryan.\\""', "Coach here.", slip)).toBe("kept");
});

test("takes only the cases named, when some are", () => {
  const found = [{ run: 2, file: "islam.json", report: report("islam") }, { run: 2, file: "atheism.json", report: report("atheism") }];
  expect(chosen(found, 4, ["2/islam.json"]).map((c) => c.file)).toEqual(["islam.json"]);
  expect(chosen(found, 4).length).toBe(2);
  expect(chosen(found, 4, ["2/atheism.json", "2/islam.json", "9/none.json"], 2).map((c) => c.file))
    .toEqual(["atheism.json", "atheism.json", "islam.json", "islam.json"]);
});
