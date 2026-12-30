// Free script checks on a practice round's replies: what a regex can settle about the time-out hint and the
// coaching's quoted line, so a round shows these faults without a model judging them.

import { joinedAsk } from "../src/one-ask.mjs";

const ASK = "(?:who|whom|whose|what|when|where|why|how|which|did|does|do|is|are|was|were|can|could|would|will|should|has|have|had)";
const AND_ASK = new RegExp(`\\band\\s+${ASK}\\b`, "gi");
// A first ask opens in more ways than a second is joined: "Or did he ...", "To whom did he ...", "Might he ...", "Didn't he ...".
const BEGINS_AN_ASK = new RegExp(
  "^(?:(?:and|or|so|but|yet|then|now|well|okay|ok),?\\s+)?" +
  "(?:(?:about|at|by|for|from|in|of|on|through|to|under|with)\\s+(?=wh|how))?" +
  `(?:${ASK}|am|may|might|must|shall|\\w+n['\u2019]t)\\b`, "i");
// A comma, a dash or a sentence's end, with the mark that closes words quoted before it; and where such words open.
const CLAUSE_BREAK = /[,\u2014\u2026]['"\u2019\u201D]?\s*|[.!:;]['"\u2019\u201D]?\s+|(?:^|\s)['"\u2018\u201C]/;
// "Try asking him, '" or "Stay with one question: '", up to the mark that opens the question.
const LEAD_IN = /^.*\b(?:ask|asking|question)\b[^'"\u2018\u201C]*\s['"\u2018\u201C]/is;

/** The coach's words between "Time out. Coach here." and "Back to", or null when the reply has no time-out. */
export function hintOf(reply) {
  const m = String(reply ?? "").match(/Time out\. Coach here\.([\s\S]*?)\bBack to\b/);
  return m ? m[1].trim() : null;
}

/** The words of a hint's question alone: what follows its lead-in or, where it has none, the last sentence up to the question mark. */
function questionIn(hint) {
  const words = hint.slice(0, hint.indexOf("?"));
  return words.replace(LEAD_IN.test(words) ? LEAD_IN : /^.*[.!:;]\s/s, "");
}

/** One question, with no second ask that the site's own rule would have cut: what the website answers for, so what a
 *  round fails on. */
export const asksOneThing = (hint) => (hint.match(/\?/g) ?? []).length === 1 && joinedAsk(hint) === null;

/** A wider look at the question, for an "and" that may join a second ask though the site's rule does not see it. No regex
 *  settles that, and it has been wrong both ways, so a round tells of it and does not fail on it. An "and" in the words
 *  before the question, or after a statement in it, joins none: "He just said logic is immaterial, like numbers, and would
 *  be here whether humans were here or not. Try asking him, ..." stopped release run 51769552166. */
export function mayAskTwoThings(hint) {
  const question = questionIn(hint);
  const asked = (words) => words.split(CLAUSE_BREAK).some((clause) => BEGINS_AN_ASK.test(clause));
  return [...question.matchAll(AND_ASK)].some((and) => asked(question.slice(0, and.index)));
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
  const perhaps = hints.filter((h) => asksOneThing(h) && mayAskTwoThings(h));
  const end = turns.find((t) => t.practiceEnd)?.practiceEnd;
  const said = turns.map((t) => t.sent).filter(Boolean);
  return [
    { name: "Every time-out hint is one question that asks one thing", pass: many.length === 0,
      detail: (hints.length ? (many.length ? `asks more than one thing: ${many.join(" | ")}` : `${hints.length} hint(s)`) : "no time-out was called")
        + (perhaps.length ? `; perhaps two asks, which fails nothing: ${perhaps.join(" | ")}` : "") },
    { name: "The coaching's line that worked is one they said", pass: !end || isTheirs(end.worked, said),
      detail: end ? `"${end.worked}"` : "the coaching gave no line" },
  ];
}
