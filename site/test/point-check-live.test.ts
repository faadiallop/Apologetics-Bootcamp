import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { POINT_CHECK_MODEL, POINT_SLOT, pointCheckRequest, traineeLines } from "../src/point-check";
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
type Case = { run: number; group: string; point: string; answered: boolean };
const { cases } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "point-check-cases.json"), "utf8")) as { cases: Case[] };

type Line = { speaker: string; text: string };
const transcript = (file: string) => (JSON.parse(readFileSync(file, "utf8")) as { transcript: Line[] }).transcript;

function history(lines: Line[]): ChatMessage[] {
  return lines
    .filter((l) => l.speaker === "trainee" || l.speaker === "site")
    .map((l) => ({ role: l.speaker === "trainee" ? "user" : "assistant", content: l.text }));
}

// The conversation as the check would see it in the ending turn: the member's words (inside his marks) and the
// trainee's, in order, without the last reply, which holds the member's parting and the coaching itself.
function conversation(lines: Line[]): string[] {
  const kept = lines.filter((l) => l.speaker === "trainee" || l.speaker === "site");
  const lastSite = kept.map((l) => l.speaker).lastIndexOf("site");
  const out: string[] = [];
  kept.forEach((l, i) => {
    if (l.speaker === "trainee") {
      for (const t of traineeLines([{ role: "user", content: l.text }])) out.push(`Trainee: ${t}`);
    } else if (i !== lastSite) {
      const words = [...l.text.matchAll(/<member>([\s\S]*?)<\/member>/g)].map((m) => m[1].trim()).join(" ");
      if (words) out.push(`Member: ${words}`);
    }
  });
  return out;
}

// The question with the member's lines too (tried here, not shipped): with the trainee's lines alone the check
// cannot tell whether a line came before or after the member made his point (run 50896626321).
function withMember(point: string, lines: string[]) {
  return {
    ...pointCheckRequest(point, []),
    system: "You read a practice conversation between a trainee and a member of another faith, and say whether the trainee replied to one point of the member's. Answer yes or no.",
    messages: [{
      role: "user" as const,
      content: `The member's point: ${point}\n\nThe conversation:\n${lines.join("\n")}\n\n` +
        "After the member made that point, did any of the trainee's lines reply to it, even briefly or weakly? A line that came before he made it does not count.",
    }],
  };
}

const said = (answer: boolean | null) => (answer === null ? "none" : answer ? "yes" : "no");

// The owner, Dec 21, 2026: "we want to test with thinking and without thinking on the different efforts", on low,
// medium and high for now ("if they are inadequate we'll use others"). The shipped setting comes first; the last
// two try the question that also shows the member's lines.
type Setting = { name: string; effort: string; thinking: boolean; member: boolean };
const SETTINGS: Setting[] = [
  ...["low", "medium", "high"].flatMap((effort) => [false, true].map((thinking) => ({
    name: `${effort}, ${thinking ? "thinking" : "no thinking"}${effort === "low" && !thinking ? " (shipped)" : ""}`,
    effort, thinking, member: false,
  }))),
  { name: "with his lines: low, no thinking", effort: "low", thinking: false, member: true },
  { name: "with his lines: low, thinking", effort: "low", thinking: true, member: true },
];

describe.skipIf(!RUNS || !(KEY || SIGNED_IN))("the point check on today's practice tries", () => {
  it("answers every case as the grader read it", async () => {
    const errors = new Set<string>();
    const found = new Map(cases.map((c) => {
      const file = join(RUNS, String(c.run), `${c.group}.json`);
      return [c, existsSync(file) ? transcript(file) : null] as const;
    }));
    const answers = new Map<Case, (boolean | null)[]>();
    const right: number[] = [];
    for (const s of SETTINGS) {
      let n = 0;
      for (const c of cases) {
        const lines = found.get(c);
        const request = (s.member
          ? withMember(POINT_SLOT, lines ? conversation(lines) : [])
          : pointCheckRequest(POINT_SLOT, lines ? traineeLines(history(lines)) : [])) as Record<string, unknown>;
        request.output_config = { effort: s.effort };
        if (s.thinking) delete request.thinking;
        const answer = lines ? await checkPoint(request, c.point, { key: KEY, onError: (why) => errors.add(why) }) : null;
        if (answer === c.answered) n++;
        answers.set(c, [...(answers.get(c) ?? []), answer]);
      }
      right.push(n);
    }
    const mark = (c: Case, a: boolean | null) => `${said(a)} ${a === c.answered ? "✅" : "❌"}`;
    // The whole conversation for every case some setting got wrong, so its label can be read again.
    const missed = cases.filter((c) => found.get(c) && answers.get(c)!.some((a) => a !== c.answered));
    const table = [
      "## The point check on today's practice tries", "",
      `Model ${POINT_CHECK_MODEL}, asked ${KEY ? "of the API" : "of Claude Code, on the owner's own usage"}. Right, of ${cases.length}:`, "",
      ...SETTINGS.map((s, i) => `- ${i + 1}. ${s.name}: ${right[i]}`), "",
      `| Group | The member's point | Answered (label) | ${SETTINGS.map((_, i) => i + 1).join(" | ")} |`,
      `| --- | --- | --- | ${SETTINGS.map(() => "---").join(" | ")} |`,
      ...cases.map((c) => `| ${c.group} (${c.run}) | ${c.point} | ${said(c.answered)} | ${answers.get(c)!.map((a) => mark(c, a)).join(" | ")} |`),
      "",
      ...(errors.size ? ["The check failed with:", "", ...[...errors].map((e) => `- ${e}`), ""] : []),
      ...missed.flatMap((c) => [
        `<details><summary>The conversation for: ${c.group} (${c.run}), ${c.point}</summary>`, "",
        ...conversation(found.get(c)!).map((l, i) => `${i + 1}. ${l.replace(/\n/g, " ")}`), "", "</details>", "",
      ]),
    ].join("\n");
    console.log(table);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table + "\n");
    expect(right[0]).toBe(cases.length);
  }, 3_300_000);
});
