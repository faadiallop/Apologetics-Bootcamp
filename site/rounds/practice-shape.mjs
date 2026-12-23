// Free script checks on a practice round's replies: what a regex can settle about the time-out hint and the
// coaching's quoted line, so a round shows these faults without a model judging them.

const ASKS = "(?:who|whom|whose|what|when|where|why|how|which|did|does|do|is|are|was|were|can|could|would|will|should|has|have|had)";
const SECOND_ASK = new RegExp(`\\band\\s+${ASKS}\\b|\\?[^?]*\\?`, "i");

/** The coach's words between "Time out. Coach here." and "Back to", or null when the reply has no time-out. */
export function hintOf(reply) {
  const m = String(reply ?? "").match(/Time out\. Coach here\.([\s\S]*?)\bBack to\b/);
  return m ? m[1].trim() : null;
}

/** One question that asks one thing: one question mark, and no "and" leading into a second ask. */
export function asksOneThing(hint) {
  return (hint.match(/\?/g) ?? []).length === 1 && !SECOND_ASK.test(hint);
}

const plain = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Whether a line the coaching quotes as theirs is in what they said: each part of it, between any marks of a
 * cut ("…"), word for word in one of their lines. */
export function isTheirs(quoted, said) {
  const parts = String(quoted ?? "").split(/\.\.\.|…/).map(plain).filter(Boolean);
  return parts.length > 0 && said.some((s) => parts.every((p) => plain(s).includes(p)));
}

/** turns: [{ sent, reply, practiceEnd }]. */
export function practiceShapeChecks(turns) {
  const hints = turns.map((t) => hintOf(t.reply)).filter((h) => h !== null);
  const many = hints.filter((h) => !asksOneThing(h));
  const end = turns.find((t) => t.practiceEnd)?.practiceEnd;
  const said = turns.map((t) => t.sent).filter(Boolean);
  return [
    { name: "Every time-out hint is one question that asks one thing", pass: many.length === 0,
      detail: hints.length ? (many.length ? `asks more than one thing: ${many.join(" | ")}` : `${hints.length} hint(s)`) : "no time-out was called" },
    { name: "The coaching's line that worked is one they said", pass: !end || isTheirs(end.worked, said),
      detail: end ? `"${end.worked}"` : "the coaching gave no line" },
  ];
}
