import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makePointCheck, traineeLines } from "../src/point-check";
import type { ChatMessage } from "../src/round";

// The point check tried on today's practice tries (the owner, Dec 21, 2026: "test it out first, and if it works,
// then we could do the full testing"). It runs only in the site round workflow's point check job, which downloads
// the practice-rounds artifacts of the runs named in rounds/point-check-cases.json into POINT_CHECK_RUNS and holds
// the key. Each case costs a fraction of a cent.

const RUNS = process.env.POINT_CHECK_RUNS ?? "";
const KEY = process.env.SITE_TEST_ANTHROPIC_API_KEY ?? "";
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

describe.skipIf(!RUNS || !KEY)("the point check on today's practice tries", () => {
  it("answers every case as the grader read it", async () => {
    let spent = 0;
    const errors = new Set<string>();
    const check = makePointCheck(KEY, (_role, _model, usage) => {
      spent += (usage.input_tokens ?? 0) * 0.1e-6 + (usage.output_tokens ?? 0) * 0.5e-6;
    }, (why) => errors.add(why))!;
    const rows: string[] = [];
    let wrong = 0;
    for (const c of cases) {
      const file = join(RUNS, String(c.run), `${c.group}.json`);
      const answer = existsSync(file) ? await check(c.point, traineeLines(history(file))) : null;
      const right = answer === c.answered;
      if (!right) wrong++;
      rows.push(`| ${c.run} | ${c.group} | ${c.point} | ${said(c.answered)} | ${existsSync(file) ? said(answer) : "no transcript"} ${right ? "✅" : "❌"} |`);
    }
    const table = [
      "## The point check on today's practice tries", "",
      `${cases.length - wrong} of ${cases.length} right, for $${spent.toFixed(4)}.`, "",
      "| Run | Group | The member's point | Answered (grader) | Haiku |", "| --- | --- | --- | --- | --- |", ...rows, "",
      ...(errors.size ? ["The check failed with:", "", ...[...errors].map((e) => `- ${e}`), ""] : []),
    ].join("\n");
    console.log(table);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table + "\n");
    expect(wrong).toBe(0);
  }, 120000);
});
