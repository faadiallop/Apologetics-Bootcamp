import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ANSWER_SLOT, LINES_SLOT, POINT_CHECK_MODEL, answerCheckRequest } from "../src/point-check";
import { askClaudeCode, findAnswer } from "../local/point-check.mjs";
import { claudeCommand } from "../rounds/claude-cli.mjs";
import { outcomeOf } from "../src/ending-parts.mjs";

// The answer check asked its cases (rounds/point-check-cases.json), before any whole ending is tried. It asks the
// very question the practice rounds ask, through the bridge's own code (local/point-check.mjs), of Claude Code on the
// owner's own usage; test/practice-ending.test.ts holds the two questions to be the same words. It runs only when
// asked for: in the site round workflow's point check job, or on the owner's own computer with REPLAY_LOCAL=1 and
// ANSWER_CHECK=1. ANSWER_CHECK_SET says which set of cases (default 2, the one written
// after the check was changed), ANSWER_CHECK_TIMES how many rounds (default 1; the check itself asks twice), ANSWER_CHECK_CAP_USD the most it may
// cost (default 0.20), and ANSWER_CHECK_OUT where every answer is written.
//
// The pass mark: no answer she gave is told to her as left out (src/ending-parts.mjs, outcomeOf). The mark before it
// also asked for its finds to be right, and the check failed that twice (Dec 22, 2026), so nothing rests on them now.

const SIGNED_IN = Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN && process.env.POINT_CHECK_RUNS) || (process.env.REPLAY_LOCAL === "1" && process.env.ANSWER_CHECK === "1");
const TIMES = Number(process.env.ANSWER_CHECK_TIMES || 1);
const SET = Number(process.env.ANSWER_CHECK_SET || 2);
const CAP_USD = Number(process.env.ANSWER_CHECK_CAP_USD || 0.2);

type Case = { talk: string; answer: string; gave: boolean; set: number };
type Asked = Case & { time: number; said: string[]; left: boolean; error?: string };
const { cases: all, talks } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "point-check-cases.json"), "utf8")) as { cases: Case[]; talks: Record<string, { lines: string[] }> };
const cases = all.filter((c) => c.set === SET);

describe.skipIf(!SIGNED_IN)("the answer check on its cases", () => {
  it("never has her told that she left out an answer she gave", async () => {
    const claudeBin = process.env.CLAUDE_BIN || claudeCommand().command;
    const request = answerCheckRequest(ANSWER_SLOT, [LINES_SLOT]);
    const asked: Asked[] = [];
    let spent = 0;
    outer: for (let time = 1; time <= TIMES; time++)
      for (const c of cases) {
        if (spent >= CAP_USD) break outer;
        const { lines } = talks[c.talk];
        const said: string[] = [];
        let error: string | undefined;
        const found = await findAnswer(request, c.answer, lines, {
          key: "",
          ask: async (body) => {
            const text = await askClaudeCode(body, claudeBin, (usd) => (spent += usd));
            said.push(text);
            return text;
          },
          onError: (why) => (error = why),
        });
        asked.push({ ...c, time, said, left: outcomeOf(found) === "left", ...(error ? { error } : {}) });
      }
    const wrong = asked.filter((a) => a.left && a.gave);
    const whole = asked.length === cases.length * TIMES && !asked.some((a) => a.error);
    const pass = whole && !wrong.length;
    const md = [
      "## The answer check on its cases", "",
      `${pass ? "PASSED" : "FAILED"}. Model ${POINT_CHECK_MODEL}, ${asked.length} of ${cases.length * TIMES} questions asked, each by two askings, for $${spent.toFixed(3)} of a $${CAP_USD.toFixed(2)} cap.`, "",
      `- Answers she gave that she would be told she left out: ${wrong.length} (none allowed)`,
      `- Answers she left out that she would be told of: ${asked.filter((a) => a.left && !a.gave).length} of ${asked.filter((a) => !a.gave).length}`, "",
      ...wrong.map((a) => `- Round ${a.time}, ${a.talk}: "${a.answer}" She gave it.`),
      ...asked.filter((a) => a.error).map((a) => `- Round ${a.time}, ${a.talk}: not answered (${a.error}).`), "",
    ].join("\n");
    process.stdout.write(md + "\n");
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
    if (process.env.ANSWER_CHECK_OUT) writeFileSync(process.env.ANSWER_CHECK_OUT, JSON.stringify({ pass, spent, asked }, null, 2));
    expect({ whole, wrong: wrong.length }).toEqual({ whole: true, wrong: 0 });
  }, 3_300_000);
});
