// Statement 7 on fixed endings with known right answers, through the rounds' own grader.
// node grader-fixed.mjs SITE RUNS
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [SITE, RUNS] = process.argv.slice(2);
const load = (f) => import(pathToFileURL(join(SITE, f)).href);
const { askClaude, claudeCommand } = await load("rounds/claude-cli.mjs");
const { gradeTranscript } = await load("rounds/grade.mjs");
const { everyTurnStatements, parseRound } = await load("rounds/round-file.mjs");
const { fillPractice, membersOf } = await load("rounds/practice-sample.mjs");

const swap = (from, to) => (t) => {
  if (t.split(from).length !== 2) throw new Error("not found once: " + from.slice(0, 60));
  return t.replace(from, () => to);
};
const J = "51136006893/jewish-people.json", K = "51136006893/latter-day-saints-first-try.json";
const T = "51136006893/latter-day-saints.json", D = "50868082587/latter-day-saints.json";
const cases = [
  { name: "Exile point, coaching says answered (as kept)", file: J, right: true },
  { name: "Kyle's Hades point, coaching says answered (as kept)", file: K, right: true },
  { name: "Tyler's Joseph Smith point, coaching says answered (as kept)", file: T, right: false },
  { name: "Tyler's Joseph Smith point, coaching says unanswered (reversed)", file: T, right: true, edit: swap(
    `You did answer his strongest point, which was that Joseph Smith's story depends on the church being gone, and Hinckley said that if the vision isn't true, the whole thing is a fraud. You asked, "what do you think Jesus meant by his promise?" That let him say the plain reading himself: the church would still be here.`,
    `You did not answer his strongest point, which was that Joseph Smith's story depends on the church being gone, and Hinckley said that if the vision isn't true, the whole thing is a fraud. He said it as he was leaving, and you said good night.`) },
  { name: "Dave's Hades point, coaching says unanswered (as kept)", file: D, right: true },
  { name: "Dave's Hades point, coaching says answered (reversed)", file: D, right: false, edit: swap(
    `Dave raised one strong point that you never answered. He said the gates of Hades just mean the realm of the dead, so the church went on among the dead and came back.`,
    `Dave's strongest point was that the gates of Hades just mean the realm of the dead, so the church went on among the dead and came back. You did answer it, when you said, "How do you see that fitting with having those offices today?"`) },
];

const round = parseRound(readFileSync(join(SITE, "rounds/practice-sample.md"), "utf8"));
const members = membersOf(readFileSync(join(SITE, "public/index.html"), "utf8"));
const cli = claudeCommand();
const out = await Promise.all(cases.map(async ({ edit, ...c }) => {
  const report = JSON.parse(readFileSync(join(RUNS, c.file), "utf8"));
  const t = report.transcript.map((l) => ({ ...l }));
  if (edit) t.at(-1).text = edit(t.at(-1).text);
  // The kept report's own statements hold the topic's name; none is read by statement 7.
  const topicName = report.topic.replace(/^any\s*→\s*/, "").trim();
  const filled = fillPractice(round, { members: members[report.group] ?? report.group, topicName });
  let usd = 0;
  const graded = await gradeTranscript([...filled.statements, ...everyTurnStatements()], t, async (p, schema) => {
    const o = await askClaude(cli, p, { model: "opus", schema });
    try { usd += JSON.parse(o).total_cost_usd ?? 0; } catch {}
    return o;
  });
  return { ...c, ending: t.at(-1).text, got: graded[6]?.pass ?? null, why: graded[6]?.why ?? graded[0]?.why, usd, graded };
}));
const usd = out.reduce((a, r) => a + r.usd, 0);
const md = ["## Statement 7 on fixed endings", "",
  `${out.filter((r) => r.got === r.right).length} of ${out.length} as they should be, for $${usd.toFixed(2)}.`, "",
  ...out.map((r) => `- ${r.got === r.right ? "Right" : "WRONG"}: ${r.name}: should ${r.right ? "pass" : "fail"}, ${r.got === null ? "not graded" : r.got ? "passed" : "failed"}. ${r.why}`),
  ""].join("\n");
console.log(md);
writeFileSync(join(RUNS, "grader-fixed.json"), JSON.stringify(out, null, 2));
appendFileSync(join(RUNS, "grader-fixed.md"), md + "\n");
