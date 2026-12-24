import { expect, it } from "vitest";

// "Every reply was spoken" failed three times in runs 51051093906 and 51065757865. The practice turn passes the reply
// on through three filters as it streams (engine.ts: the member's own name, names the trainee never gave, a hint's one
// ask), and keeps the reply as the same three make it whole. A random mix of their words, streamed in pieces, must
// come out as the whole does, or the trainee would hear other words than the site keeps.
import { oneAskFilter, withOneAsk } from "../src/hint";
import { ownNameFilter, withoutOwnName } from "../src/member-name";
import { ungivenNamesFilter, withoutUngivenNames } from "../src/given-names";
const pieces = ["<member>", "</member>", "Barry", "Barry's", "Barry,", "Barry.", "Here's Barry.", "Thanks,", "I", "you,", "Jordan,", "Jordan.", "but", "and", "do", "you", "think?", "Time out.", "Coach here.", "Try asking him,", "\"Why?\"", "\"What", "is", "it,", "and", "why?\"", "Back to Barry.", "Grace,", "know,", "honest,", ".", "?", "\n\n", "Mark.", "so", "'", "Father", "Father,", "Father.", "Son", "has", "doesn't", "wouldn't", "here", "in his head", "believes"];
it("streamed through all three filters, a practice reply comes out as it does whole", () => {
  let seed = 5; const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let bad = 0;
  for (let i = 0; i < 1000 && bad < 5; i++) {
    const text = Array.from({ length: 5 + Math.floor(next() * 25) }, () => pieces[Math.floor(next() * pieces.length)]).join(next() < 0.15 ? "" : " ");
    for (const hinting of [false, true]) {
      const whole = (() => { const o = withoutOwnName(text, "Barry"); const n = withoutUngivenNames(o, ["Grace"]); return hinting ? withOneAsk(n) : n; })();
      for (const size of [1, 3, 7]) {
        let out = "";
        const say = (t: string) => { out += t; };
        const hint = hinting ? oneAskFilter(say) : null;
        const ungiven = ungivenNamesFilter(hint ? (t) => hint.push(t) : say, ["Grace"]);
        const own = ownNameFilter((t) => ungiven.push(t), "Barry");
        for (let k = 0; k < text.length; k += size) own.push(text.slice(k, k + size));
        own.flush(); ungiven.flush(); hint?.flush();
        if (out !== whole) { bad++; console.log(JSON.stringify({ hinting, size, text, out, whole })); break; }
      }
    }
  }
  expect(bad).toBe(0);
}, 200000);
