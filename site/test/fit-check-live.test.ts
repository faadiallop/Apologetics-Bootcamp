import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { askClaudeCode, askFit } from "../local/point-check.mjs";
import { claudeCommand } from "../rounds/claude-cli.mjs";
import type { GroupId } from "../src/card";
import { newEnding, rowClaim } from "../src/ending-parts.mjs";
import { POINT_CHECK_MODEL, fitRequests } from "../src/point-check";
import { bankClaims } from "../src/practice";

// The fit check asked its cases (rounds/fit-cases.json, whose pass mark was set before its first run), through the
// bridge's own code, of Claude Code on the owner's own usage. It runs only when asked for, as the answer check's cases
// do (test/point-check-live.test.ts): in the site round workflow's point check job, or on the owner's own computer with
// REPLAY_LOCAL=1 and FIT_CHECK=1. FIT_CHECK_CAP_USD is the most it may cost (default 0.15).

const SIGNED_IN = Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN && process.env.POINT_CHECK_RUNS) || (process.env.REPLAY_LOCAL === "1" && process.env.FIT_CHECK === "1");
const CAP_USD = Number(process.env.FIT_CHECK_CAP_USD || 0.15);

type Case = { set: number; group: GroupId; row: number; lines: string[]; claim: string; answer: string; replies: boolean; from: string };
const { cases } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "fit-cases.json"), "utf8")) as { cases: Case[] };

describe.skipIf(!SIGNED_IN)("the fit check on its cases", () => {
  it("turns away no answer to his words, and the answers to another claim", async () => {
    const claudeBin = process.env.CLAUDE_BIN || claudeCommand().command;
    const requests = fitRequests();
    /** The claim a case's row was written for, as the site gives it. */
    const written = (c: Case) => {
      const state = newEnding("", "", bankClaims(c.group));
      return rowClaim({ ...state, claim: { at: 0, quote: c.claim, row: c.row, own: !c.row, next: "", answer: c.answer, trySaying: "" } });
    };
    const asked: (Case & { said: string[]; turned: boolean; error?: string })[] = [];
    let spent = 0;
    for (const c of cases) {
      if (spent >= CAP_USD) break;
      const said: string[] = [];
      let error: string | undefined;
      const row = written(c);
      const fit = await askFit(row ? requests.row : requests.own, c.claim, c.answer, c.lines, row, {
        key: "",
        ask: async (body) => {
          const text = await askClaudeCode(body, claudeBin, (usd) => (spent += usd));
          said.push(text);
          return text;
        },
        onError: (why) => (error = why),
      });
      asked.push({ ...c, said, turned: fit.every((f) => f === false), ...(error ? { error } : {}) });
    }
    const lost = asked.filter((a) => a.replies && a.turned);
    const missed = asked.filter((a) => !a.replies && !a.turned);
    const whole = asked.length === cases.length && !asked.some((a) => a.error);
    const fault = missed.some((a) => a.from.includes("the fault this check is for"));
    const pass = whole && !lost.length && !fault && ([1, 2] as const).every((n) => missed.filter((a) => a.set === n).length <= 2);
    const md = [
      "## The fit check on its cases", "",
      `${pass ? "PASSED" : "FAILED"}. Model ${POINT_CHECK_MODEL}, ${asked.length} of ${cases.length} questions asked, each by two askings, for $${spent.toFixed(3)} of a $${CAP_USD.toFixed(2)} cap.`, "",
      `- Answers to his words that were turned away: ${lost.length} (none allowed)`,
      `- Answers to another claim that were let through: ${missed.length} (at most 2 in each set, and not the one of run 51494955854)`, "",
      ...[...lost, ...missed].map((a) => `- ${a.replies ? "Turned away" : "Let through"} (set ${a.set}, row ${a.row}): "${a.claim}" with "${a.answer}" Said: ${a.said.map((s) => s.replace(/\s+/g, " ")).join(" | ")}`),
      ...asked.filter((a) => a.error).map((a) => `- Not answered (${a.error}): "${a.claim}"`), "",
    ].join("\n");
    process.stdout.write(md + "\n");
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
    if (process.env.FIT_CHECK_OUT) writeFileSync(process.env.FIT_CHECK_OUT, JSON.stringify({ pass, spent, asked }, null, 2));
    expect({ pass, whole, lost: lost.length, fault }).toEqual({ pass: true, whole: true, lost: 0, fault: false });
  }, 1_800_000);
});
