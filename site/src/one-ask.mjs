// Whether a time-out hint asks one thing or joins a second ask to its first. The website cuts a hint by this (hint.ts)
// and a practice round judges the hint by it (rounds/practice-shape.mjs), so that the two agree on what a second ask is:
// with a copy each, the site passed "To whom did he pray, and how does he speak of himself in that prayer?" and the
// round failed it (release run 52637490529).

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
// Where the lead-in names no asking ("Stay calm and have him explain, '"): up to the first mark that opens an ask after a comma.
const OPENS_QUOTED = new RegExp(`^.*?,\\s+['"\u2018\u201C](?=${BEGINS_AN_ASK.source.slice(1)})`, "is");
const CLOSES = /^["'\u201D\u2019]/;

// Words quoted whole inside the question, whose own "and" joins no ask: "Where John says 'the Word was with God and was
// God,' who is the Word with?". A quotation in which another opens is not taken, since a second ask may stand between two.
const INSIDE = "(?=\\p{L})(?:(?!(?<![\\p{L}\\p{N}])['\"\\u201C\\u2018](?=\\p{L}))[^?])*?(?<=\\S)";
const QUOTED_WHOLE = new RegExp("(?<![\\p{L}\\p{N}])(?:" + [["'", "'"], ['"', '"'], ["\u201C", "\u201D"], ["\u2018", "\u2019"]]
  .map(([open, close]) => open + INSIDE + close).join("|") + ")(?!\\p{L})", "gu");
const unquoted = (question) => question.replace(QUOTED_WHOLE, (q) => "_".repeat(q.length));

/** The question alone: the words up to the question mark, less those that lead into it. */
function questionIn(words, after) {
  if (LEAD_IN.test(words)) return words.replace(LEAD_IN, "");
  const last = words.replace(/^.*[.!:;]\s/s, "");
  return CLOSES.test(after) ? last.replace(OPENS_QUOTED, "") : last;
}

/** Where the "and" that joins a second ask to the hint's first stands, or -1. Only the question is searched:
 *  an "and" in the words before it, or after a statement in it, joins none. "He just said logic is immaterial, like
 *  numbers, and would be here whether humans were here or not. Try asking him, ..." stopped release run 51769552166. */
export function secondAsk(hint) {
  const end = hint.indexOf("?");
  if (end < 0) return -1;
  const words = hint.slice(0, end);
  const question = questionIn(words, hint.slice(end + 1));
  const from = words.length - question.length;
  for (const and of unquoted(question).matchAll(AND_ASK)) {
    if (question.slice(0, and.index).split(CLAUSE_BREAK).some((clause) => BEGINS_AN_ASK.test(clause.trimStart()))) return from + and.index;
  }
  return -1;
}
