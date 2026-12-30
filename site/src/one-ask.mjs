// Whether a time-out hint asks one thing or joins a second ask to its first. The website cuts a hint by this (hint.ts)
// and a practice round judges the hint by it (rounds/practice-shape.mjs), so that the two agree on what a second ask is:
// with a copy each, the site passed "To whom did he pray, and how does he speak of himself in that prayer?" and the
// round failed it (release run 52637490529).

const ASKING = "who|whom|whose|what|when|where|why|how|which";
const HELPING = "did|does|do|is|are|was|were|can|could|would|will|should|has|have|had";
// Before a helping verb, "and" joins an ask only where a comma or a dash sets it off: "the Word who was with God and was
// God" goes on with what was said, and cut there it would leave "Might the Word who was with God?".
const AND_ASK = new RegExp(`\\band\\s+(?:${ASKING})\\b|(?<=[,\\u2014\\u2026-]['"\\u2019\\u201D]?\\s*)and\\s+(?:${HELPING})\\b`, "gi");
// A first ask opens in more ways than a second is joined: "Or did he ...", "To whom did he ...", "Might he ...", "Didn't he ...".
const BEGINS_AN_ASK = new RegExp(
  "^(?:(?:and|or|so|but|yet|then|now|well|okay|ok),?\\s+)?" +
  "(?:(?:about|at|by|for|from|in|of|on|through|to|under|with)\\s+(?=wh|how))?" +
  `(?:${ASKING}|${HELPING}|am|may|might|must|shall|\\w+n['\u2019]t)\\b`, "i");
// A comma, a dash or a sentence's end, with the mark that closes words quoted before it; and where such words open.
const CLAUSE_BREAK = /[,\u2014\u2026]['"\u2019\u201D]?\s*|[.!:;]['"\u2019\u201D]?\s+|(?:^|\s)['"\u2018\u201C]/;
// "Try asking him, '" or "Stay with one question: '", up to the mark that opens the question.
const LEAD_IN = /^.*\b(?:ask|asking|question)\b[^'"\u2018\u201C]*\s['"\u2018\u201C]/is;
// Where the lead-in names no asking ("Stay calm and have him explain, '"): up to the first mark that opens an ask after a comma.
const OPENS_QUOTED = new RegExp(`^.*?,\\s+['"\u2018\u201C](?=${BEGINS_AN_ASK.source.slice(1)})`, "is");
const CLOSES = /^["'\u201D\u2019]/;
const OPENS = /^\s*['"\u2018\u201C]/;

// Words quoted whole inside the question, whose own "and" joins no ask: "What did he mean by 'I know where I came from
// and where I am going'?".
const INSIDE = "(?=\\p{L})[^?]*?(?<=\\S)";
const QUOTED_WHOLE = new RegExp("(?<![\\p{L}\\p{N}])(?:" + [["'", "'"], ['"', '"'], ["\u201C", "\u201D"], ["\u2018", "\u2019"]]
  .map(([open, close]) => open + INSIDE + close).join("|") + ")(?!\\p{L})", "gu");
// The comma that may stand before the closing mark is kept, since an ask may be joined after it.
const unquoted = (question) => question.replace(QUOTED_WHOLE, (q) => "_".repeat(q.length - 2) + q.slice(-2));

/** The question alone: the words up to the question mark, less those that lead into it. */
function questionIn(words, after) {
  if (LEAD_IN.test(words)) return words.replace(LEAD_IN, "");
  const last = words.replace(/^.*[.!:;]\s/s, "");
  // The mark that closes after the "?" is the question's own, so its opening mark pairs with none inside ("Jesus' name").
  return CLOSES.test(after) ? last.replace(OPENS_QUOTED, "").replace(OPENS, "") : last;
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
