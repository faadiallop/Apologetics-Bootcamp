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
// ending still goes out.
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

/** Her words that came next after the line at `at`: the whole sentences the coach copied from when they stand in that
 *  turn of hers, else the sentence of that turn nearest to them, so that what is said is always hers. */
function nextWords(quoted, lines, at) {
  const turn = herTurns(lines).find((t) => t.at > at);
  if (!turn) return "";
  const own = turn.lines.map((l) => `Trainee: ${l.text}`);
  return isHers(quoted, own) ? whole(quoted, turn.lines.map((l) => l.text)) : nearestHers(quoted, own) || turn.lines[0].text;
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
 *  and she hears the answer to have ready.
 *  The check is never used to say that she met his claim. In its two tests (Dec 22, 2026, 40 questions each,
 *  rounds/point-check-cases.json) it never said "none" of an answer she gave (0 of 40 answers, 80 askings), but it
 *  credited her with 4 of the 40 she did not give, even with both askings in agreement: it is told to count a doubt for
 *  her, so its "none" can be trusted and its finds cannot. The owner dropped "you met it" for that (Dec 22, 2026). */
export function outcomeOf(asked) {
  const none = Array.isArray(asked) && asked.length >= 2 && asked.every((found) => Array.isArray(found) && !found.length);
  return none ? "left" : "unsure";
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

/** The state of one turn's ending: the claim taken, or false when none was, null before any; and which parts went back.
 *  member: his name; scene: the words that set the scene, from the site's first reply, outside his marks; rows: the
 *  bank's row numbers, or [row, what its member says] (bankClaims), when what he copies from the row is checked. */
export const newEnding = (member = "", scene = "", rows = [], hints = []) => {
  const list = [...rows];
  return { claim: null, rows: new Set(list.map((r) => (Array.isArray(r) ? r[0] : r))), claims: new Map(list.filter(Array.isArray)),
    member, scene, hints, claimBack: false, saidBack: false, rowBack: false, tryBack: false, endBack: false, workedBack: false, replyBack: false, end: null };
};

/** Whether words given as what a row's member says are copied from that row's first cell: six words in a row, or all
 *  of the cell when it is shorter. The coach copies them beside the claim he quoted, so that he names a row only after
 *  reading what its member says: of the 25 endings kept on Dec 22 and 23, 3 gave a row on another point of his
 *  ("Those were angels, messengers sent by God" with row 46, on "God is not a man"; release run 51334558064 twice, and
 *  run 51348834141 after the instructions alone asked for the row that makes the claim). */
export function rowSays(given, cell) {
  const w = words(given), c = words(cell);
  if (!w.length || !c.length) return false;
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
 *  his own name, or a thing from the scene. */
export function notHisToSay(reply, member = "", scene = "") {
  const text = String(reply ?? "");
  if (!text.trim()) return null;
  if (THANKS.test(text)) return "thanks";
  if (GOODBYE.test(text)) return "goodbye";
  if (LEAVING.test(text)) return "leaving";
  if (member && new RegExp(`\\b${member.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)) return "name";
  const scenic = sceneWords(scene, member);
  if (words(text).some((w) => scenic.has(w.replace(/'s$/, "")))) return "scene";
  return null;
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

/** check_point: "taken", with the claim in state, or why it goes back: "not his" (its words are in no one line of
 *  his), "too late" (fewer than two of her turns come after it) or "no row" (the bank has no such row). It goes back
 *  once; the second time it is "none": the ending names no claim. Its words to try go back once, as "said before",
 *  when they say again what she or a hint said; if they still do, the claim is taken without them. */
export function judgeClaim(state, input, lines) {
  const place = claimPlace(string(input?.claim), lines);
  const why = !place ? "not his"
    : herTurns(lines).filter((t) => t.at > place.at).length < TURNS_AFTER ? "too late"
    : !state.rows.has(input?.row) || !string(input?.answer) ? "no row" : null;
  if (why) {
    if (state.claimBack) { state.claim = false; return "none"; }
    state.claimBack = true;
    return why;
  }
  // The row goes back once when what he copied as its member's words is not in it; the second time it is taken as given.
  if (state.claims.has(input.row) && !rowSays(string(input.row_says), state.claims.get(input.row)) && !state.rowBack) {
    state.rowBack = true;
    return "not that row";
  }
  // The answer and the words to try go back once when they say he said what only the row's member says.
  const cell = state.claims.get(input.row);
  if (notSaid(string(input.answer), cell, lines) || notSaid(string(input.try_saying), cell, lines)) {
    if (state.saidBack) { state.claim = false; return "none"; }
    state.saidBack = true;
    return "never said";
  }
  const repeated = saidBefore(string(input.try_saying), lines, state.hints);
  if (repeated && !state.tryBack) {
    state.tryBack = true;
    return "said before";
  }
  state.claim = { ...place, row: input.row, next: nextWords(string(input.next_words), lines, place.at), answer: string(input.answer), trySaying: repeated ? "" : string(input.try_saying) };
  return "taken";
}

/** The site's answer to each verdict on a claim, by its name in CHECKED (src/anthropic.ts). */
export const CLAIM_REPLIES = { taken: "taken", "not his": "notHis", "too late": "tooLate", "no row": "noRow", "not that row": "notThatRow", "never said": "notSaid", "said before": "saidBefore", none: "noClaim" };

/** end_practice: "early" once when no claim was handed over before it, "not hers" once when the line that worked is
 *  not hers word for word, or "the hint's" when its words are the coach's own hint (four of the eight endings of Dec 22,
 *  2026, praised her for one), "not his" once when his answer to her last words holds what notHisToSay finds, else
 *  "taken", with the end in state: the line that worked in whole sentences; one still not her own, or still the
 *  hint's, replaced by the sentence of her own nearest to it; an answer still not his to say left out. */
export function judgeEnd(state, input, lines) {
  if (state.claim === null && !state.endBack) {
    state.endBack = true;
    return "early";
  }
  const worked = typeof input?.worked === "string" ? input.worked : "";
  const own = herSentences(lines, state.hints).filter((s) => !s.hint);
  const ownLines = own.map((l) => `Trainee: ${l.text}`);
  const hers = isHers(worked, ownLines);
  const hint = !hers && isHers(worked, lines);
  if (!hers && !state.workedBack) {
    state.workedBack = true;
    return hint ? "the hint's" : "not hers";
  }
  const reply = typeof input?.reply_to_them === "string" ? input.reply_to_them : "";
  const wrong = notHisToSay(reply, state.member, state.scene);
  if (wrong && !state.replyBack) {
    state.replyBack = true;
    return "not his";
  }
  state.end = { ...input, worked: hers ? whole(worked, own.map((l) => l.text)) : nearestHers(worked, ownLines), reply_to_them: wrong ? "" : reply };
  return "taken";
}

/** The site's answer to each verdict on an end, by its name in CHECKED (src/anthropic.ts). */
export const END_REPLIES = { taken: "ended", early: "early", "not hers": "notHers", "the hint's": "hints", "not his": "notHisToSay" };
