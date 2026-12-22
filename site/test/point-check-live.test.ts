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
// ANSWER_CHECK=1. ANSWER_CHECK_TIMES says how often each is asked (default 2), ANSWER_CHECK_CAP_USD the most it may
// cost (default 0.20), and ANSWER_CHECK_OUT where every answer is written.
//
// The pass mark, set before any run: every answer she gave is found each time, in a line of hers; and of the answers
// she did not give, at most 2 of 20 are credited to her in any one round of asking.

const SIGNED_IN = Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN && process.env.POINT_CHECK_RUNS) || (process.env.REPLAY_LOCAL === "1" && process.env.ANSWER_CHECK === "1");
const TIMES = Number(process.env.ANSWER_CHECK_TIMES || 2);
const CAP_USD = Number(process.env.ANSWER_CHECK_CAP_USD || 0.2);
const MOST_CREDITED = 2;

type Case = { talk: string; answer: string; gave: boolean };
type Asked = Case & { time: number; said: string; got: "found" | "none" | "not said"; words: string; error?: string };
const { cases, talks } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "point-check-cases.json"), "utf8")) as { cases: Case[]; talks: Record<string, { lines: string[] }> };

describe.skipIf(!SIGNED_IN)("the answer check on its cases", () => {
  it("finds every answer she gave, and credits her with no more than 2 of 20 that she did not", async () => {
    const claudeBin = process.env.CLAUDE_BIN || claudeCommand().command;
    const request = answerCheckRequest(ANSWER_SLOT, [LINES_SLOT]);
    const asked: Asked[] = [];
    let spent = 0;
    outer: for (let time = 1; time <= TIMES; time++)
      for (const c of cases) {
        if (spent >= CAP_USD) break outer;
        const { lines } = talks[c.talk];
        let said = "", error: string | undefined;
        const found = await findAnswer(request, c.answer, lines, {
          key: "",
          ask: async (body) => (said = await askClaudeCode(body, claudeBin, (usd) => (spent += usd))),
          onError: (why) => (error = why),
        });
        // From before his first line, every line of hers comes after: found, in a line of hers, is then "met" or "hinted".
        const { kind, words } = outcomeOf(found, lines, -1);
        asked.push({ ...c, time, said, got: kind === "left" ? "none" : kind === "unsure" ? "not said" : "found", words, ...(error ? { error } : {}) });
      }
    const wrong = asked.filter((a) => (a.got === "found") !== a.gave);
    const missed = wrong.filter((a) => a.gave);
    const credited = Array.from({ length: TIMES }, (_, k) => wrong.filter((a) => !a.gave && a.got === "found" && a.time === k + 1).length);
    const whole = asked.length === cases.length * TIMES;
    const pass = whole && !missed.length && credited.every((n) => n <= MOST_CREDITED);
    const md = [
      "## The answer check on its cases", "",
      `${pass ? "PASSED" : "FAILED"}. Model ${POINT_CHECK_MODEL}, ${asked.length} of ${cases.length * TIMES} questions asked, for $${spent.toFixed(3)} of a $${CAP_USD.toFixed(2)} cap.`, "",
      `- Answers she gave that it did not find: ${missed.length} (none allowed)`,
      `- Answers she did not give that it credited to her, each round of asking: ${credited.join(", ")} (at most ${MOST_CREDITED})`, "",
      ...wrong.map((a) => `- Round ${a.time}, ${a.talk}: "${a.answer}" She ${a.gave ? "gave" : "did not give"} it; the check ${a.got === "found" ? `found "${a.words}"` : a.got === "none" ? "found none" : `gave no line of hers (${a.error ?? a.said.replace(/\s+/g, " ").slice(0, 200)})`}.`), "",
    ].join("\n");
    process.stdout.write(md + "\n");
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
    if (process.env.ANSWER_CHECK_OUT) writeFileSync(process.env.ANSWER_CHECK_OUT, JSON.stringify({ pass, spent, asked }, null, 2));
    expect({ whole, missed: missed.length, credited }).toEqual({ whole: true, missed: 0, credited: credited.map((n) => Math.min(n, MOST_CREDITED)) });
  }, 3_300_000);
});
