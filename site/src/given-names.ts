// The member calls the trainee by no name they have not given him (prompts/practice-on-the-site.md, step 3). Told so,
// the icon veneration member still called the trainee "Mark" (run 50945358247) and "Marcus" (run 50947130932), names
// no one had given: "By the church's memory, Mark." So the website takes a name used as a word of address at the end
// of one of his clauses out of his lines, unless the trainee gave it or it is one he may say (God, a book, a place).
// It takes one only after a word that begins in lower case, or one that opens a sentence and is never a name ("Thanks,
// Tom."), so that a list ("Matthew, Mark.") is left alone. The reply is passed
// on as it streams, holding back only a comma and the word after it until the next mark decides it.

import { withoutSiteNotes } from "./round";

const MARK_OPEN = "<member>";
const MARK_CLOSE = "</member>";
const ALWAYS = ["God", "Lord", "Jesus", "Christ", "Allah", "Son", "Spirit", "Amen", "Mary", "Muhammad", "Moses", "Abraham", "Israel",
  "Jerusalem", "Rome", "Scripture", "Church", "Bible", "Gospel", "Quran", "Torah", "Messiah", "Sir", "Madam",
  // The names by which Witnesses and Hebrew Israelites call God and Jesus.
  "Jehovah", "Yahweh", "Yah", "Yahawah", "Yahawashi", "Yahuah", "Yahusha", "Yahoshua", "Yeshua", "Ahayah"];
// Release run 51577871752 and site round 51596302001: called "Father", the priest called the trainee "Father" back in
// line after line, though step 3 says he gives them no title. So once they have called him Father, the title goes as a name
// does. God is called Father in every group, so it is otherwise left alone; and even then it stays after a word that says
// someone prays or speaks ("he prayed, Father") or before "if" ("Father, if You are willing"), and after a word that opens
// a sentence unless what follows speaks to the hearer ("Now, Father, glorify Me").
const PRAY_WORDS = "pray(?:s|ed|ing)?|cr(?:y|ies|ied|ying)|say|saying|says|said|out|loud";
const PRAYS = new RegExp(`^(?:${PRAY_WORDS})$`, "i");
const isPrayer = (before: string, name: string) => name === "Father" && PRAYS.test(before);

/** The names he may use to them: the ones they gave, and Father as a name for God until they call him by it ("Hello,
 *  Father Kostas"). God's name in their own lines is no such call ("one God, Father, Son and Holy Spirit"). */
export function keptNames(traineeLines: string[], his: string | null = null): string[] {
  const call = new RegExp(
    String.raw`(?:^|[.,!?;:]\s*|\b(?:you|thanks|hello|hi|hey|okay|well|yes|no|but|morning|afternoon|evening|night|goodbye)\s+)` +
      String.raw`(?<!(?<!\p{L})(?:${PRAY_WORDS}),\s*)father${his ? String.raw`(?:\s+${his})?` : ""}(?=\s*(?:[.,!?;:]|$))(?!\s*,?\s*(?:and\s+)?(?:the\s+)?son(?!\p{L}))`, "iu");
  const called = traineeLines.some((line) => call.test(withoutSiteNotes(line).replace(new RegExp(QUOTED, "g"), " ").trim()));
  return called ? givenNames(traineeLines) : [...givenNames(traineeLines), "Father"];
}
// The word before the name begins in lower case, or is a word that opens a sentence and is never a name ("Thanks").
// A word may open a quotation ("said 'die,' Isaac"), but a letter and an apostrophe before it are part of a word.
const OPENERS = "Look|Well|Yes|No|Okay|Ok|Listen|See|Now|So|Oh|Ah|Sure|Thanks|Hey|Hi|Hello|Alright|Right|True|Fair|Indeed|Honestly";
const BEFORE = String.raw`((?<!\p{L}['\u2019]?)(?:\p{Ll}[\p{L}'\u2019]*|${OPENERS}))`;
// Run 51082645721: "might have said 'die,' Isaac." The quotation's closing mark after the comma stays.
const ADDRESS = new RegExp(BEFORE + String.raw`,(['\u2019]?)\s*([A-Z][a-z'\u2019]+)(?=\s*[.!?…])`, "gu");
// Run 51060881359 (Latter-day Saints): "I hear you,Jordan, but", "I'll be honest, Jordan, I". In the middle of his
// sentence a name is taken only when the word after it is one that goes on speaking to the hearer ("but", "I", "you"),
// so that a name beside the word it explains ("his brother, James, did not") or in a list ("Peter, and John") stays,
// and never inside a quotation. A name in Scripture is no help here: Jordan is a river there.
const MID_ADDRESS = new RegExp(BEFORE + String.raw`,\s*([A-Z][a-z'\u2019]+),\s*(?=(?:but|I|you|we|if|so|please|honestly|though)(?!\p{L}))`, "gu");
// Run 51082645721: "Well, Isaac, Jonah was in the fish". After a word that opens a sentence and is never a name, a
// name set off by commas is taken whatever follows it. After a word in capitals it is kept, since there a name may
// end a list ("Abraham, Isaac."), so "about Sheol, Isaac." still goes through.
const OPENED_ADDRESS = new RegExp(String.raw`((?<![\p{L}'\u2019])(?:${OPENERS})),\s*([A-Z][a-z'\u2019]+),\s*`, "gu");
const QUOTED = /("[^"]*"?|\u201c[^\u201d]*\u201d?)/;

/** The names the trainee gave as theirs ("I'm Grace", "my name is Grace"), never one from the member's lines that a site
 *  note in their line quotes (engine.ts, memberNote). */
export function givenNames(traineeLines: string[]): string[] {
  const names: string[] = [];
  for (const line of traineeLines)
    for (const m of withoutSiteNotes(line).matchAll(/\b(?:I'm|I am|my name is|my name's|call me|this is)\s+([A-Z][a-z'\u2019]+)/g)) names.push(m[1]);
  return names;
}

function cleanLine(line: string, keep: Set<string>): string {
  return line
    .split(QUOTED)
    .map((part, i) => (i % 2 ? part : part
      .replace(ADDRESS, (whole, before: string, quote: string, name: string) => (keep.has(name) || isPrayer(before, name) ? whole : before + quote))
      .replace(MID_ADDRESS, (whole, before: string, name: string, at: number, all: string) =>
        (keep.has(name) || isPrayer(before, name) || (name === "Father" && /^if\b/.test(all.slice(at + whole.length))) ? whole : `${before}, `))
      .replace(OPENED_ADDRESS, (whole, before: string, name: string) => (keep.has(name) || name === "Father" ? whole : `${before}, `))))
    .join("");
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

/** Held back: a last comma and the name-like word after it, and a comma and the word after that, until what follows
 *  shows whether it is an address. What is passed on never ends in a comma and a name-like word, whose fate the words
 *  after it decide. */
function heldFrom(text: string): number {
  const m = text.match(/,['\u2019]?\s*(?:[A-Z][a-z'\u2019]*\s*(?:,\s*\p{L}*)?)?$/u);
  let at = m ? text.length - m[0].length : text.length;
  for (let before; (before = text.slice(0, at).match(/,['\u2019]?\s*[A-Z][a-z'\u2019]*\s*$/)); ) at -= before[0].length;
  return at;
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
