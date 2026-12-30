// The time-out hint asks one thing (prompts/practice-on-the-site.md, step 5, and engine.ts, TIME_OUT_HINT). Told
// so twice, the coach still joined a second ask to it in four of the practice tries of Dec 21, 2026 ("who bears the
// cost of that, and what does it cost him?"), so the website keeps only the first ask, as the rule says to give it.
// The reply is passed on as it streams, holding back only the hint from its first "and" or question mark until it
// ends, so that nothing already heard is taken back.

import { secondAsk } from "./one-ask.mjs";

const START = "Time out. Coach here.";
const END = /\bBack to\b/;
const JOINS = /[\s,;\u2014\u2026-]*$/; // what sets a joined "and" off from the ask before it

function oneAsk(hint: string): string {
  const and = secondAsk(hint);
  let h = and < 0 ? hint : hint.slice(0, and).replace(JOINS, "") + hint.slice(hint.indexOf("?", and));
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

const HELD = 8; // the last letters of a hint are held back, since " \u2014 and" may be on its way

/** How much of the reply may be passed on: all of it once the hint has ended, and until then all but the hint from
 *  its first "and" or question mark, where it may still be cut. Before the cut the reply and its cut agree. */
function passable(text: string, cutText: string): number {
  const at = text.indexOf(START);
  if (at < 0) return text.length;
  const from = at + START.length;
  const hint = text.slice(from);
  if (END.test(hint)) return cutText.length;
  const and = hint.search(/[\s,;\u2014\u2026-]*\band\b/i);
  const ask = hint.indexOf("?");
  const cut = [and, ask].filter((n) => n >= 0);
  return cut.length ? from + Math.min(...cut) : Math.max(from, text.length - HELD);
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
