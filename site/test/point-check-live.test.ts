import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { POINT_SLOT, pointCheckRequest, traineeLines } from "../src/point-check";
import { checkPoint } from "../local/point-check.mjs";
import type { ChatMessage } from "../src/round";

// The point check tried on today's practice tries (the owner, Dec 21, 2026: "test it out first, and if it works,
// then we could do the full testing"). It runs only in the site round workflow's point check job, which downloads
// the practice-rounds artifacts of the runs named in rounds/point-check-cases.json into POINT_CHECK_RUNS. It asks
// the same request of Claude Code, on the owner's own Claude usage ("we should be testing with my personal usage"),
// as the local bridge does in the practice rounds; with POINT_CHECK_API_KEY set it asks the API instead.

const RUNS = process.env.POINT_CHECK_RUNS ?? "";
const KEY = process.env.POINT_CHECK_API_KEY ?? "";
const SIGNED_IN = Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN);
const { cases } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "point-check-cases.json"), "utf8")) as {
  cases: { run: number; group: string; point: string; answered: boolean }[];
};

type Line = { speaker: string; text: string };
function history(file: string): ChatMessage[] {
  const report = JSON.parse(readFileSync(file, "utf8")) as { transcript: Line[] };
  return report.transcript
    .filter((l) => l.speaker === "trainee" || l.speaker === "site")
    .map((l) => ({ role: l.speaker === "trainee" ? "user" : "assistant", content: l.text }));
}

const said = (answer: boolean | null) => (answer === null ? "none" : answer ? "yes" : "no");

// The first try on the owner's usage (run 50895521414) got 5 of 13, saying yes to nearly every point. The owner
// asked for the lowest effort with no thinking, raised only if Haiku errs; so the settings are tried side by side,
// the shipped one first, and the lines the check read are shown for every case it got wrong.
const SETTINGS: { name: string; effort: string; thinking: boolean }[] = [
  { name: "low, no thinking (shipped)", effort: "low", thinking: false },
  { name: "medium, thinking", effort: "medium", thinking: true },
  { name: "high, thinking", effort: "high", thinking: true },
];

describe.skipIf(!RUNS || !(KEY || SIGNED_IN))("the point check on today's practice tries", () => {
  it("answers every case as the grader read it", async () => {
    const errors = new Set<string>();
    const lines = new Map(cases.map((c) => {
      const file = join(RUNS, String(c.run), `${c.group}.json`);
      return [c, existsSync(file) ? traineeLines(history(file)) : null] as const;
    }));
    const answers = new Map<string, (boolean | null)[]>();
    const right: number[] = [];
    for (const s of SETTINGS) {
      let n = 0;
      for (const c of cases) {
        const saw = lines.get(c);
        const request = { ...pointCheckRequest(POINT_SLOT, saw ?? []), output_config: { effort: s.effort } } as Record<string, unknown>;
        if (s.thinking) delete request.thinking;
        const answer = saw ? await checkPoint(request, c.point, { key: KEY, onError: (why) => errors.add(why) }) : null;
        if (answer === c.answered) n++;
        answers.set(c.point, [...(answers.get(c.point) ?? []), answer]);
      }
      right.push(n);
    }
    const mark = (c: (typeof cases)[number], a: boolean | null) => `${said(a)} ${a === c.answered ? "✅" : "❌"}`;
    const missed = cases.filter((c) => answers.get(c.point)![0] !== c.answered && lines.get(c));
    const table = [
      "## The point check on today's practice tries", "",
      `Asked ${KEY ? "of the API" : "of Claude Code, on the owner's own usage"}. Right, of ${cases.length}: ` +
        SETTINGS.map((s, i) => `${s.name} ${right[i]}`).join("; ") + ".", "",
      `| Group | The member's point | Answered (grader) | ${SETTINGS.map((s) => s.name).join(" | ")} |`,
      `| --- | --- | --- | ${SETTINGS.map(() => "---").join(" | ")} |`,
      ...cases.map((c) => `| ${c.group} (${c.run}) | ${c.point} | ${said(c.answered)} | ${answers.get(c.point)!.map((a) => mark(c, a)).join(" | ")} |`),
      "",
      ...(errors.size ? ["The check failed with:", "", ...[...errors].map((e) => `- ${e}`), ""] : []),
      ...missed.flatMap((c) => [
        `<details><summary>What the check read for: ${c.group} (${c.run}), ${c.point}</summary>`, "",
        ...lines.get(c)!.map((l, i) => `${i + 1}. ${l.replace(/\n/g, " ")}`), "", "</details>", "",
      ]),
    ].join("\n");
    console.log(table);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table + "\n");
    expect(right[0]).toBe(cases.length);
  }, 1_500_000);
});
