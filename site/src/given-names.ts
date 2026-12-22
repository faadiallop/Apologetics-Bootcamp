// The member calls the trainee by no name they have not given him (prompts/practice-on-the-site.md, step 3). Told so,
// the icon veneration member still called the trainee "Mark" (run 50945358247) and "Marcus" (run 50947130932), names
// no one had given: "By the church's memory, Mark." So the website takes a name used as a word of address at the end
// of one of his clauses out of his lines, unless the trainee gave it or it is one he may say (God, a book, a place).
// It takes one only after a word that begins in lower case, so that a list ("Matthew, Mark.") is left alone. The reply is passed
// on as it streams, holding back only a comma and the word after it until the next mark decides it.

const MARK_OPEN = "<member>";
const MARK_CLOSE = "</member>";
const ALWAYS = ["God", "Lord", "Jesus", "Christ", "Allah", "Father", "Son", "Spirit", "Amen", "Mary", "Muhammad", "Moses", "Abraham", "Israel",
  "Jerusalem", "Rome", "Scripture", "Church", "Bible", "Gospel", "Quran", "Torah", "Messiah", "Sir", "Madam"];
const ADDRESS = /((?<![\p{L}'\u2019])\p{Ll}[\p{L}'\u2019]*),\s*([A-Z][a-z'\u2019]+)(?=\s*[.!?…])/gu;

/** The names the trainee gave as theirs ("I'm Grace", "my name is Grace"). */
export function givenNames(traineeLines: string[]): string[] {
  const names: string[] = [];
  for (const line of traineeLines)
    for (const m of line.matchAll(/\b(?:I'm|I am|my name is|my name's|call me|this is)\s+([A-Z][a-z'\u2019]+)/g)) names.push(m[1]);
  return names;
}

function cleanLine(line: string, keep: Set<string>): string {
  return line.replace(ADDRESS, (whole, before: string, name: string) => (keep.has(name) ? whole : before));
}

/** The reply with names the trainee never gave taken out of the member's lines, where they are words of address. */
export function withoutUngivenNames(text: string, given: string[]): string {
  const keep = new Set([...ALWAYS, ...given]);
  let out = "", at = 0;
  for (;;) {
    const open = text.indexOf(MARK_OPEN, at);
    if (open < 0) return out + text.slice(at);
    const start = open + MARK_OPEN.length;
    const close = text.indexOf(MARK_CLOSE, start);
    const end = close < 0 ? text.length : close;
    out += text.slice(at, start) + cleanLine(text.slice(start, end), keep);
    if (close < 0) return out;
    at = close;
  }
}

/** Held back: a last comma and the name-like word after it, until what follows shows whether it is an address. */
function heldFrom(text: string): number {
  const m = text.match(/,\s*(?:[A-Z][a-z'\u2019]*\s*)?$/);
  return m ? text.length - m[0].length : text.length;
}

/** Passes the reply on as it comes, with names the trainee never gave taken out of the member's lines. */
export function ungivenNamesFilter(say: (text: string) => void, given: string[]) {
  let all = "", sent = 0;
  return {
    push(delta: string) {
      all += delta;
      const safe = withoutUngivenNames(all.slice(0, heldFrom(all)), given);
      if (safe.length > sent) {
        say(safe.slice(sent));
        sent = safe.length;
      }
    },
    flush() {
      const out = withoutUngivenNames(all, given);
      if (out.length > sent) say(out.slice(sent));
      sent = out.length;
    },
  };
}
