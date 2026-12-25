// Free script checks on a practice round's replies: what a regex can settle about the time-out hint and the
// coaching's quoted line, so a round shows these faults without a model judging them.

const ASK = "(?:who|whom|whose|what|when|where|why|how|which|did|does|do|is|are|was|were|can|could|would|will|should|has|have|had)";
const AND_ASK = new RegExp(`\\band\\s+${ASK}\\b`, "gi");
const BEGINS_AN_ASK = new RegExp(`^(?:(?:so|but|then|now|well|okay|ok),?\\s+)?${ASK}\\b`, "i");
const CLAUSE_BREAK = /,\s*|[.!:;]\s+|(?:^|\s)['"\u2018\u201C]/;
const OPENED_BY = { "'": "'", '"': '"', "\u2019": "\u2018", "\u201D": "\u201C" };

/** The coach's words between "Time out. Coach here." and "Back to", or null when the reply has no time-out. */
export function hintOf(reply) {
  const m = String(reply ?? "").match(/Time out\. Coach here\.([\s\S]*?)\bBack to\b/);
  return m ? m[1].trim() : null;
}

/** The words of a hint's question alone: from the quotation mark that the one after its "?" closes, or, where none
 *  does, from the end of the sentence before it. */
function questionIn(hint) {
  const [words, after] = hint.split("?");
  const opened = OPENED_BY[after[0]];
  return words.replace(opened ? new RegExp(`^.*(?:^|\\s)${opened}`, "s") : /^.*[.!:;]\s/s, "");
}

/** One question that asks one thing: one question mark, and in the question no "and" that joins a second ask to a first.
 *  An "and" in the words before the question, or after a statement in it, joins none: "He just said logic is immaterial,
 *  like numbers, and would be here whether humans were here or not. Try asking him, ..." stopped release run 51769552166. */
export function asksOneThing(hint) {
  if ((hint.match(/\?/g) ?? []).length !== 1) return false;
  const question = questionIn(hint);
  const asked = (words) => words.split(CLAUSE_BREAK).some((clause) => BEGINS_AN_ASK.test(clause));
  return [...question.matchAll(AND_ASK)].every((and) => !asked(question.slice(0, and.index)));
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
