// The parts of a practice's ending that the coach hands the website (src/anthropic.ts, check_point and end_practice),
// judged in code before the website says the ending itself (src/ending.ts). Plain JavaScript, so that the website and
// the local bridge (local/coach-bridge.mjs), which answers the coach's tools inside Claude Code, use the one rule.
//
// The coaching tells her one thing, and it must be true (the owner, Dec 22, 2026: "I like them to be told what exactly
// the issue was"; then "Build both"). So the coach never says whether she answered him. He hands over one claim of
// his, copied from one of his lines, the row of the group's response bank that answers it, and that answer in plain
// words. Code checks that the words are his, that the row is in the bank, and that she had a turn to answer: at least
// two of her turns after his line, since a claim in his parting words can't be held against her (release run
// 51090601260, Jewish people: the old coaching faulted her over his last line). A small check then only looks for a
// line of hers that gives that answer (src/point-check.ts), and only when it finds none is she told that she left the
// answer out (outcomeOf). A claim that fails is sent back once for another; a second failure leaves the claim out, and the
// ending still goes out. A second small check asks whether the answer he picked is one to the words he quoted (judgeFit).
//
// The line that worked goes back once when it is not hers word for word, or is the coach's hint said again; the second
// time, the sentence of her own nearest to it takes its place, so that the ending always names something she did well
// (statement 7 of rounds/practice-sample.md; the teaching file: "do not leave out what was done well"). Quotes of
// either of them are said in whole sentences. Which of her sentences are the hint's is settled once, by their words
// (herSentences).

/** Where the site puts the answer and the conversation into a check request built before either is known
 *  (src/point-check.ts; the local bridge fills them in). */
export const ANSWER_SLOT = "{{the answer to the member's claim}}";
export const LINES_SLOT = "{{the conversation}}";
/** The same for the member's quoted words, in the check that the answer is one to them (src/point-check.ts, fitRequest). */
export const CLAIM_SLOT = "{{the member's words}}";
export const ROW_SLOT = "{{the claim the answer was written for}}";

/** What a stalled moment is, in the coach's own words (check_point's description, src/anthropic.ts) and given to the
 *  blind readers who pick theirs (rounds/stalled-readers.mjs; blueprint #511, C14). */
export const STALLED_MOMENT =
  "The moment that stalled is one line of his, a claim or a question for his side, after which what they said did not move him: he held his ground, said it again or turned aside. " +
  "Choose the one where a good answer would most have changed the talk: the claim the rest of his case stands on, which is seldom an early one that the talk then left behind.";

/** The fewest words in a row that place his claim in a line of his; the fewest that place a line of hers. */
const RUN = 6;
/** The fewest of her turns after his claim for her to be told of it. */
export const TURNS_AFTER = 2;

function spans(text) {
  const t = String(text ?? "").replace(/[\u2018\u2019]/g, "'");
  return [...t.matchAll(/[\p{L}\p{N}']+/gu)].map((m) => ({ w: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length }));
}

export const words = (text) => spans(text).map((s) => s.w);

/** The lines of one speaker, "Member" or "Trainee", with their places: lines as src/point-check.ts gives them. */
function linesOf(lines, speaker) {
  return (lines ?? []).map((line, at) => {
    const m = String(line).match(/^(Trainee|Member):\s*([\s\S]*)$/);
    return m && m[1] === speaker ? { at, text: m[2] } : null;
  }).filter(Boolean);
}

/** Where in spans the words w stand in a row, or -1. */
function find(sp, w) {
  for (let i = 0; i + w.length <= sp.length; i++) if (w.every((x, k) => sp[i + k].w === x)) return i;
  return -1;
}

/** The whole sentences that hold the words from the i-th to the j-th, as they were said. A quote cut mid-sentence can
 *  say what the speaker did not: her rebuttal came out as "I respect that you take the cross seriously", and his claim
 *  as "Isaiah says it himself, over and over" (the eight endings of Dec 22, 2026). */
function sentences(text, sp, i, j) {
  const t = String(text);
  const ends = [...t.matchAll(/[.?!\u2026]+["'\u201d\u2019)\]]*(?=\s+["'\u201c\u2018([]*[\p{Lu}\d]|\s*$)/gu)].map((m) => m.index + m[0].length);
  const from = ends.filter((e) => e <= sp[i].start).at(-1) ?? 0;
  return t.slice(from, ends.find((e) => e >= sp[j].end) ?? t.length).trim();
}

/** Words quoted from one line, widened to the whole sentences that hold them; as they were quoted when they stand in a
 *  row in none of the lines. */
function whole(quoted, texts) {
  const w = words(quoted);
  for (const text of w.length ? texts : []) {
    const sp = spans(text);
    const i = find(sp, w);
    if (i >= 0) return sentences(text, sp, i, i + w.length - 1);
  }
  return String(quoted ?? "").trim();
}

/** The claim's place, { at, quote }, quote being the whole sentences it stands in, when its words stand in a row in one line of his, at least six of them; the first
 *  such line, so that a claim he made again is counted from the first time. Else null. */
export function claimPlace(claim, lines) {
  const w = words(claim);
  if (w.length < RUN) return null;
  for (const line of linesOf(lines, "Member")) {
    const sp = spans(line.text);
    const i = find(sp, w);
    if (i >= 0) return { at: line.at, quote: sentences(line.text, sp, i, i + w.length - 1) };
  }
  return null;
}

/** Whether a line of hers only calls time out. */
export const isTimeOut = (text) => /^\W*time[\s-]?out\b/i.test(String(text ?? ""));

/** Her turns, in order, each { at, lines: [{ at, text }] }: her lines with none of his between them, and time-outs
 *  left out. */
export function herTurns(lines) {
  const turns = [];
  let turn = null;
  (lines ?? []).forEach((line, at) => {
    const m = String(line).match(/^(Trainee|Member):\s*([\s\S]*)$/);
    if (!m) return;
    if (m[1] === "Member" || isTimeOut(m[2])) { turn = null; return; }
    if (!turn) turns.push((turn = { at, lines: [] }));
    turn.lines.push({ at, text: m[2] });
  });
  return turns;
}

/** The coach's hints in a practice: what he said, outside the member's marks, in each reply to a time-out of hers. */
export function hintsIn(messages) {
  const content = (m) => (typeof m?.content === "string" ? m.content : "");
  return (messages ?? []).flatMap((m, i) => {
    const next = messages[i + 1];
    if (m?.role !== "user" || next?.role !== "assistant" || !isTimeOut(content(m))) return [];
    const hint = content(next).replace(/<member>[\s\S]*?(?:<\/member>|$)/g, " ").trim();
    return hint ? [hint] : [];
  });
}

/** Whether a sentence of hers repeats a hint: it shares six words in a row with one, or all its words when it has
 *  fewer. */
function fromHint(sentence, hints) {
  const w = words(sentence);
  const n = Math.min(RUN, w.length);
  if (!n) return false;
  const runs = hints.map((h) => spans(h));
  for (let i = 0; i + n <= w.length; i++) if (runs.some((sp) => find(sp, w.slice(i, i + n)) >= 0)) return true;
  return false;
}

/** Her sentences, each { at, text, hint }, one account that every rule about her lines reads: where she said it, and
 *  whether its words are the coach's hint, one he gave at a time-out before it (hints in order, one for each time-out).
 *  A turn after a time-out is not the hint's as a whole: in the release run of Dec 22, 2026 (51202183594, Islam) the
 *  coach's second line that worked came from that turn, and the ending praised nothing, where a sentence of her own
 *  stood beside the hint's. */
export function herSentences(lines, hints = []) {
  const out = [];
  let given = 0;
  for (const [at, line] of (lines ?? []).entries()) {
    const m = String(line).match(/^Trainee:\s*([\s\S]*)$/);
    if (!m) continue;
    if (isTimeOut(m[1])) { given++; continue; }
    for (const text of m[1].split(/(?<=[.?!])\s+/).map((x) => x.trim()).filter(Boolean))
      out.push({ at, text, hint: fromHint(text, hints.slice(0, given)) });
  }
  return out;
}

/** Her own sentences that stand side by side in one line, joined: a stretch ends where a sentence is the hint's, or where
 *  two sentences together say the hint, though neither does alone. */
function herOwnWords(lines, hints) {
  const out = [];
  let before = null;
  for (const s of herSentences(lines, hints)) {
    const joined = !s.hint && before && !before.hint && before.at === s.at ? `${out[out.length - 1]} ${s.text}` : "";
    const given = hints.slice(0, lines.slice(0, s.at).filter((l) => /^Trainee:/.test(l) && isTimeOut(l.replace(/^Trainee:\s*/, ""))).length);
    if (joined && !fromHint(joined, given)) out[out.length - 1] = joined;
    else if (!s.hint) out.push(s.text);
    before = s;
  }
  return out;
}

/** The line that worked, in whole sentences, when it is her own: within one sentence of hers, or in a row across some that
 *  stand side by side. Else null. Looked for in one sentence alone, two quoted together were sent back as the hint's. Nine
 *  of the ten endings of release run 51738894999 went back as the hint's, most likely for this, since the coach had been
 *  told which words the hint's were; each came 1.4 to 3.1 seconds later for it. */
function herLine(quoted, lines, hints) {
  const own = herSentences(lines, hints).filter((s) => !s.hint).map((s) => s.text);
  if (isHers(quoted, own.map((text) => `Trainee: ${text}`))) return whole(quoted, own);
  const w = words(quoted);
  const stretch = w.length ? herOwnWords(lines, hints).find((text) => find(spans(text), w) >= 0) : undefined;
  return stretch === undefined ? null : whole(quoted, [stretch]);
}

/** How many of her turns came after the line at `at`. */
export const turnsAfter = (lines, at) => herTurns(lines).filter((t) => t.at > at).length;

/** A claim taken before her last words, as it stands after them: her turns are counted again, and words to try that she
 *  has now said herself are left out. */
export const claimNow = (claim, lines, hints = []) => ({ ...claim, turnsAfter: turnsAfter(lines, claim.at), trySaying: saidBefore(claim.trySaying, lines, hints) ? "" : claim.trySaying });

/** Her sentences whose words are the coach's hint, for the coach to know before he names a line that worked: six of the
 *  nine endings recorded on Dec 24, 2026 were sent back for one. */
export const hintedWords = (lines, hints) => [...new Set(herSentences(lines, hints).filter((s) => s.hint).map((s) => s.text))];

/** Her words that came next after the line at `at` (the claim's), in whole sentences: "" when none were given, null when
 *  they are not hers word for word in her first turn after it, with none of his lines between. */
function nextPair(quoted, lines, at) {
  if (!words(quoted).length) return "";
  const turn = herTurns(lines).find((t) => t.at > at);
  const between = (lines ?? []).slice(at + 1, turn?.at).some((l) => /^Member:/.test(l));
  if (!turn || between || !isHers(quoted, turn.lines.map((l) => `Trainee: ${l.text}`))) return null;
  return whole(quoted, turn.lines.map((l) => l.text));
}

/** Whether the quoted words stand, each part between any marks of a cut, in the one text. */
const standsIn = (quoted, text) => {
  const parts = String(quoted ?? "").split(/\.\.\.|\u2026/).map((p) => p.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()).filter(Boolean);
  const flat = String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return parts.length > 0 && parts.every((p) => flat.includes(p));
};

/** The line of hers that moved him and his words straight after it, { moved, movedThen }, in whole sentences: both
 *  empty when none was given, null when the line is not one of hers (and not the coach's hint) word for word, or his
 *  words are not in the first line of his after it. */
function movedPair(moved, movedThen, lines, hints) {
  const said = string(moved), then = string(movedThen);
  if (!said && !then) return { moved: "", movedThen: "" };
  if (!said || !then) return null;
  const own = new Map();
  for (const s of herSentences(lines, hints).filter((x) => !x.hint)) own.set(s.at, [...(own.get(s.at) ?? []), s.text]);
  const at = [...own].find(([, texts]) => standsIn(said, texts.join(" ")))?.[0];
  if (at === undefined) return null;
  const his = linesOf(lines, "Member").find((l) => l.at > at);
  if (!his || !standsIn(then, his.text)) return null;
  return { moved: whole(said, own.get(at)), movedThen: whole(then, [his.text]) };
}

/** What the check found: her lines that give the answer, as it copied them; [] when it said there is none; null when
 *  it said neither. */
export function readFound(text) {
  const all = String(text ?? "").trim();
  const theirs = [...all.matchAll(/^[\s*_-]*Theirs[\s*_]*:[\s*_]*(.+)$/gim)]
    .map((m) => m[1].replace(/^[\s*_"'“”‘’]+|[\s*_"'“”‘’]+$/g, "").trim())
    .filter((t) => t && !/^none\W*$/i.test(t));
  if (theirs.length) return theirs;
  return /(?:^|\n)[\s*_"'“]*(?:Theirs[\s*_]*:[\s*_]*)?none\b/i.test(all) ? [] : null;
}

/** What she is told of his claim, from the check asked twice (asked: what each asking found): "left", that she left the
 *  answer out, only when both askings found no line of hers that gives it; else "unsure", when nothing is said of her
 *  and she hears the answer to have ready. She is told it only when at least two of her turns came after his moment
 *  (turnsAfter, time-outs aside): with fewer, she had no time to give it (blueprint #511, C17).
 *  The check is never used to say that she met his claim. In its two tests (Dec 22, 2026, 40 questions each,
 *  rounds/point-check-cases.json) it never said "none" of an answer she gave (0 of 40 answers, 80 askings), but it
 *  credited her with 4 of the 40 she did not give, even with both askings in agreement: it is told to count a doubt for
 *  her, so its "none" can be trusted and its finds cannot. The owner dropped "you met it" for that (Dec 22, 2026). */
export function outcomeOf(asked, turnsAfter = TURNS_AFTER) {
  const none = turnsAfter >= TURNS_AFTER && Array.isArray(asked) && asked.length >= 2 && asked.every((found) => Array.isArray(found) && !found.length);
  return none ? "left" : "unsure";
}

/** What one asking said of whether his answer is one to the words he quoted: true, false, or null when it said neither. */
export function readFit(text) {
  const said = [...String(text ?? "").matchAll(/^[\s*_>\d.)"'\u201c\u2018-]*Replies[\s*_]*:[\s*_"'\u201c\u2018]*(yes|no)\b/gim)].at(-1);
  return said ? said[1].toLowerCase() === "yes" : null;
}

/** The claim the answer taken was written for, when it is a bank row's: what the member says in that row, less its marks.
 *  "" for an answer of his own. */
export const rowClaim = (state) => (state.claim && !state.claim.own ? string(state.claims.get(state.claim.row)).replace(/\*/g, "") : "");

/** The lines that make his quoted words clear: the line of his that holds them, and the two before it. */
export const leadUp = (lines, at) => (lines ?? []).slice(Math.max(0, at - 2), at + 1);

/** Whether the answer taken with a claim is one to the words he quoted, from the check asked twice (asked: what each
 *  asking said, readFit): "taken", or "another claim's", when it goes back once for another. It fails only when both
 *  askings say no, so a check that fails or doubts leaves the coach's choice as it is. The second time, the answer and
 *  the words to try are left out, and the ending goes out without them.
 *  Code can check that he copied the row's words, not that the row speaks to the claim: for "he slept like any other
 *  man" he gave bank row 66, on not knowing the hour, and its answer on that (issue #522, own answers run 51494955854). */
export function judgeFit(state, asked) {
  if (!state.claim || !state.claim.answer) return "taken";
  if (!Array.isArray(asked) || asked.length < 2 || !asked.every((said) => said === false)) return "taken";
  if (!state.fitBack) {
    state.fitBack = true;
    state.stray = { answer: state.claim.answer, trySaying: state.claim.trySaying };
    state.claim = null;
    state.faults = ["another claim's"];
    return "another claim's";
  }
  const { own, rests, verses, ...claim } = state.claim;
  state.claim = { ...claim, row: 0, answer: "", trySaying: "" };
  return "taken";
}

const plain = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Whether a line quoted as hers is one she said: each part of it, between any marks of a cut, word for word in one of
 *  her lines. The same test as the practice rounds' (rounds/practice-shape.mjs, isTheirs), so the site never passes
 *  on a line that a round would fail. */
export function isHers(quoted, lines) {
  const parts = String(quoted ?? "").split(/\.\.\.|…/).map(plain).filter(Boolean);
  const said = linesOf(lines, "Trainee").map((l) => plain(l.text));
  return parts.length > 0 && said.some((s) => parts.every((p) => s.includes(p)));
}

/** The sentence of hers, word for word from one of her lines, sharing most words with a line quoted as hers; the first
 *  such. "" when none shares a word with it. */
export function nearestHers(quoted, lines) {
  const qw = new Set(words(quoted));
  let best = { n: 0, s: "" };
  for (const line of linesOf(lines, "Trainee").filter((l) => !isTimeOut(l.text)))
    for (const s of String(line.text).split(/(?<=[.?!])\s+/).map((x) => x.trim()).filter(Boolean)) {
      const n = words(s).filter((x) => qw.has(x)).length;
      if (n > best.n) best = { n, s };
    }
  return best.s;
}

// Where no row of the bank answers his moment, the coach gives an answer of his own and names what it rests on: a row
// of the bank ("row 12"), a row of "Their answers" ("their answers" and the words of its first cell), or a verse by its
// reference. He hands over only the reference of a verse: the website says its words itself, from the list of the
// Berean Standard Bible's text (site/verses/bsb.json), so that a verse cannot be misquoted (blueprint #511, D4, C18, C19).

/** The names of the books the list holds, from its references ("Isaiah 53:5"). */
const booksOf = (verses) => new Set(Object.keys(verses ?? {}).map((ref) => ref.replace(/ \d+:\d+$/, "")));

/** The verses a reference names, [{ ref, text }] with each verse's words in order and the reference as it is written
 *  ("Isaiah 53:4–5"), or null when the book is not one of the list's, the verse is not in the list, or it is no reference. */
export function versesIn(reference, verses) {
  const m = String(reference ?? "").trim().match(/^(.+?)\.?\s+(\d+):(\d+)(?:\s*[\u2013-]\s*(\d+))?$/);
  if (!m) return null;
  const given = m[1].toLowerCase() === "psalm" ? "psalms" : m[1].toLowerCase();
  const book = [...booksOf(verses)].find((b) => b.toLowerCase() === given);
  if (!book) return null;
  const first = Number(m[3]), last = m[4] ? Number(m[4]) : first;
  if (last < first || last - first > 30) return null;
  const texts = [];
  for (let v = first; v <= last; v++) {
    const text = verses[`${book} ${m[2]}:${v}`];
    if (!text) return null;
    texts.push(text);
  }
  return { ref: `${book} ${m[2]}:${first}${last > first ? `\u2013${last}` : ""}`, text: texts.join(" ") };
}

const UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const ORDINALS = "zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth".split(" ");
const oneOf = (words) => [...words].reverse().join("|");
const HUNDRED = "(?:(?:a|one) hundred(?: and)? )?";
const SMALL = `(?:${oneOf(TENS)})(?:[ -](?:${oneOf(UNITS.slice(1, 10))}))?|${oneOf(UNITS)}`;
const NUMBER = new RegExp(`\\b(?:${HUNDRED}(?:${SMALL})|(?:a|one) hundred)\\b`, "gi");
const ORDINAL = `\\d+(?:st|nd|rd|th)|(?:(?:a |one )?hundred(?: and)? )?(?:(?:${oneOf(TENS)})[ -](?:${oneOf(ORDINALS.slice(1, 10))})|${oneOf(TENS.map((t) => t.replace("y", "ieth")))}|${oneOf(ORDINALS)})`;
const BOOK = "Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|Samuel|Kings|Chronicles|Ezra|Nehemiah|Esther|Job|Psalms?|Proverbs|Ecclesiastes|" +
  "Song of Songs|Song of Solomon|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|" +
  "Matthew|Mark|Luke|John|Acts|Romans|Corinthians|Galatians|Ephesians|Philippians|Colossians|Thessalonians|Timothy|Titus|Philemon|Hebrews|James|Peter|Jude|Revelation";

const count = (said) => said.toLowerCase().split(/[ -]/).reduce((n, w) => w === "hundred" ? (n || 1) * 100 : TENS.includes(w) ? n + 20 + 10 * TENS.indexOf(w)
  : /ieth$/.test(w) ? n + 20 + 10 * TENS.indexOf(w.replace("ieth", "y")) : n + Math.max(0, UNITS.indexOf(w), ORDINALS.indexOf(w)), 0);

/** Numbers said in words as figures, each marked "#", since only its setting tells whether a word such as "one" is a chapter:
 *  "Mark sixteen, verse sixteen" is "Mark #16, verse #16", and "the ninth chapter of Isaiah" is "the Isaiah chapter 9". */
const figures = (text) => String(text)
  .replace(new RegExp(`\\b(${ORDINAL}) (?:chapter(?: (?:of|in) (?:the (?:book|[Gg]ospel) of )?((?:(?:First|Second|Third|[123]) )?(?:${BOOK}))\\b)?|([Pp]salm)\\b)`, "gi"),
    (_, nth, book, psalm) => `${psalm ? "Psalm" : `${book ? `${book} ` : ""}chapter`} ${/^\d/.test(nth) ? parseInt(nth) : count(nth)}`)
  .replace(NUMBER, (said) => `#${count(said)}`)
  .replace(/\b(Psalms?) #1[ -]#(\d\d)\b/g, "$1 1$2").replace(/\b(Psalms?) #/g, "$1 ");

/** Whether words hold a quotation, in any of the marks one is written in; an apostrophe is none. */
const quotes = (text) => /["\u201c-\u201f\u2018\u201a\u00ab\u00bb\u2039\u203a]|(?:^|[\s(,:;\u2014])'(?!(?:tis|twas|em|cause|til|n)\b|\d\ds)(?=\S).*?\S'(?=[\s).,:;!?\u2014]|$)/i.test(text);

// Whether a number said in words is a place or a count shows only in what follows it. After a book's name it is a place
// ("In Philippians two Paul says") unless it counts something ("In Genesis three men come"). "One", and a number that only
// trails a place, is more often a count, so it is a place only before a mark, a name or a word that goes with a place.
const COUNTED = "(?:or\\s+#|(?:hundred|thousand|million|years?|centur(?:y|ies)|generations?|months?|weeks?|days?|nights?|times?|hours?|more|other|others|another|m[ae]n|wom[ae]n|people|persons?|child|children|sons?|brothers?|sisters?|friends?|" +
  "young|blind|wise|righteous|faithful|great|golden|living|Roman|Gentile|Samaritan|Jewish|become|disciples|lepers|elders|spies|apostles|witness(?:es)?|visitors?|angels?|thieves|robbers|criminals|kings?|kingdoms?|beasts?|prophets?|servants?|tribes|churches|plagues|commandments|loaves|signs|stones|lights|goats|pieces|truths|facts|claims|forms|nations?|gods|natures?|names?|words?|" +
  "books?|chapters|verses|things?|reasons?|questions?|points?|ways?|lines?|parts?|sides)\\b)";
const COUNTLESS = `(?!\\d|\\s+${COUNTED})`, PLACE = `${COUNTLESS}(?!\\s+of\\b)`;
const AFTER = "(?!\\d)(?=\\s*(?:$|[.,;:!?)\\u2014])|['\\u2019]s\\b|\\s+(?:[A-Z]|(?:says?|said|tells?|told|shows?|teach(?:es)?|gives?|gave|speaks?|spoke|reads?|describes?|calls?|names?|opens|begins|explains?|argues?|talks?|goes|uses|puts?|makes?|means?|answers|is|are|has|have|does|do|where|when|with|and|or|for|to|on|in|as|at|that|again|too|also|about|itself|first|next|then|before|after|the|a|an|this|these|there|here|he|she|it|we|you|they|I|his|its|our|how|why|what|who|all|every\\w*|only|never|simply|aloud|together)\\b|\\w+n['\\u2019]t\\b))" + PLACE;
const NAMED = `(?:(?<nth>First|Second|Third|[123])\\s+)?\\b(?<book>${BOOK})`;
const VERSE = "[Vv](?:erses?|v?\\.)\\s+";
const RANGE = "(?:\\s*[-\\u2013]\\s*|\\s+(?:to|through)\\s+)#?\\d+(?!\\d)", ALSO = "(?:,\\s*(?:and\\s+)?|\\s+and\\s+)#?\\d+";
const MANY = `(?<=[Vv](?:erses|v\\.)\\s+#?\\d+)(?!\\d)(?:${RANGE}|${ALSO}${PLACE}(?!\\s+(?:${BOOK})\\b))*`;
const MORE = `(?<more>${MANY}|(?:${RANGE}|${ALSO}${AFTER}(?!\\s+(?:${BOOK})\\b))*)`;
const PLACES = [
  // "John 1:14", "John one, verse fourteen", "chapter 8 verse 7", "Isaiah 53, verses 5 and 6"
  `(?:${NAMED},?\\s+)?(?:\\b[Cc]hapter\\s+)?(?<![\\d.])#?(?<chapter>\\d+)(?:\\s*:\\s*(?=\\d)|,?\\s+(?:and\\s+)?${VERSE}#?)(?<verse>\\d+)(?!\\d)${MORE}`,
  // "John 8.7", "John one twenty-nine", "John one, twenty-nine"
  `${NAMED}\\s+#?(?<chapter>\\d+)(?:(?:\\.|\\s+)(?!#1\\b)#?(?<verse>\\d+)${PLACE}|,?\\s+#?(?<other>\\d+)${AFTER})${MORE}`,
  // "In John eight he says", "John 8", "John one says", "Romans chapter one"
  `${NAMED}\\s+(?!#1\\b)#?(?<chapter>\\d+)${PLACE}`,
  `${NAMED}\\s+#(?<chapter>1)${AFTER}`,
  `${NAMED},?\\s+chapters?\\s+#?(?<chapter>\\d+)`,
  `\\b[Cc]hapter\\s+#?(?<chapter>\\d+)(?:,?\\s+${VERSE}#?\\d+)?\\s+(?:of|in)\\s+${NAMED}`,
  // "chapter eight" and "verses five and six", with no book
  `\\b[Cc]hapters?\\s+#?(?<chapter>\\d+)${COUNTLESS}`,
  "\\b[Cc]hapters\\s+#?\\d+\\s+(?:to|through|and)\\s+#?(?<chapter>\\d+)",
  `\\b${VERSE}#?(?<verse>\\d+)${COUNTLESS}${MORE}`,
].map((place) => new RegExp(place, "g"));

/** Whether words name a place in Scripture that he did not hand over, in figures or in words, as he is told to say one: a
 *  chapter and verse, a chapter, or a verse. A place he handed over may be named, by its own book. */
function namesOther(text, verses) {
  const said = figures(text);
  const bare = (book) => book.toLowerCase().replace(/^psalms$/, "psalm");
  const handed = verses.map((v) => v.ref.match(/^(?:([123]) )?(.+) (\d+):(\d+)(?:\u2013(\d+))?$/)).filter(Boolean)
    .map((m) => ({ nth: Number(m[1] ?? 0), book: bare(m[2]), chapter: Number(m[3]), first: Number(m[4]), last: Number(m[5] ?? m[4]) }));
  return PLACES.some((place) => [...said.matchAll(place)].some(({ groups: { nth, book, chapter, verse, other, more } }) => {
    const which = nth ? Number(nth) || ["First", "Second", "Third"].indexOf(nth) + 1 : 0;
    // The book's number may be left off, except for John, whose Gospel has none.
    const inBook = (h) => !book || (h.book === bare(book) && (h.nth === which || (!which && h.book !== "john")));
    const there = handed.filter((h) => inBook(h) && (!chapter || h.chapter === Number(chapter)));
    return !there.length || [verse ?? other, ...(more ?? "").match(/\d+/g) ?? []].some((n) => n && !there.some((h) => Number(n) >= h.first && Number(n) <= h.last));
  }));
}

/** What an answer of his own rests on, from what he named: { faults, rows, theirs, verses }. A fault is "no basis" (he
 *  named none, or a row of the bank or of their answers that is not there) or "no verse" (a verse that is not in the
 *  list, or no verse at all); "own words" when the answer or the line to say holds quotation marks or a chapter and verse he did not hand over. */
function ownBasis(state, input) {
  // One to a line; a semicolon before the next row, their answers or verse also ends one.
  const named = (Array.isArray(input?.rests_on) ? input.rests_on : String(input?.rests_on ?? "").split(/\n|;\s*(?=row\s+\d|their answers|\d? ?[A-Z][a-z]+ \d)/i))
    .map((x) => string(x)).filter(Boolean);
  const faults = new Set(), rows = [], theirs = [], verses = [];
  if (!named.length) faults.add("no basis");
  for (const item of named) {
    const row = item.match(/^(?:bank )?row\s+(\d+)$/i);
    const their = item.match(/^their answers\b[\s:,-]*(.+)$/i);
    if (row) (state.rows.has(Number(row[1])) ? rows.push(Number(row[1])) : faults.add("no basis"));
    else if (their) (state.theirs.some((cell) => rowSays(their[1], cell)) ? theirs.push(their[1]) : faults.add("no basis"));
    else {
      const verse = versesIn(item, state.verses);
      if (verse) verses.push(verse); else faults.add("no verse");
    }
  }
  // The answer and the line to say that goes with it are held to one rule (blueprint #511, C19).
  for (const words of [string(input?.own_answer), string(input?.try_saying)])
    if (quotes(words) || namesOther(words, verses)) faults.add("own words");
  return { faults: [...faults], rows, theirs, verses };
}

/** The state of one turn's ending: the claim taken, or false when none was, null before any; and which parts went back.
 *  member: his name; scene: the words that set the scene, from the site's first reply, outside his marks; rows: the
 *  bank's row numbers, or [row, what its member says] (bankClaims), when what he copies from the row is checked;
 *  own: what an answer of his own may rest on, { verses: the list's references with their words, theirs: the first cells
 *  of "Their answers" } (ownMaterial, src/practice.ts). */
export const newEnding = (member = "", scene = "", rows = [], hints = [], own = {}) => {
  const list = [...rows];
  return { claim: null, rows: new Set(list.map((r) => (Array.isArray(r) ? r[0] : r))), claims: new Map(list.filter(Array.isArray)),
    verses: own.verses ?? {}, theirs: own.theirs ?? [],
    member, scene, hints, claimBack: false, fitBack: false, stray: null, answerBack: false, answerWaits: false, endBack: false, answer: null, faults: [], end: null };
};

/** Whether words given as what a row's member says are copied from that row's first cell: six words in a row, all of
 *  the cell when it is shorter, or exactly a quote of four or five words that the cell holds, since many cells put what
 *  the member says in quotes and tell of it around them. A quote straight after "Of " is the words he answers, not his,
 *  and words that only hold a quote may be the member's own line or a verse she said. The coach copies them beside the claim he quoted, so
 *  that he names a row only after reading what its member says: of the 25 endings kept on Dec 22 and 23, 3 gave a row on another point of his
 *  ("Those were angels, messengers sent by God" with row 46, on "God is not a man"; release run 51334558064 twice, and
 *  run 51348834141 after the instructions alone asked for the row that makes the claim). */
export function rowSays(given, cell) {
  const w = words(given), c = words(cell);
  if (!w.length || !c.length) return false;
  const quotes = [...String(cell).matchAll(/["\u201C]([^"\u201D]+)["\u201D]/g)]
    .filter((m) => !/\bOf\s+$/.test(String(cell).slice(0, m.index))).map((m) => words(m[1]));
  if (quotes.some((q) => q.length >= 4 && q.length < RUN && q.join(" ") === w.join(" "))) return true;
  const n = Math.min(RUN, c.length);
  if (w.length < n) return false;
  const sp = spans(String(cell));
  for (let i = 0; i + n <= w.length; i++) if (find(sp, w.slice(i, i + n)) >= 0) return true;
  return false;
}

// His goodbye is said by the website (src/ending.ts), so the coach gives only his answer to her last words. Of the 42
// endings replayed on Dec 22, six failed on a goodbye the coach wrote, all in the thanks or the reason for leaving:
// three garbled once his name was taken out ("Well, my got to refill his plate"), three that did not fit the scene
// (thanking a fellow guest for the dinner, twice; "get back to the cart" while at it). The owner's wording (Dec 22):
// "give no thanks, no goodbye and no reason for leaving, and name nothing in the scene".
const THANKS = /\b(?:thank|thanks|thankful|grateful|appreciate)/i;
const GOODBYE = /\b(?:good ?bye|bye|farewell|take care|good night|goodnight|see you|so long|have a (?:good|great|nice|blessed)|shalom|salaam|peace be (?:with|upon) you|god (?:be with|keep|bless) you|may god)\b/i;
const LEAVING = /\b(?:must|need to|have to|got to|gotta|should|better|'d better|going to|have got to)\s+(?:go|get going|get back|get home|head|run|leave|be off|be going|be on my way|get to)\b|\b(?:getting (?:late|dark)|it'?s late|is waiting|are waiting|waiting for me|waiting on me|on my way)\b/i;
const COMMON = new Set("about after again against also another around because been before being between both could does doing down during each even every from have having here into just like made make many more most much must only other over said same should since some such than that their them then there these they thing think this those through till time today told under until very want well were what when where which while will with without would your you're you've they're there's that's it's isn't don't".split(" "));

/** The words of the scene a reply of his must not name: its words of four letters or more, other than common ones and
 *  his name. */
function sceneWords(scene, member) {
  const name = String(member ?? "").toLowerCase();
  return new Set(words(String(scene ?? "").replace(/\bHere's\s+\S+/g, "")).map((w) => w.replace(/'s$/, ""))
    .filter((w) => w.length >= 4 && !COMMON.has(w) && w !== name));
}

/** What in his answer to her last words is not his to say there, or null: a thanks, a goodbye, a reason for leaving,
 *  his own name, or a thing from the scene. A word the talk itself has used is the talk's, though the scene holds it
 *  too: a scene with "a man in a church-issued winter coat" made every answer on the church one "from the scene", and a
 *  man "who has read the Gospels closely" every answer on the Gospels (issue #522, replay run 51487970391). */
export function notHisToSay(reply, member = "", scene = "", lines = []) {
  const text = String(reply ?? "");
  if (!text.trim()) return null;
  if (THANKS.test(text)) return "thanks";
  if (GOODBYE.test(text)) return "goodbye";
  if (LEAVING.test(text)) return "leaving";
  if (member && new RegExp(`\\b${member.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)) return "name";
  const scenic = sceneWords(scene, member), bare = (w) => w.replace(/'s$/, "");
  for (const line of lines ?? []) for (const w of words(String(line).replace(/^(?:Trainee|Member):/, ""))) scenic.delete(bare(w));
  if (words(text).some((w) => scenic.has(bare(w)))) return "scene";
  return null;
}

/** The words that set the scene, from the site's first reply: what stands outside his marks. */
export const sceneOf = (opening) => String(opening ?? "").replace(/<member>[\s\S]*?(?:<\/member>|$)/g, " ").trim();

// What a scene names that he may go back to wherever he stands: what is read.
const READ = /^(?:qur'?an|quran|koran|bible|scriptures?|gospels?|torah|tanakh|texts?|books?|hadith|verses?|passages?)$/;

// A leave that takes him back to something the scene names. Told that the scene's words hold (step 4 of
// prompts/practice-on-the-site.md), he still said "I've got to get back to these leaves now" of leaves he had finished
// raking, and "I have to get back to the panel now" in the hallway after the panel (release runs 52730696639 and
// 52843470894). So the website says "stop here" in place of "get back to the panel". Only those words change: what he
// says around them stays grammatical, and "I'll leave it there" is never said twice. The thing he names must end the
// clause, so that "get back to the texts before I answer" stands.
const GOES_BACK = new RegExp(
  // Never an "I" that "if", "I don't think" or "he says" governs: he takes no leave there.
  "(?<!\\b(?:if|when|whenever|unless|whether|before|after|until|till|while|once|as|says|said|thinks|how|what|where|why|which|you think|(?:don't|do not)(?: \\p{L}+)? think|not that|not saying)\\s+(?:that\\s+)?)" +
  // "I'll" or "I will" with no "have to" or "need to" counts only with "now": "I'll get back to the texts" is a promise.
  "(\\bI(?:(?:'ll|'d|'ve|'m| will| have| had| would| am)?(?: (?:really|probably|also|just))? (?:must|need to|have to|got to|gotta|should|ought to|better|best|had better|had best|going to|gonna)(?: (?:really|probably|just))?" +
  "|(?:'ll| will)(?: (?:really|just))?(?=[^,.;:!?\\u2026]* now\\b))(?: be)?)" +
  " (get|getting|head|heading|run|running) back (?:to|into)(?: (?:the|my|our|this|these|that))?((?: [\\p{L}'-]+){1,2}?)" +
  // "and these passersby" goes with it; "and sell these" stays.
  "(?: and (?:the|my|our|these|those) [\\p{L}'-]+)?" +
  // Only where the clause plainly ends: the sentence, a "so" or "but", or a word of address. Before a list, an "and",
  // or a "who" about the place, the line is left as he said it: a leave missed harms less than a sentence half made.
  "(?=(?: (?:now|soon|then|again|today|tonight|later))?(?:\\s*(?:[.;:!?\\u2026\\u2014]|$)|,?\\s+(?:so|but)\\b|,\\s*(?:thank you|[\\p{L}'-]+)\\s*(?:[.!?\\u2026]|$)))", "giu");

/** The reply with "get back to" something the scene names, where he takes his leave so, said as "stop here".
 *  opening: the site's first reply, which sets the scene. */
export function withoutReturn(reply, opening) {
  const scenic = sceneWords(sceneOf(opening), "");
  const stay = (line) => {
    let out = line;
    // Latest first, so that the places found still hold.
    for (const found of [...line.replace(/\u2019/g, "'").matchAll(GOES_BACK)].reverse()) {
      const [all, lead, verb, thing] = found;
      const named = words(thing).map((w) => w.replace(/'s$/, ""));
      if (!named.some((w) => scenic.has(w)) || named.some((w) => READ.test(w))) continue;
      out = `${out.slice(0, found.index + lead.length)} ${verb.endsWith("ing") ? "stopping" : "stop"} here${out.slice(found.index + all.length)}`;
    }
    return out;
  };
  return String(reply).replace(/(<member>)([\s\S]*?)(?=<\/member>|$)/g, (_, mark, line) => mark + stay(line));
}

/** Where a sentence of his that has an "I" in it and has not ended begins to be held: from that "I". */
function unsettledFrom(text) {
  const open = text.lastIndexOf("<member>");
  if (open <= text.lastIndexOf("</member>")) return text.length;
  let from = open + "<member>".length;
  for (const end of text.slice(from).matchAll(/[.!?\u2026]+["'\u2019\u201d)]*\s+/g)) from = open + "<member>".length + end.index + end[0].length;
  const at = text.slice(from).search(/\bI\b/i);
  return at < 0 ? text.length : from + at;
}

/** Passes the reply on as it comes, as withoutReturn makes it whole. The voice waits for a whole sentence in any case
 *  (public/index.html, SENTENCE_END), so holding one here costs it nothing. */
export function returnFilter(say, opening) {
  let all = "", sent = 0;
  const pass = (upTo) => {
    const out = withoutReturn(all.slice(0, upTo), opening);
    if (out.length > sent) say(out.slice(sent));
    sent = Math.max(sent, out.length);
  };
  return {
    push(delta) {
      all += delta;
      pass(unsettledFrom(all));
    },
    flush() {
      pass(all.length);
    },
  };
}

const string = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** Whether words to try say again what was said: six words in a row, or all of them when fewer, from a line of hers or
 *  a hint of the coach's. In the release run of Dec 22, 2026 (51202183594, Latter-day Saints), "Next time, try
 *  something like, 'Hebrews seven says Jesus has a permanent priesthood'" repeated the hint she had just used, and the
 *  round failed statement 7. */
export const saidBefore = (words, lines, hints = []) =>
  fromHint(words, [...hints, ...linesOf(lines, "Trainee").map((l) => l.text)]);

/** Words in his answer or her line to try that tell her he said something that stands in his words in the bank row
 *  (its first cell) but in none of his lines: after "he said" or the like ("said", "says", "mentioned"...), three words in a
 *  row that the row holds and no line of his does. In the release's Islam row 58, "in sha' Allah" is the bank's
 *  member's; the coach told her he had said it when he had not. */
export function notSaid(text, cell, lines) {
  if (!cell) return false;
  const row = spans(cell), his = linesOf(lines, "Member").map((l) => spans(l.text));
  for (const m of String(text ?? "").matchAll(/\b(?:you|he|they|she|member)\s+(?:said|says|mentioned|mentions|claimed|claims|argued|argues|told (?:you|me|us)|added)\b([^.?!]*)/gi)) {
    const w = words(m[1]);
    for (let i = 0; i + 3 <= w.length; i++) {
      const run = w.slice(i, i + 3);
      if (find(row, run) >= 0 && !his.some((sp) => find(sp, run) >= 0)) return true;
    }
  }
  return false;
}

/** check_point: "taken", with the claim in state, or why it goes back, with every fault found named together in
 *  state.faults and the first returned: "not his" (its words are in no one line of his), "no row" (the bank has no such
 *  row), "not that row" (the words he copied are not that row's), "never said" (he is said to have said what only the
 *  row's member says), "not theirs" (a pair of lines, her line that moved him with his words straight after it, or his
 *  claim with her next words, is not theirs and his, side by side) or "said before" (its words to try say again what
 *  she or a hint said). It goes back once. The second time, a claim that is not his or tells her he said what he never
 *  said is "none": the ending names no claim; a pair that is not theirs is left out, an answer whose row is not there
 *  or not copied from is left out (blueprint #511, C15 and C16), and the words to try are left out when they say again
 *  what was said. Her turns after the claim are counted, for what she is told of it (outcomeOf). */
export function judgeClaim(state, input, lines) {
  const place = claimPlace(string(input?.claim), lines);
  const cell = state.claims.get(input?.row);
  const faults = [];
  if (!place) faults.push("not his");
  const next = place ? nextPair(string(input?.next_words), lines, place.at) : "";
  const pair = movedPair(input?.moved, input?.moved_then, lines, state.hints);
  if (next === null || pair === null) faults.push("not theirs");
  const rowGiven = state.rows.has(input?.row) && string(input?.answer);
  // Where no row answers, an answer of his own that rests on something stands in its place.
  const mine = !rowGiven && string(input?.own_answer) ? ownBasis(state, input) : null;
  const noRow = !rowGiven && !mine;
  const notThat = !noRow && !mine && state.claims.has(input.row) && !rowSays(string(input.row_says), cell);
  if (noRow) faults.push("no row");
  else if (notThat) faults.push("not that row");
  if (mine) faults.push(...mine.faults);
  if (notSaid(string(input?.answer) || string(input?.own_answer), cell, lines) || notSaid(string(input?.try_saying), cell, lines)) faults.push("never said");
  const repeated = saidBefore(string(input?.try_saying), lines, state.hints);
  if (repeated) faults.push("said before");
  if (faults.length && !state.claimBack) {
    state.claimBack = true;
    state.faults = faults;
    return faults[0];
  }
  state.faults = [];
  if (faults.some((f) => f === "not his" || f === "never said")) { state.claim = false; return "none"; }
  const noAnswer = noRow || notThat || Boolean(mine?.faults.length);
  const answer = noAnswer ? "" : string(mine ? input.own_answer : input.answer), trySaying = string(input.try_saying);
  // The words to try that went with an answer sent back as another claim's (judgeFit) don't go with a new one.
  const stray = state.stray && state.stray.trySaying === trySaying && state.stray.answer !== answer;
  state.claim = { ...place, row: noAnswer || mine ? 0 : input.row, ...(mine && !noAnswer ? { own: true, rests: { rows: mine.rows, theirs: mine.theirs }, verses: mine.verses } : {}), turnsAfter: turnsAfter(lines, place.at),
    next: next ?? "", moved: pair?.moved ?? "", movedThen: pair?.movedThen ?? "",
    answer, trySaying: repeated || noAnswer || stray ? "" : trySaying };
  return "taken";
}

/** The site's answer to each verdict on a claim, by its name in CHECKED (src/anthropic.ts). */
export const CLAIM_REPLIES = { taken: "taken", "not his": "notHis", "not theirs": "notTheirs", "no row": "noRow", "not that row": "notThatRow", "never said": "notSaid", "said before": "saidBefore", "no basis": "noBasis", "no verse": "noVerse", "own words": "ownWords", "another claim's": "anotherClaims", none: "noClaim" };

/** The words her last turn said, when nothing of his comes after them: "" when his line is last. */
function lastWords(lines) {
  const out = [];
  for (const line of [...(lines ?? [])].reverse()) {
    const m = String(line).match(/^(Trainee|Member):\s*([\s\S]*)$/);
    if (!m || m[1] === "Member") break;
    if (!isTimeOut(m[2])) out.unshift(m[2]);
  }
  return out.join(" ");
}

const FAREWELL = /\b(?:good ?bye|bye|take care|see you|talk (?:to you )?(?:later|soon)|thanks|thank you|have a (?:good|great|nice|blessed)|that'?s all|(?:i|we) (?:have|need|got) to go|gotta go|god bless)\b/i;

/** Whether her last words need no answer from him: she said none, or only a goodbye (a farewell and no question, in a
 *  line of fifteen words or fewer), or nothing but courtesies. */
export function onlyGoodbye(lines, member = "") {
  const said = lastWords(lines).trim();
  return !said || (FAREWELL.test(said) && !said.includes("?") && words(said).length <= 15) || courtesies(lines, member);
}

// The words people part with, as whole phrases: anything left over could be a point of hers, or no goodbye at all ("Take
// care, the servant is one man"; "Thanks for listening, now let me answer"). Speech recognition may leave out the stops.
const TODAY = "(?: (?:today|tonight|this (?:morning|afternoon|evening)))?";
const WITH_YOU = "(?: (?:with|to) (?:you|me|us)| you| me)?";
const GOOD = "(?:good|nice|great|lovely|wonderful)";
const PARTS = [
  "good ?bye", "bye(?: bye)?(?: for now)?", "good ?night", "take care(?: of yourself)?", "talk (?:to you )?(?:later|soon)", "until next time",
  `have (?:a|yourself a) (?:very |really )?(?:good|nice|great|lovely|wonderful|blessed) (?:day|night|evening|afternoon|morning|weekend|week|rest of your (?:day|evening|night)|time|one|christmas|holiday)`,
];
// Words that part from him too, unless he has just asked her something, which they could answer ("What did he tell the
// woman?" "Go in peace.").
const PARTS_UNASKED = [
  "go well", "go in peace", "go with god", "see you(?: (?:later|soon|around|next (?:time|week)))?",
  "i(?:ve| have)? (?:got to|have to|need to|must) (?:go|get going|be going|run|head out)(?: now)?", "(?:ive )?gotta (?:go|run)",
];
// Words that part from him late in a talk, beside a wish or a goodbye; alone they may thank him for what he just said.
const PARTS_LATE = [
  `(?:thank you|thanks)(?: so much| very much| a lot| again)? for (?:talking|speaking|chatting|sitting(?: down)?|listening|meeting)${WITH_YOU}${TODAY}`,
  `(?:thank you|thanks)(?: so much| very much| a lot| again)? for (?:your time|the (?:${GOOD} )?(?:talk|chat|conversation|time))${TODAY}`,
  `(?:it was |its been |it has been )?(?:so |very |really )?(?:a )?(?:${GOOD}|pleasure) (?:talking|speaking|chatting|meeting)${WITH_YOU}${TODAY}`,
  `(?:i|we)(?:ve| have)? (?:really )?enjoyed (?:(?:talking|speaking|chatting)${WITH_YOU}|(?:our|this|the) (?:talk|chat|conversation))${TODAY}`,
];
const WISHES = [
  "you too", "same to you", "peace (?:be )?(?:to|with|upon) you", "(?:may )?god bless(?: you)?(?: and your family)?", "god be with you", "merry christmas", "happy (?:new year|holidays|hanukkah|easter)",
  "(?:go )?enjoy (?:the|your|the rest of your|the rest of the) (?:party|day|evening|night|meal|dinner|service|holiday|weekend)",
];
const THANKED = [
  "(?:thank you|thanks)(?: so much| very much| a lot| again)?",
  "for (?:being|speaking|asking me|answering me|answering)(?: so)? (?:honest|honestly|open|openly|kind|patient)(?: with me| about it)?",
  `i (?:really |also )?appreciated? your (?:time|honesty|openness|patience|kindness)(?: and your (?:time|honesty|openness|patience|kindness))?${TODAY}`,
];
// Words that carry the others and say nothing alone: "Yes." may be her answer to him.
const FILLER = ["ok(?:ay)?", "of course", "sure", "yes", "well", "alright", "all right", "fair enough", "no problem", "and", "so", "then", "now", "too", "also", "again"];
const phraseOf = (list) => new RegExp(`^(?:${list.join("|")})(?= |$)`);
const PHRASES = [["parts", PARTS], ["unasked", PARTS_UNASKED], ["late", PARTS_LATE], ["wish", WISHES], ["thanks", THANKED], ["filler", FILLER]].map(([kind, list]) => [kind, phraseOf(list)]);
// She breaks off, with more to come.
const UNFINISHED = /(?:^| )(?:and|so|then|(?<!go )well|but|or)$/;
// A word set off by commas is taken for a name, as recognition may write his wrongly, but not one of these.
const NO_NAME = /^(?:i|wait|but|and|so|or|no|yes|if|sorry|also|now|then|well|yet|because|jesus|christ|god|israel)$/i;

/** The kinds of phrase her last words are made of, or null when any word is left over, she asks something, she breaks
 *  off, or he has not spoken yet. His name, and one set off by commas, count for nothing. */
function farewell(lines, member) {
  const said = lastWords(lines);
  if (!said.trim() || said.includes("?") || !(lines ?? []).some((l) => String(l).startsWith("Member:"))) return null;
  const plain = (s) => s.toLowerCase().replace(/['\u2019]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const name = plain(String(member ?? ""));
  let left = plain(said.replace(/,\s*(\p{Lu}\p{Ll}+)(?=\s*(?:[,.!]|$))/gu, (all, word) => (NO_NAME.test(word) ? all : ",")));
  if (name) left = left.split(" ").filter((w) => w !== name).join(" ");
  if (UNFINISHED.test(left)) return null;
  const kinds = new Set();
  while (left) {
    // The longest phrase first, so that "thanks" does not leave "for talking with me" over.
    const [length, kind] = PHRASES.map(([k, list]) => [left.match(list)?.[0].length ?? 0, k]).sort((a, b) => b[0] - a[0])[0];
    if (!length) return null;
    kinds.add(kind);
    left = left.slice(length).trim();
  }
  return kinds;
}

/** Whether her last words are phrases of courtesy and parting and nothing else, so that he owes them no answer. */
export function courtesies(lines, member = "") {
  const kinds = farewell(lines, member);
  return kinds !== null && [...kinds].some((k) => k !== "filler");
}

/** Whether they also part from him: with a goodbye, or, once the talk has run four of her turns, with a thanks for it
 *  and a wish.
 *  The website then says his goodbye at once. In doubt the answer is no, and the coach is asked as ever. */
export function partsFromHim(lines, member = "") {
  const kinds = farewell(lines, member);
  if (!kinds) return false;
  const asked = String(lines.findLast((l) => String(l).startsWith("Member:"))).includes("?");
  return kinds.has("parts") || (kinds.has("unasked") && !asked) || (kinds.has("late") && kinds.has("wish") && herTurns(lines).length > 4);
}

const GOING = "(?:go(?! (?:to|by|with|on|through|over|into|against|along|further|deeper)\\b(?! (?:bed|work|home|help|sleep)\\b))|get going|get back|get home|head|run|leave|be off|be going|get moving|be on my way|grab|stop here)";
const LEAVES = new RegExp([
  `\\bi(?:'(?:d|ve|m|ll)| have| had| would| am)?(?: really| probably| also)? (?:must|need to|have to|got to|gotta|should|ought to|better|had better|going to|gonna) ${GOING}\\b`,
  "\\b(?:it'?s|it is) (?:getting |quite |very |too )?(?:late|dark)\\b",
  "\\b(?:is|are) (?:waiting|expecting|waving|calling) (?:for |on |at )?me\\b", "\\bexpects me\\b",
  "\\b(?:let's|i'?ll|i will|i'd rather) (?:leave (?:it|you|things) (?:there|here|at that|with (?:that|this))|stop here)\\b",
  "\\b(?:covered|said|heard|talked) (?:enough|plenty|a lot) for (?:today|tonight|now)\\b",
  "\\b(?:thank you|thanks)(?: so much| very much)? for (?:the (?:talk|conversation|chat)|talking|listening|speaking|chatting|hearing me out|your time)\\b",
  "\\b(?:good ?bye|good ?night|take care(?! of)|see you|have a (?:good|great|nice|blessed) (?:day|night|evening|afternoon))\\b",
  "\\b(?:god (?:be with|keep|bless) you|peace be (?:with|upon) you)[.!]?$",
  "\\b(?:talk|come back|speak|meet) (?:again|next time|another (?:time|day|evening))\\b",
].join("|"), "i");
/** Whether his last line takes his leave, once the talk has run four of her turns: her next words are then almost always
 *  a goodbye, so the coaching can be made ready while she hears him and says it. A guess, which decides nothing she
 *  hears: wrong, it costs one asking of the coach. Of 12 recorded practices that she ended, it sees his leave in 10, and
 *  takes no earlier line for one. */
export function takesLeave(lines) {
  const last = String((lines ?? []).at(-1) ?? "");
  return last.startsWith("Member:") && herTurns(lines).length >= 4 && LEAVES.test(last.replace(/\u2019/g, "'"));
}

/** answer_last_words: his answer to her last words, the first part the coach hands over. "taken", with the answer in
 *  state (state.answer.reply, empty when none was kept), or why it goes back once: "not his" (a thanks, a goodbye, a
 *  reason for leaving, his name or a thing from the scene: notHisToSay) or "no answer" (empty, when her last words
 *  were not only a goodbye). After courtesies alone he owes her no answer, so what is not his to say is left out at
 *  once: sent back, it held up his goodbye by as much as nine seconds (practice run 51663359023), and nine of twenty endings
 *  recorded on Dec 23 and 24, 2026 went back so, each after a plain goodbye. The second time it is taken with no answer when it still fails. */
export function judgeAnswer(state, input, lines) {
  const reply = string(input?.reply);
  const wrong = notHisToSay(reply, state.member, state.scene, lines);
  const fault = wrong ? "not his" : !/\p{L}/u.test(reply) && !onlyGoodbye(lines, state.member) ? "no answer" : null;
  if (fault && !state.answerBack && !courtesies(lines, state.member)) {
    state.answerBack = true;
    // He has an answer, whose other words went back: when it never comes again, the end asks for it once more, so that
    // her last point is not left without one (site round 51583116712, Jehovah's Witnesses).
    state.answerWaits = fault === "not his";
    state.faults = [fault];
    return fault;
  }
  state.faults = [];
  state.answer = { reply: wrong ? "" : reply };
  return "taken";
}

/** end_practice: "taken", with the end in state, or why it goes back, with every fault named together in state.faults
 *  and the first returned: "early" (no claim was handed over before it), "no answer" (no answer to her last words
 *  was handed over, or the one that went back never came again, and they were not only a goodbye), "not hers" (the line that worked is not hers word for word)
 *  or "the hint's" (its words are the coach's own hint: four of the eight endings of Dec 22, 2026 praised her for
 *  one). It goes back once; then the end is taken: the line that worked in whole sentences, or the sentence of her
 *  own nearest to it when it is still not hers or still the hint's, and his answer as taken, else none. */
export function judgeEnd(state, input, lines) {
  const worked = typeof input?.worked === "string" ? input.worked : "";
  const ownLines = herSentences(lines, state.hints).filter((s) => !s.hint).map((s) => `Trainee: ${s.text}`);
  const hers = herLine(worked, lines, state.hints);
  const hint = hers === null && isHers(worked, lines);
  const faults = [];
  if (state.claim === null) faults.push("early");
  if (state.answer === null && (!state.answerBack || state.answerWaits) && !onlyGoodbye(lines, state.member)) faults.push("no answer");
  if (hers === null) faults.push(hint ? "the hint's" : "not hers");
  if (faults.length && !state.endBack) {
    state.endBack = true;
    if (faults.includes("no answer")) state.answerBack = true;
    state.faults = faults;
    return faults[0];
  }
  state.faults = [];
  state.end = { ...input, worked: hers ?? nearestHers(worked, ownLines), reply_to_them: state.answer?.reply ?? "" };
  return "taken";
}

/** What the site tells the coach of a part that goes back: the answer to its first fault, or the answers to all of
 *  them when it had several, so that the part goes back once with every fault named (table: CLAIM_REPLIES,
 *  ANSWER_REPLIES or END_REPLIES; checked: the site's answers by name). */
export function backReply(state, verdict, checked, table) {
  const names = state.faults?.length > 1 ? state.faults : [verdict];
  return [...new Set(names.map((f) => checked[table[f]]).filter(Boolean))].join("\n\n");
}

/** The site's answer to each verdict on an end, by its name in CHECKED (src/anthropic.ts). */
export const END_REPLIES = { taken: "ended", early: "early", "no answer": "noAnswerYet", "not hers": "notHers", "the hint's": "hints" };

/** The site's answer to each verdict on his answer to her last words, by its name in CHECKED (src/anthropic.ts). */
export const ANSWER_REPLIES = { taken: "answered", "not his": "notHisToSay", "no answer": "noAnswer" };

/** What the site tells the coach of his answer to her last words. One taken after his claim was settled, as when the end
 *  went back for it, leaves only the end to hand over: sent to check_point again, he would run out of steps. */
export const answerReply = (state, verdict, checked) =>
  verdict === "taken" && state.claim !== null ? checked.taken : backReply(state, verdict, checked, ANSWER_REPLIES);

/** The ending as the website says it when the coach never handed it over, or stopped before it: the parts that were
 *  taken, and none for the rest. */
export function endFrom(state) {
  return state.end ?? { worked: "", reply_to_them: state.answer?.reply ?? "", next_topic: "", next_member: "" };
}
