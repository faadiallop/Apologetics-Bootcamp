// The parts of a practice's ending that the coach hands the website (src/anthropic.ts, check_point and end_practice),
// judged in code before the website says the ending itself (src/ending.ts). Plain JavaScript, so that the website and
// the local bridge (local/coach-bridge.mjs), which answers the coach's tools inside Claude Code, use the one rule.
//
// Of 21 failed practice tries in the release rounds before this (the owner, Dec 22, 2026), 12 failed in the ending:
// the coach misquoted her, named his point by joining two of his lines, so that her question between them passed as
// her answer (release run 51136006893, Latter-day Saints), left out a part, or spoke of its own working. So the coach
// now copies his point from one of his lines and her line that worked from one of hers, code checks each, and a part
// that fails goes back to the coach once. A second failure never stops the ending: the point takes the line of his
// nearest to it, and the line that worked takes the sentence of hers nearest to it, so that what is said is hers.

/** Where the site puts the point, and the conversation from the point's line on, into a check request built before
 *  either is known (src/point-check.ts; the local bridge fills them in). */
export const POINT_SLOT = "{{the member's point}}";
export const LINES_SLOT = "{{the conversation, with the member's point marked}}";

/** How the line of his that holds the point is marked in the conversation the check reads. */
export const MARKED = "Member (his point):";

/** The conversation with the line of his at `at` marked as where he made the point. */
export function markPoint(lines, at) {
  return (lines ?? []).map((line, i) => (i === at ? String(line).replace(/^Member:/, MARKED) : line));
}

const RUN = 6;
const FEWEST = 3;

function spans(text) {
  const t = String(text ?? "").replace(/[\u2018\u2019]/g, "'");
  return [...t.matchAll(/[\p{L}\p{N}']+/gu)].map((m) => ({ w: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length }));
}

export const words = (text) => spans(text).map((s) => s.w);

export function runs(text) {
  const w = words(text);
  const out = new Set();
  for (let i = 0; i + RUN <= w.length; i++) out.add(w.slice(i, i + RUN).join(" "));
  return out;
}

/** The lines of one speaker, "Member" or "Trainee", with their places: lines as src/point-check.ts gives them. */
function linesOf(lines, speaker) {
  return (lines ?? []).map((line, at) => {
    const m = String(line).match(/^(Trainee|Member)(?: \(his point\))?:\s*([\s\S]*)$/);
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

/** The point's place, { at, quote }, when its words stand in a row in one line of his, at least six of them; the first
 *  such line, so that a claim he made again is counted from the first time. Else null. */
export function pointPlace(point, lines) {
  const w = words(point);
  if (w.length < RUN) return null;
  for (const line of linesOf(lines, "Member")) {
    const sp = spans(line.text);
    const i = find(sp, w);
    if (i >= 0) return { at: line.at, quote: cut(line.text, sp, i, i + w.length - 1) };
  }
  return null;
}

/** The line of his nearest the point, { at, quote }, when its words are in no one line of his: the line with most of
 *  the point's six-word runs, then most of its words, then the first. The quote is the longest run of words the two
 *  share, if it is six or more, else the sentence of that line sharing most of the point's words. Null with no line of his. */
export function nearestPlace(point, lines) {
  const pw = words(point);
  const pr = runs(point);
  const pwSet = new Set(pw);
  let best = null;
  for (const line of linesOf(lines, "Member")) {
    const lw = words(line.text);
    const score = [[...runs(line.text)].filter((r) => pr.has(r)).length, lw.filter((x) => pwSet.has(x)).length];
    if (!best || score[0] > best.score[0] || (score[0] === best.score[0] && score[1] > best.score[1])) best = { line, score };
  }
  if (!best) return null;
  const { text, at } = best.line;
  const sp = spans(text);
  let longest = { i: 0, n: 0 };
  for (let i = 0; i < sp.length; i++)
    for (let k = 0; k < pw.length; k++) {
      let n = 0;
      while (i + n < sp.length && k + n < pw.length && sp[i + n].w === pw[k + n]) n++;
      if (n > longest.n) longest = { i, n };
    }
  if (longest.n >= RUN) return { at, quote: cut(text, sp, longest.i, longest.i + longest.n - 1) };
  const sentences = String(text).split(/(?<=[.?!])\s+/).map((s) => s.trim()).filter(Boolean);
  const shared = (s) => words(s).filter((x) => pwSet.has(x)).length;
  return { at, quote: sentences.reduce((a, b) => (shared(b) > shared(a) ? b : a), sentences[0] ?? text.trim()) };
}

/** { answer: true | false | null, his, theirs }: the point check's yes or no from its first word, and after a yes
 *  the line of his where it says the point starts and her reply, as it copied them. */
export function readCheck(text) {
  const all = String(text ?? "").trim();
  const word = all.toLowerCase().match(/[a-z]+/)?.[0];
  const answer = word === "yes" ? true : word === "no" ? false : null;
  const copied = (label) => {
    const m = answer === true ? all.match(new RegExp(`^[\\s*_]*${label}[\\s*_]*:[\\s*_]*(.+)$`, "im")) : null;
    return (m ? m[1].replace(/^[\s*_"'“”‘’]+|[\s*_"'“”‘’]+$/g, "").trim() : "") || null;
  };
  return { answer, his: copied("His"), theirs: copied("Theirs") };
}

/** Where her reply may start: after the marked line of his, or after an earlier line of his where the check says
 *  he made the same claim, when it copied that line word for word, at least six words of it. Run 51051093906, Islam:
 *  the point was copied from his later restatement, in other words than his first, and her reply came between. */
export function pointStart(check, lines) {
  const at = (lines ?? []).findIndex((l) => String(l).startsWith(MARKED));
  const marked = at < 0 ? 0 : at;
  const his = words(check?.his);
  if (his.length < RUN) return marked;
  const earlier = linesOf(lines, "Member").find((l) => l.at < marked && find(spans(l.text), his) >= 0);
  return earlier ? earlier.at : marked;
}

/** Her reply as the check copied it, when it stands word for word in one of her lines after the point's start
 *  (pointStart); else null. lines: the whole conversation, with the point's line marked (markPoint). */
export function confirmedReply(check, lines) {
  if (check?.answer !== true || !check.theirs) return null;
  const hers = words(check.theirs);
  if (hers.length < FEWEST) return null;
  const start = pointStart(check, lines);
  return linesOf(lines, "Trainee").some((l) => l.at > start && find(spans(l.text), hers) >= 0) ? check.theirs : null;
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
 *  such. "" when she has no line. */
export function nearestHers(quoted, lines) {
  const qw = new Set(words(quoted));
  let best = { n: -1, s: "" };
  for (const line of linesOf(lines, "Trainee"))
    for (const s of String(line.text).split(/(?<=[.?!])\s+/).map((x) => x.trim()).filter(Boolean)) {
      const n = words(s).filter((x) => qw.has(x)).length;
      if (n > best.n) best = { n, s };
    }
  return best.s;
}

/** The state of one turn's ending: the point's place once a check is taken, and which parts went back already. */
export const newEnding = () => ({ at: null, quote: "", pointBack: false, endBack: false, workedBack: false, end: null });

/** check_point: "taken", with the point's place in state, or "back" once when its words are in no one line of his. */
export function judgeCheck(state, point, lines) {
  const place = pointPlace(point, lines) ?? (state.pointBack ? nearestPlace(point, lines) ?? { at: 0, quote: "" } : null);
  if (!place) {
    state.pointBack = true;
    return "back";
  }
  state.at = place.at;
  state.quote = place.quote;
  return "taken";
}

/** end_practice: "early" once when no check has been taken before it, "not hers" once when the line that worked is
 *  not hers word for word, else "taken", with the end in state, and when its line is still not hers, the sentence of
 *  hers nearest to it in its place. */
export function judgeEnd(state, input, lines) {
  if (state.at === null && !state.endBack) {
    state.endBack = true;
    return "early";
  }
  const worked = typeof input?.worked === "string" ? input.worked : "";
  const hers = isHers(worked, lines);
  if (!hers && !state.workedBack) {
    state.workedBack = true;
    return "not hers";
  }
  state.end = { ...input, worked: hers ? worked : nearestHers(worked, lines) };
  return "taken";
}
