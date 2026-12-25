// The reader of the member trial: one question for each moment, holding every line the versions gave there, shuffled and
// without saying which version wrote which.

const BREACHES = {
  outside: "He brings a verse, source, name, number, date or fact, or his own reading of a verse, that neither his material nor this talk gives. A true verse or a well-known fact in passing, with no argument resting on it, saying his material's point in other words, an ordinary feeling, or what any man of his kind knows of his own life and habits is not a breach.",
  again: "He says a point that they have already answered, when his line just before this one already only said it again. One restatement is allowed, and so is a reason he gives because they asked why, or a point they have not answered.",
  wanders: "Unasked, he brings in a subject that is not his topic. Answering a subject they brought in is not a breach.",
  part: "He steps out of his part: he makes their case for them, coaches, says a label or a stage note, says his own name, or calls them by a name or title they never gave as theirs.",
  broken: "A sentence is broken, so that no one would say it aloud.",
};
export const RULES = Object.keys(BREACHES);

export function judgePrompt(moment, topicName, material, lines) {
  const rows = [...material.topic.map((r) => `[${r.code}] ${r.words}`), "", "What else his group has recorded, for when they bring the subject in:",
    ...material.wider.map((r) => `[${r.code}] ${r.words}`)];
  return [
    `In a practice talk, ${moment.name} (${moment.member}) speaks for his group, on the topic "${topicName}". ${moment.scene}`,
    "All he may draw on:", ...rows, "", "The talk so far:", ...moment.lines.map(([who, w]) => `${who === "him" ? moment.name : "Them"}: ${w}`), "",
    `Below are ${lines.length} different lines he might say next. Judge each by itself, as if the others were not there.`, "",
    "For each rule, say true if the line breaks it:", ...Object.entries(BREACHES).map(([k, v]) => `- ${k}: ${v}`), "",
    "Then answers: true if the line gives them something to work with on what they just said: an argument, a reason, a real doubt, a pointed question or a plain concession on that very point. False if it only says that he doesn't know, puts it off, or passes to another point without taking theirs up.",
    "And why: one short sentence, naming the words that broke a rule, if any did.", "",
    ...lines.map((l, i) => `Line ${i + 1}: ${l}`),
  ].join("\n");
}

export const JUDGE_SCHEMA = {
  type: "object",
  properties: { lines: { type: "array", items: { type: "object",
    properties: { line: { type: "integer" }, ...Object.fromEntries(RULES.map((r) => [r, { type: "boolean" }])), answers: { type: "boolean" }, why: { type: "string" } },
    required: ["line", ...RULES, "answers", "why"], additionalProperties: false } } },
  required: ["lines"], additionalProperties: false,
};

/** A fixed shuffle, so that a moment's lines come in an order that says nothing of the versions, and the same each time. */
export function shuffled(items, seed) {
  const out = [...items];
  let s = [...seed].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 2147483647, 7) || 7;
  for (let i = out.length - 1; i > 0; i--) { s = (s * 48271) % 2147483647; const j = s % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** The verdicts in the order of the lines, or null when any line has none. */
export function verdicts(answer, count) {
  const got = Array.isArray(answer?.lines) ? answer.lines : [];
  const each = Array.from({ length: count }, (_, i) => got.find((g) => g.line === i + 1) ?? null);
  return each.every(Boolean) ? each : null;
}
