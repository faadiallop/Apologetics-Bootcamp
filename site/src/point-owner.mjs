// Whether the point the coach gives the point check is a line of the trainee's rather than the member's
// (src/point-check.ts). Plain JavaScript, so that the website and the local bridge (local/coach-bridge.mjs),
// which answers the check inside Claude Code, use the one rule.
//
// Release run 51044175882: told to give "a claim he made for his side, ... Quote his own words from one of his
// lines", the coach gave the check a line of the trainee's, and the coaching that followed told her she had left
// his point unanswered. Six words in a row from one of her lines, said in none of his, mark it as hers.

const RUN = 6;
export const words = (text) => String(text ?? "").toLowerCase().replace(/[\u2018\u2019]/g, "'").match(/[\p{L}\p{N}']+/gu) ?? [];

export function runs(text) {
  const w = words(text);
  const out = new Set();
  for (let i = 0; i + RUN <= w.length; i++) out.add(w.slice(i, i + RUN).join(" "));
  return out;
}

/** True when the point holds six words in a row from a trainee's line and from none of the member's.
 *  lines: the conversation as point-check.ts gives it, each "Trainee: ..." or "Member: ...". */
export function pointIsTheirs(point, lines) {
  const theirs = new Set(), his = new Set();
  for (const line of lines ?? []) {
    const m = String(line).match(/^(Trainee|Member):\s*([\s\S]*)$/);
    if (!m) continue;
    for (const r of runs(m[2])) (m[1] === "Trainee" ? theirs : his).add(r);
  }
  for (const r of runs(point)) if (theirs.has(r) && !his.has(r)) return true;
  return false;
}
