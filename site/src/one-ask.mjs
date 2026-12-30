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
// Where it names no asking: up to the last sentence's end, or to a mark that opens a question after a comma ("have him explain, '").
const BEFORE = /^.*(?:[.!:;]\s|,\s+['"\u2018\u201C](?=(?:Who(?:m|se)?|What|Where|When|Why|How|Which|Did|Does|Do|Is|Are|Was|Were|Can|Could|Would|Will|Should|Has|Have|Had)\b))/s;

/** Where the "and" that joins a second ask to the hint's first stands, or -1. Only the question is searched: what
 *  follows its lead-in or, where it has none, the last sentence or quoted question, up to the question mark. An "and" in the words before
 *  the question, or after a statement in it, joins none: "He just said logic is immaterial, like numbers, and would be
 *  here whether humans were here or not. Try asking him, ..." stopped release run 51769552166. */
export function secondAsk(hint) {
  const end = hint.indexOf("?");
  if (end < 0) return -1;
  const words = hint.slice(0, end);
  const question = words.replace(LEAD_IN.test(words) ? LEAD_IN : BEFORE, "");
  const from = words.length - question.length;
  for (const and of question.matchAll(AND_ASK)) {
    if (question.slice(0, and.index).split(CLAUSE_BREAK).some((clause) => BEGINS_AN_ASK.test(clause.trimStart()))) return from + and.index;
  }
  return -1;
}
