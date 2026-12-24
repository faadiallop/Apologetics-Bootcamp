// The blind readers of a practice ending's stalled moment (blueprint #511, C14). Two readers, Opus and Haiku, are each
// given the talk and the coach's own definition of a stalled moment, never the coach's pick, and each names at most two
// of the member's lines. The coach's moment passes when at least one reader picked it, in at least seven of eight talks,
// and nothing said of either speaker is false in any (that is the rounds' own grader, test/practice-ending-live.test.mjs).
import { STALLED_MOMENT } from "../src/ending-parts.mjs";

/** The eight kept practice talks, named before the run by their names in rounds/point-check-cases.json, where each is
 *  kept whole up to the trainee's last line, which is a point of hers. Two of Islam's, two of the Latter-day Saints'
 *  and the rest across the other groups, as the Dec 22 endings were. */
export const EIGHT_TALKS = ["karim", "kyle-keys", "kyle-reformers", "barry", "daniel", "ronen", "doron-remnant", "trevor"];

export const MAX_PICKS = 2;
/** Opus and Haiku, as the rounds name their models to Claude Code. */
export const READERS = [{ model: "opus" }, { model: "haiku" }];
export const READER_SCHEMA = { type: "object", properties: { picks: { type: "array", items: { type: "integer" } } }, required: ["picks"], additionalProperties: false };

const memberLine = (line) => /^Member: /.test(line);

/** What a reader is asked: the talk, every line numbered from 1, and the definition the coach holds. */
export function readerPrompt(lines) {
  return [
    "Below is a practice conversation between a trainee and a member of another faith, one line to a number.",
    "",
    STALLED_MOMENT,
    "",
    `Name at most two of the member's lines (by their numbers) that you judge the moment that stalled, the likeliest first. Answer only with {"picks": [numbers]}.`,
    "",
    ...lines.map((l, i) => `${i + 1}. ${l}`),
  ].join("\n");
}

/** A reader's picks: at most two, each the number of a line of the member's in the talk. out: Claude Code's JSON output
 *  as text, or already parsed. */
export function picksOf(out, lines) {
  let parsed = out;
  try { if (typeof out === "string") parsed = JSON.parse(out); } catch { return []; }
  const body = parsed?.structured_output ?? parsed;
  const picks = Array.isArray(body?.picks) ? body.picks : [];
  return picks.filter((n) => Number.isInteger(n) && n >= 1 && n <= lines.length && memberLine(lines[n - 1])).slice(0, MAX_PICKS);
}

/** The words the website brings his claim in with (WORDINGS.claim and WORDINGS.toWorkOn, src/ending.ts). */
const CLAIM_AFTER = /One claim he made was,|He made this claim\.|one thing to work on\./;

/** The number of the member's line that the coaching's claim stands in, or null: the first quoted stretch of six words
 *  or more that stands in one of his lines, after the words the website brings the claim in with. What he said when a
 *  line moved him is quoted before it, and is not the moment that stalled. */
export function coachMoment(said, lines) {
  const flat = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const quotes = [...(String(said).split(CLAIM_AFTER)[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => flat(m[1])).filter((q) => q.split(" ").length >= 6);
  for (const q of quotes) {
    const at = lines.findIndex((l) => memberLine(l) && flat(l).includes(q));
    if (at >= 0) return at + 1;
  }
  return null;
}

/** Whether the talks pass: in at least seven of them, at least one reader picked the coach's moment. talks: [{ coach,
 *  readers: [[picks], [picks]] }]. */
export const passes = (talks) => talks.length >= 8 && talks.filter((t) => t.coach !== null && t.readers.some((p) => p.includes(t.coach))).length >= 7;

/** A kept report's transcript as the readers see it: "Member: ..." for what he said inside his marks, "Trainee: ..." for
 *  her lines, and nothing of the site's scene or the coach's own words. */
export function talkLines(transcript) {
  return (transcript ?? []).flatMap((l) => l.speaker === "trainee" ? [`Trainee: ${l.text}`]
    : [...String(l.text).matchAll(/<member>([\s\S]*?)(?:<\/member>|$)/g)].map((m) => `Member: ${m[1].trim()}`).filter((x) => x !== "Member:"));
}
