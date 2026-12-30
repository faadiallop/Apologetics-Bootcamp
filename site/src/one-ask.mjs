// Where a second ask is joined by "and" to a time-out hint's first. The website cuts the hint there (hint.ts), and a
// practice round holds the hint that was heard against this same rule (rounds/practice-shape.mjs). With a rule each, the
// round failed "To whom did he pray, and how does he speak of himself in that prayer?", which the site had not known for
// two asks, and a release stopped (run 52637490529).
//
// It takes only what it is sure of: a second ask that is missed makes a longer hint, and a wrong cut makes half a sentence.

const ASK = "(?:who|whom|whose|what|when|where|why|how|which|did|does|do|is|are|was|were|can|could|would|will|should|has|have|had)";
// Up to the question mark with no sentence's end between: "He was quiet when pressed, and was sad. Ask him, ..." joins none.
const JOINED = new RegExp(`,?\\s+and\\s+${ASK}\\b[^?.!]*\\?`, "gi");
// The clause an "and" follows: from the last opening quote, or the last sentence break, before it. Only when that
// clause is itself an ask is the "and" joining a second ask (release run 51044175882: "I agree his body was real,
// and what ...?" was cut to "I agree his body was real?").
const CLAUSE_START = /.*(?:^|(?:^|\s)['"\u2018\u201C]|[.!?;:]\s)/s;
const ASKS = new RegExp(`^(?:(?:so|but|then|now|well|okay|ok),?\\s+)?${ASK}\\b`, "i");
// "To whom did he pray" and "In what verse does he say so" ask too; "About what he did" does not. There the "and" has to
// be plain: after a comma, or before a question word. "To whom did the one who came and was seen speak?" asks one thing.
const ASKS_TO_WHOM = /^(?:about|at|by|for|from|in|of|on|through|to|under|with)\s+(?:whom|whose|what|which|how)\s+(?!(?:he|she|it|they|we|you|i|the|his|her|their)\b)/i;
const PLAIN = /^(?:,|\s+and\s+(?:wh|how))/i;

/** The words that join a second ask to the hint's first, up to its question mark, or null. Each "and" that could join
 *  one is weighed in turn, not only the first: release run 51136006893 (Islam) gave "He has granted that the Gospel
 *  existed and was in their hands, so try asking him, "Where does the Qur'an say which parts of that Gospel were added
 *  and which stayed true?"", where the first "and" is in the lead-in. */
export function joinedAsk(hint) {
  const all = new RegExp(JOINED);
  for (let m = all.exec(hint); m; m = all.exec(hint)) {
    const before = hint.slice(0, m.index);
    const clause = before.slice((before.match(CLAUSE_START)?.[0] ?? "").length).trim();
    // The ask may follow a lead-in set off by a comma ("In verse nine, was the nation ...").
    if (clause.split(/,\s*/).some((part) => ASKS.test(part) || (ASKS_TO_WHOM.test(part) && PLAIN.test(m[0])))) return m;
    all.lastIndex = m.index + 1;
  }
  return null;
}
