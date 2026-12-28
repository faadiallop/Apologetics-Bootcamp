// The ending of a practice conversation, replayed from a round's kept report (test/practice-ending-live.test.ts):
// the conversation up to the trainee's last line, as the site held it, is given to the site's own turn code and the
// default coach once more, and the new ending is graded on the rounds' own statements. The owner, Dec 22, 2026:
// "Yes, build it", to find faults in the coaching without a whole release.

/** Where the conversation's ending is: the site's reply that marked the practice's end, or else its last reply. */
export function endingAt(transcript) {
  const marked = transcript.findIndex((l) => l.speaker === "site" && String(l.round ?? "").startsWith("ended"));
  return marked >= 0 ? marked : transcript.length - 1;
}

/** Whether a report holds a conversation that can be replayed: graded practice, every turn answered, and its ending
 *  a reply of the site's to a line of hers, with at least one exchange before it. */
export function replayable(report) {
  const t = report?.transcript ?? [];
  if (report?.kind !== "graded" || typeof report.topic !== "string" || !t.every((l) => l.speaker === "site" || l.speaker === "trainee")) return false;
  const end = endingAt(t);
  return end >= 3 && t[end]?.speaker === "site" && t[end - 1]?.speaker === "trainee";
}

/** The practice topic's id: "any → evil", "evil" or "evil@Nihilist" (a round that named the kind of member). */
export const topicId = (topic) => String(topic ?? "").replace(/^any\s*→\s*/, "").replace(/@.*/, "").trim();

/** The member's name, from the first reply's "Here's ...". */
export const memberNameIn = (transcript) => String(transcript?.[0]?.text ?? "").match(/Here(?:'|’)s ([A-Z][\p{L}'’-]+)/u)?.[1] ?? "";

/** The site's lines before the ending, as the session held them (the practice start, then each reply and line), and
 *  the trainee's line the ending answered, which the replay answers again; kept: the transcript before that line. start: the site's practice-start note. */
export function replayLines(transcript, start) {
  const end = endingAt(transcript);
  const before = transcript.slice(0, end - 1).map((l) => ({ speaker: l.speaker === "trainee" ? "trainee" : "coach", text: l.text }));
  return { lines: [{ speaker: "trainee", text: start }, ...before], last: transcript[end - 1].text, kept: transcript.slice(0, end - 1) };
}

/** Up to perGroup cases for each group, from the newest run first. found: [{ run, file, report }]. */
export function pickCases(found, perGroup) {
  const taken = new Map();
  return [...found].sort((a, b) => b.run - a.run || a.file.localeCompare(b.file)).filter(({ report }) => {
    if (!replayable(report)) return false;
    const n = taken.get(report.group) ?? 0;
    if (n >= perGroup) return false;
    taken.set(report.group, n + 1);
    return true;
  });
}

/** The rounds' statements a replay can judge, by number (1 to 7 in practice-sample.md): the member's parting and the
 *  coaching are new, but statement 1 (the opening), 4 (when she argues herself) and 5 (the time-out) are about turns
 *  the replay keeps as they were, so it cannot judge them. */
export const NOT_REPLAYED = [1, 4, 5];

/** Where the lines a grader's reason quotes are: "ending" when one is in the replayed ending, "kept" when they are
 *  only in turns the replay kept, or null when it quotes none it can find. A fail on a statement graded on every turn
 *  may come from a kept turn, which says nothing of the replayed ending. */
export function whereQuoted(why, ending, kept) {
  const flat = (s) => String(s ?? "").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\\"/g, '"').replace(/\s+/g, " ");
  // Each quoted stretch, cut at its sentences and at any quote marks it holds, so that a quote with a quote inside it,
  // or one whose last words the grader changed, is still found by its other sentences.
  const quotes = [...flat(why).matchAll(/"([^"]{12,})"/g)].flatMap((m) => m[1].split(/(?<=[.!?])\s+|"/))
    .map((q) => q.replace(/\.{3}|…/g, "").trim()).filter((q) => q.length >= 12);
  if (quotes.some((q) => flat(ending).includes(q))) return "ending";
  const before = kept.map((l) => flat(l.text)).join("\n");
  return quotes.some((q) => before.includes(q)) ? "kept" : null;
}

/** Up to perGroup cases for each group; with only (["run/file", ...]) given, just those, in that order. times: how
 *  often each is replayed. */
export function chosen(found, perGroup, only = [], times = 1) {
  const picked = only.length
    ? only.map((name) => found.find((c) => `${c.run}/${c.file}` === name)).filter((c) => c && replayable(c.report))
    : pickCases(found, perGroup);
  return picked.flatMap((c) => Array.from({ length: Math.max(1, times) }, () => c));
}
