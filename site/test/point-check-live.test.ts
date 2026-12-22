import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LINES_SLOT, POINT_CHECK_MODEL, POINT_SLOT, conversationLines, pointCheckRequest } from "../src/point-check";
import { checkPointAnswer } from "../local/point-check.mjs";
import type { ChatMessage } from "../src/round";
import { markPoint, nearestPlace, pointPlace } from "../src/ending-parts.mjs";

// The point check tried on today's practice tries (the owner, Dec 21, 2026: "test it out first, and if it works,
// then we could do the full testing"). It runs only in the site round workflow's point check job, which downloads
// the practice-rounds artifacts of the runs named in rounds/point-check-cases.json into POINT_CHECK_RUNS. It asks
// the same request of Claude Code, on the owner's own Claude usage ("we should be testing with my personal usage"),
// as the local bridge does in the practice rounds; with POINT_CHECK_API_KEY set it asks the API instead.

const RUNS = process.env.POINT_CHECK_RUNS ?? "";
const KEY = process.env.POINT_CHECK_API_KEY ?? "";
// Signed in by the token in CI, or on the owner's own computer by his own Claude Code sign-in (REPLAY_LOCAL=1).
const SIGNED_IN = Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN) || process.env.REPLAY_LOCAL === "1";
type Case = { run: number; group: string; file?: string; point: string; answered: boolean; clear?: boolean; confirmed_by?: string };
const { cases } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "point-check-cases.json"), "utf8")) as { cases: Case[] };
const clear = cases.filter((c) => c.clear !== false);

type Line = { speaker: string; text: string };

// The conversation as the check reads it in the ending turn, before the coach's last reply (which holds the
// member's parting and the coaching itself).
function history(file: string): ChatMessage[] {
  const lines = (JSON.parse(readFileSync(file, "utf8")) as { transcript: Line[] }).transcript
    .filter((l) => l.speaker === "trainee" || l.speaker === "site");
  const last = lines.map((l) => l.speaker).lastIndexOf("site");
  return lines
    .filter((_, i) => i !== last)
    .map((l) => ({ role: l.speaker === "trainee" ? "user" : "assistant", content: l.text }));
}

const said = (answer: boolean | null) => (answer === null ? "none" : answer ? "yes" : "no");

// The point's place as the website takes it (src/ending-parts.mjs): the cases give his own words from his line, as a
// practice hands them to the check. A case whose words are in no line of his is asked nothing, as on the site.
const placeOf = (point: string, lines: string[]) => pointPlace(point, lines) ?? nearestPlace(point, lines);

// The owner, Dec 21, 2026: "we want to test with thinking and without thinking on the different efforts", on low,
// medium and high for now ("if they are inadequate we'll use others"). The shipped setting comes first.
type Setting = { name: string; effort: string; thinking: boolean };
const ALL_SETTINGS: Setting[] = [
  { name: "low, thinking (shipped)", effort: "low", thinking: true },
  { name: "low, no thinking", effort: "low", thinking: false },
  ...["medium", "high"].flatMap((effort) => [true, false].map((thinking) => ({
    name: `${effort}, ${thinking ? "thinking" : "no thinking"}`, effort, thinking,
  }))),
];
// POINT_CHECK_SHIPPED=1: the shipped setting alone, POINT_CHECK_TIMES times (default 1), to see how often it holds;
// POINT_CHECK_TRY_MODEL: the same question on another model, to see whether the question or the model falls short.
const TIMES = Number(process.env.POINT_CHECK_TIMES || 1);
const TRY_MODEL = process.env.POINT_CHECK_TRY_MODEL || "";
const SETTINGS: Setting[] = process.env.POINT_CHECK_SHIPPED === "1"
  ? Array.from({ length: TIMES }, (_, k) => ({ ...ALL_SETTINGS[0], name: `${ALL_SETTINGS[0].name}, run ${k + 1}` }))
  : ALL_SETTINGS;

describe.skipIf(!RUNS || !(KEY || SIGNED_IN))("the point check on today's practice tries", () => {
  it("answers every clear case as it was read", async () => {
    const errors = new Set<string>();
    const found = new Map(cases.map((c) => {
      const file = join(RUNS, String(c.run), `${c.file ?? c.group}.json`);
      return [c, existsSync(file) ? conversationLines(history(file)) : null] as const;
    }));
    const answers = new Map<Case, (boolean | null)[]>();
    // Her reply as the shipped setting gave it with a yes, when src/ending-parts.mjs confirmed it in her lines.
    const replies = new Map<Case, string | null>();
    const right: number[] = [];
    for (const s of SETTINGS) {
      let n = 0;
      for (const c of cases) {
        const lines = found.get(c);
        const request = pointCheckRequest(POINT_SLOT, [LINES_SLOT]) as Record<string, unknown>;
        request.output_config = { effort: s.effort };
        if (TRY_MODEL) request.model = TRY_MODEL;
        if (!s.thinking) request.thinking = { type: "disabled" };
        const place = lines && placeOf(c.point, lines);
        const got = lines && place ? await checkPointAnswer(request, place.quote, { key: KEY, lines: markPoint(lines, place.at, place.quote), onError: (why) => errors.add(why) }) : null;
        const answer = got?.answer ?? null;
        if (s === SETTINGS[0]) replies.set(c, got?.reply ?? null);
        if (answer === c.answered && c.clear !== false) n++;
        answers.set(c, [...(answers.get(c) ?? []), answer]);
      }
      right.push(n);
    }
    const mark = (c: Case, a: boolean | null) => `${said(a)} ${a === c.answered ? "✅" : c.clear === false ? "(unclear)" : "❌"}`;
    // The whole conversation for every clear case some setting got wrong, so its label can be read again.
    const missed = clear.filter((c) => found.get(c) && answers.get(c)!.some((a) => a !== c.answered));
    // A judge is trusted only once it agrees with labels a person gave. These labels came from the graders and from
    // reading the lines again, so each one no person has confirmed is shown with her lines from his point on.
    const herLinesAfter = (c: Case) => {
      const lines = found.get(c) ?? [];
      return lines.slice(placeOf(c.point, lines)?.at ?? 0).filter((l) => l.startsWith("Trainee:"));
    };
    const unconfirmed = cases.filter((c) => !c.confirmed_by && found.get(c));
    const table = [
      "## The point check on today's practice tries", "",
      `Model ${TRY_MODEL || POINT_CHECK_MODEL}, asked ${KEY ? "of the API" : "of Claude Code, on the owner's own usage"}, on the conversation. ` +
        `Right, of the ${clear.length} clear cases (${cases.length - clear.length} more are shown but their labels are in doubt):`, "",
      ...SETTINGS.map((s, i) => `- ${i + 1}. ${s.name}: ${right[i]}`), "",
      `| Group | The member's point | Answered (label) | ${SETTINGS.map((_, i) => i + 1).join(" | ")} | Her reply, confirmed (1) |`,
      `| --- | --- | --- | ${SETTINGS.map(() => "---").join(" | ")} | --- |`,
      ...cases.map((c) => `| ${c.group} (${c.run}) | ${c.point} | ${said(c.answered)}${c.clear === false ? " (unclear)" : ""} | ${answers.get(c)!.map((a) => mark(c, a)).join(" | ")} | ${replies.get(c) ? `"${replies.get(c)!.replace(/\|/g, "/")}"` : "none"} |`),
      "",
      ...(errors.size ? ["The check failed with:", "", ...[...errors].map((e) => `- ${e}`), ""] : []),
      `### Labels no person has confirmed (${unconfirmed.length})`, "",
      ...unconfirmed.flatMap((c) => [
        `<details><summary>${c.group} (${c.run}): "${c.point}", labelled ${said(c.answered)}</summary>`, "",
        ...herLinesAfter(c).map((l) => `- ${l.replace(/\n/g, " ").slice(0, 300)}`), "", "</details>", "",
      ]),
      ...missed.flatMap((c) => [
        `<details><summary>The conversation for: ${c.group} (${c.run}), ${c.point}</summary>`, "",
        ...found.get(c)!.map((l, i) => `${i + 1}. ${l.replace(/\n/g, " ")}`), "", "</details>", "",
      ]),
    ].join("\n");
    console.log(table);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table + "\n");
    expect(right[0]).toBe(clear.length);
  }, 3_300_000);
});
