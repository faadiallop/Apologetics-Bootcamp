// The point check's answer, read, and the trainee's reply in it confirmed (src/point-check.ts asks it). Plain
// JavaScript, so that the website and the local bridge (local/coach-bridge.mjs) use the one rule.
//
// Run 51051093906: told only yes, the coach quoted a hint's words as the trainee's (Witnesses, the Memorial) and said a
// second point was answered too (atheism, evil). So with a yes the check copies the member's line where he first made
// the point and the trainee's line that replied (the owner, Dec 22, 2026), and the site hands the coach her words only
// when they are in one of her lines, word for word, after the line where he first made the point. Anything else
// keeps the yes or no and leaves the reply out, so the check never gives the coach words she did not say.

import { runs, words } from "./point-owner.mjs";

/** Where the bridge puts her confirmed reply into the site's answer for a yes. */
export const REPLY_SLOT = "{{their reply}}";

const FEWEST = 3;
const clean = (text) => text.replace(/^[\s*_"'“”‘’]+|[\s*_"'“”‘’]+$/g, "").trim();

/** { answer: true | false | null, his, theirs }: yes or no from the first word, and the lines that follow a yes. */
export function readCheck(text) {
  const all = String(text ?? "").trim();
  const word = all.toLowerCase().match(/[a-z]+/)?.[0];
  const answer = word === "yes" ? true : word === "no" ? false : null;
  const line = (label) => {
    if (answer !== true) return null;
    const m = all.match(new RegExp(`^[\\s*_]*${label}[\\s*_]*:[\\s*_]*(.+)$`, "im"));
    const got = m ? clean(m[1]) : "";
    return got || null;
  };
  return { answer, his: line("His"), theirs: line("Theirs") };
}

const has = (line, w) => {
  const l = words(line);
  for (let i = 0; i + w.length <= l.length; i++) if (w.every((x, k) => l[i + k] === x)) return true;
  return false;
};

function said(lines, speaker) {
  return (lines ?? []).map((line, at) => {
    const m = String(line).match(/^(Trainee|Member):\s*([\s\S]*)$/);
    return m && m[1] === speaker ? { at, text: m[2] } : null;
  }).filter(Boolean);
}

/** Her reply as the check copied it, when it is in one of her lines after the line where he first made the point;
 *  else null. check: what readCheck gave. lines: the conversation as point-check.ts gives it. */
export function confirmedReply(check, point, lines) {
  if (check?.answer !== true || !check.theirs) return null;
  const hers = words(check.theirs);
  if (hers.length < FEWEST) return null;
  const his = said(lines, "Member");
  const firstWith = (test) => his.find((l) => test(l.text))?.at ?? Infinity;
  const copied = words(check.his);
  const byCopy = copied.length >= FEWEST ? firstWith((t) => has(t, copied)) : Infinity;
  const pointWords = words(point);
  const pointRuns = runs(point);
  const byPoint = pointWords.length >= FEWEST && pointWords.length < 6 ? firstWith((t) => has(t, pointWords))
    : firstWith((t) => [...runs(t)].some((r) => pointRuns.has(r)));
  const first = Math.min(byCopy, byPoint);
  if (first === Infinity) return null;
  return said(lines, "Trainee").some((l) => l.at > first && has(l.text, hers)) ? check.theirs : null;
}
