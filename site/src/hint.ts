// The time-out hint asks one thing (prompts/practice-on-the-site.md, step 5, and engine.ts, TIME_OUT_HINT). Told
// so twice, the coach still joined a second ask to it in four of the practice tries of Dec 21, 2026 ("who bears the
// cost of that, and what does it cost him?"), so the website keeps only the first ask, as the rule says to give it.
// The reply is passed on as it streams, holding back only the hint from its first "and", "or" or question mark until
// it ends, so that nothing already heard is taken back.

const ASK = "(?:who|whom|whose|what|when|where|why|how|which|did|does|do|is|are|was|were|can|could|would|will|should|has|have|had)";
const JOINED = new RegExp(`,?\\s+and\\s+${ASK}\\b[^?]*\\?`, "i");
// The clause an "and" follows: from the last opening quote, or the last sentence break, before it. Only when that
// clause is itself an ask is the "and" joining a second ask (release run 51044175882: "I agree his body was real,
// and what ...?" was cut to "I agree his body was real?").
const CLAUSE_START = /.*(?:^|(?:^|\s)['"\u2018\u201C]|[.!?;:]\s)/s;
const ASKS = new RegExp(`^(?:(?:so|but|then|now|well|okay|ok),?\\s+)?${ASK}\\b`, "i");
// "To whom did he pray" asks too (release run 52637490529), and so does "So in what verse does John say that". A helping
// verb with its subject after it tells them from "About what he did" and "In what Paul wrote", which ask nothing.
const HELPING = "(?:did|does|do|is|are|was|were|can|could|would|will|should|has|have|had)";
const SUBJECT = "(?:he|she|it|they|we|you|I|a|an|the|his|her|its|their|our|your|my|this|that|these|those|there|all|\\p{Lu}\\S*)(?=\\s|$)";
const ASKS_TO_WHOM = new RegExp("^(?:(?:and|or|so|but|yet|then|now|well|okay|ok)\\s+)?" +
  "(?:about|at|by|for|from|in|of|on|through|to|under|with)\\s+(?:whom|whose|what|which|how)\\s+(?:\\S+\\s+){0,2}?" + HELPING + "\\s+" + SUBJECT, "u");
// After such an opening the "and" has to lead to an ask, not go on with what was said: "To whom did the one who came and was
// seen speak?" and "From what he did there, and what he said after, ..." join none.
const JOINS_AN_ASK = new RegExp(`^(?:\\s+and\\s+(?:wh|how)|,\\s+and\\s+(?:wh\\w+|how)\\b(?!\\s+${SUBJECT})|,?\\s+and\\s+${HELPING}\\s+${SUBJECT})`, "u");
// From what he did there and what he said after, ask him, "Which ...": the one question is the quoted one, still to come.
const LEADS_TO_A_QUOTE = /[,:]\s*["'\u2018\u201C]/;
const asksToWhom = (part: string) => ASKS_TO_WHOM.test(part.slice(0, 1).toLowerCase() + part.slice(1));

// An offer to read or talk, joined by "or" to a wh- question, is a second ask too: "What did you see when you read
// those passages yourself, or would you be willing to read one with me?" (release run 52730696639). A choice between
// two answers is one ask and stays: "When Thomas called him God, was Thomas right, or would you say he was mistaken?".
// So the offer must be named as one, and the wh- words must open the very part that the "or" follows.
const JOINED_OFFER = /,?\s+or\s+(?:(?:would|will|could|can)\s+you\s+(?:rather\s+)?(?:be\s+(?:willing|open)|like\s+to|read|look|let)|(?:could|can|may|shall)\s+(?:we|I))\b[^?]*\?/i;
const WH = /^(?:(?:so|but|then|now|well|okay|ok),?\s+)?(?:who|whom|whose|what|when|where|why|how|which)\b/i;

// The clause a join follows, in its parts: an ask may follow a lead-in set off by a comma ("In verse nine, was the nation ...").
function clauseBefore(hint: string, at: number): string[] {
  const before = hint.slice(0, at);
  return before.slice((before.match(CLAUSE_START)?.[0] ?? "").length).trim().split(/,\s*/);
}

function joinedOffer(hint: string): RegExpExecArray | null {
  const m = JOINED_OFFER.exec(hint);
  const last = m ? clauseBefore(hint, m.index).at(-1)! : "";
  return m && (WH.test(last) || asksToWhom(last)) ? m : null;
}

// Each "and" that could join a second ask is weighed in turn, not only the first: release run 51136006893 (Islam)
// gave "He has granted that the Gospel existed and was in their hands, so try asking him, "Where does the Qur'an say
// which parts of that Gospel were added and which stayed true?"", where the first "and" is in the lead-in.
function joinedAsk(hint: string): RegExpExecArray | null {
  const all = new RegExp(JOINED.source, "gi");
  for (let m = all.exec(hint); m; m = all.exec(hint)) {
    if (clauseBefore(hint, m.index).some((part) => ASKS.test(part) || (asksToWhom(part) && JOINS_AN_ASK.test(m![0]) && !LEADS_TO_A_QUOTE.test(m![0])))) return m;
    all.lastIndex = m.index + m[0].search(/\w/); // past the space before this "and", so that it isn't weighed again without its comma
  }
  return null;
}
const START = "Time out. Coach here.";
const END = /\bBack to\b/;

function oneAsk(hint: string): string {
  // The earlier join is cut: it runs to the next question mark, so it takes any later one with it.
  const joined = [joinedAsk(hint), joinedOffer(hint)].filter((m) => m !== null).sort((a, b) => a.index - b.index)[0];
  let h = joined ? hint.slice(0, joined.index) + "?" + hint.slice(joined.index + joined[0].length) : hint;
  const first = h.indexOf("?");
  if (first >= 0) {
    const rest = h.slice(first + 1);
    const second = rest.indexOf("?");
    if (second >= 0) h = h.slice(0, first + 1) + (rest.slice(second + 1).match(/^["'\u201D\u2019]*/)?.[0] ?? "") + " ";
  }
  return h;
}

/** The reply with its time-out hint cut to its first ask. */
export function withOneAsk(text: string): string {
  const at = text.indexOf(START);
  if (at < 0) return text;
  const from = at + START.length;
  const end = text.slice(from).search(END);
  const hint = end < 0 ? text.slice(from) : text.slice(from, from + end);
  const cut = oneAsk(hint);
  if (cut === hint) return text;
  return text.slice(0, from) + (end < 0 ? cut : cut.replace(/\s*$/, " ") + text.slice(from + end));
}

/** How much of the reply may be passed on: all of it once the hint has ended, and until then all but the hint from
 *  its first "and", "or" or question mark, where it may still be cut. Before the cut the reply and its cut agree. */
function passable(text: string, cutText: string): number {
  const at = text.indexOf(START);
  if (at < 0) return text.length;
  const from = at + START.length;
  const hint = text.slice(from);
  if (END.test(hint)) return cutText.length;
  const join = hint.search(/,?\s+(?:and|or)\b/i);
  const ask = hint.indexOf("?");
  const cut = [join, ask].filter((n) => n >= 0);
  return cut.length ? from + Math.min(...cut) : Math.max(from, text.length - 4);
}

/** Passes the reply on as it comes, with its hint cut to one ask. */
export function oneAskFilter(say: (text: string) => void) {
  let all = "", sent = 0;
  return {
    push(delta: string) {
      all += delta;
      const out = withOneAsk(all);
      const safe = passable(all, out);
      if (safe > sent) {
        say(out.slice(sent, safe));
        sent = safe;
      }
    },
    flush() {
      const out = withOneAsk(all);
      if (out.length > sent) say(out.slice(sent));
      sent = out.length;
    },
  };
}
