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

describe.skipIf(!RUNS || !(KEY || SIGNED_IN))("the point check on today's practice tries", () => {
  it("answers every case as the grader read it", async () => {
    const errors = new Set<string>();
    const check = (point: string, lines: string[]) =>
      checkPoint(pointCheckRequest(POINT_SLOT, lines), point, { key: KEY, onError: (why) => errors.add(why) });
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
      `${cases.length - wrong} of ${cases.length} right, asked ${KEY ? "of the API" : "of Claude Code, on the owner's own usage"}.`, "",
      "| Run | Group | The member's point | Answered (grader) | Haiku |", "| --- | --- | --- | --- | --- |", ...rows, "",
      ...(errors.size ? ["The check failed with:", "", ...[...errors].map((e) => `- ${e}`), ""] : []),
    ].join("\n");
    console.log(table);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table + "\n");
    expect(wrong).toBe(0);
  }, 120000);
});
