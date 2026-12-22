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
// line of hers that gives that answer (src/point-check.ts), and where that line stands decides what she is told
// (outcomeOf). A claim that fails is sent back once for another; a second failure leaves the claim out, and the
// ending still goes out.
//
// The line that worked goes back once when it is not hers word for word; the second time, the sentence of hers
// nearest to it takes its place, so that what is said is hers.

/** Where the site puts the answer and the conversation into a check request built before either is known
 *  (src/point-check.ts; the local bridge fills them in). */
export const ANSWER_SLOT = "{{the answer to the member's claim}}";
export const LINES_SLOT = "{{the conversation}}";

/** The fewest words in a row that place his claim in a line of his; the fewest that place a line of hers. */
const RUN = 6;
const FEWEST = 3;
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

/** His words from the i-th to the j-th, as he said them, with the mark that ends them. */
function cut(text, sp, i, j) {
  const tail = String(text).slice(sp[j].end).match(/^[.?!]*/)[0];
  return String(text).slice(sp[i].start, sp[j].end) + tail;
}

/** The claim's place, { at, quote }, when its words stand in a row in one line of his, at least six of them; the first
 *  such line, so that a claim he made again is counted from the first time. Else null. */
export function claimPlace(claim, lines) {
  const w = words(claim);
  if (w.length < RUN) return null;
  for (const line of linesOf(lines, "Member")) {
    const sp = spans(line.text);
    const i = find(sp, w);
    if (i >= 0) return { at: line.at, quote: cut(line.text, sp, i, i + w.length - 1) };
  }
  return null;
}

/** Whether a line of hers only calls time out. */
export const isTimeOut = (text) => /^\W*time[\s-]?out\b/i.test(String(text ?? ""));

/** Her turns, in order, each { at, hinted, lines: [{ at, text }] }: her lines with none of his between them, and
 *  time-outs left out. A turn is hinted when it is her first after a time-out, so it may use the coach's hint. */
export function herTurns(lines) {
  const turns = [];
  let turn = null, hinted = false;
  (lines ?? []).forEach((line, at) => {
    const m = String(line).match(/^(Trainee|Member):\s*([\s\S]*)$/);
    if (!m) return;
    if (m[1] === "Member") { turn = null; return; }
    if (isTimeOut(m[2])) { turn = null; hinted = true; return; }
    if (!turn) turns.push((turn = { at, hinted, lines: [] }));
    hinted = false;
    turn.lines.push({ at, text: m[2] });
  });
  return turns;
}

/** Her words that came next after the line at `at`, as the coach copied them when they stand in that turn of hers,
 *  else the sentence of that turn nearest to them, so that what is said is always hers. */
function nextWords(quoted, lines, at) {
  const turn = herTurns(lines).find((t) => t.at > at);
  if (!turn) return "";
  const own = turn.lines.map((l) => `Trainee: ${l.text}`);
  return isHers(quoted, own) ? String(quoted).trim() : nearestHers(quoted, own) || turn.lines[0].text;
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

/** Her words that a check copied, each with where it stands: the turn, the line, and its first and last word there.
 *  Words that are in no line of hers are left out. */
function placesOf(found, lines) {
  const places = [];
  for (const copied of found) {
    const w = words(copied);
    if (w.length < FEWEST) continue;
    for (const turn of herTurns(lines)) for (const line of turn.lines) {
      const from = find(spans(line.text), w);
      if (from >= 0) places.push({ turn, at: line.at, from, to: from + w.length - 1, words: copied });
    }
  }
  return places;
}

/** What she is told of his claim at line `at`, from the check asked twice (asked: what each asking found). The first
 *  test of the check (Dec 22, 2026) credited her with 4 of 20 answers she did not give in one round and 2 in the next,
 *  mostly in one asking of the two, while every answer she gave was found in both. So something is said of her only
 *  where both askings agree. That catches a check that wavers, not one that is steadily wrong: asking the same model
 *  again is no second witness, which is why she hears the answer whatever she is told.
 *  "met" (both found it in the same line of hers, after his claim), "hinted" (the same, but only in her turn after a
 *  time-out), "earlier" (the same line in both, before his claim, and neither found one after it), "left" (both found
 *  none), else "unsure". Two finds are the same line when they stand in one line of hers and share words there; words:
 *  the longer of the two. */
export function outcomeOf(asked, lines, at) {
  const unsure = { kind: "unsure", words: "" };
  if (!Array.isArray(asked) || asked.length < 2 || !asked.every(Array.isArray)) return unsure;
  if (asked.every((found) => !found.length)) return { kind: "left", words: "" };
  const [one, other] = asked.map((found) => placesOf(found, lines));
  const same = one.flatMap((a) => other.filter((b) => a.at === b.at && a.from <= b.to && b.from <= a.to).map((b) => (b.to - b.from > a.to - a.from ? b : a)));
  const after = same.filter((h) => h.turn.at > at);
  const own = after.find((h) => !h.turn.hinted);
  if (own) return { kind: "met", words: own.words };
  if (after.length) return { kind: "hinted", words: after[0].words };
  if (!same.length || [...one, ...other].some((h) => h.turn.at > at)) return unsure;
  return { kind: "earlier", words: same.at(-1).words };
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
 *  bank's row numbers. */
export const newEnding = (member = "", scene = "", rows = []) => ({ claim: null, rows: new Set(rows), member, scene, claimBack: false, endBack: false, workedBack: false, replyBack: false, end: null });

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

/** check_point: "taken", with the claim in state, or why it goes back: "not his" (its words are in no one line of
 *  his), "too late" (fewer than two of her turns come after it) or "no row" (the bank has no such row). It goes back
 *  once; the second time it is "none": the ending names no claim. */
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
  state.claim = { ...place, row: input.row, next: nextWords(string(input.next_words), lines, place.at), answer: string(input.answer), trySaying: string(input.try_saying) };
  return "taken";
}

/** The site's answer to each verdict on a claim, by its name in CHECKED (src/anthropic.ts). */
export const CLAIM_REPLIES = { taken: "taken", "not his": "notHis", "too late": "tooLate", "no row": "noRow", none: "noClaim" };

/** end_practice: "early" once when no claim was handed over before it, "not hers" once when the line that worked is
 *  not hers word for word, "not his" once when his answer to her last words holds what notHisToSay finds, else
 *  "taken", with the end in state: a line that worked still not hers replaced by the sentence of hers nearest to it,
 *  and an answer still not his to say left out. */
export function judgeEnd(state, input, lines) {
  if (state.claim === null && !state.endBack) {
    state.endBack = true;
    return "early";
  }
  const worked = typeof input?.worked === "string" ? input.worked : "";
  const hers = isHers(worked, lines);
  if (!hers && !state.workedBack) {
    state.workedBack = true;
    return "not hers";
  }
  const reply = typeof input?.reply_to_them === "string" ? input.reply_to_them : "";
  const wrong = notHisToSay(reply, state.member, state.scene);
  if (wrong && !state.replyBack) {
    state.replyBack = true;
    return "not his";
  }
  state.end = { ...input, worked: hers ? worked : nearestHers(worked, lines), reply_to_them: wrong ? "" : reply };
  return "taken";
}
