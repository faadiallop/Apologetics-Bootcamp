import { describe, expect, it } from "vitest";
import { oneAskFilter, withOneAsk } from "../src/hint";

// The hints of the practice rounds of Dec 21, 2026 that asked two things, as the round reports quoted them.
const asked = [
  ['When God pays the family from his own bounty, who bears the cost of that, and what does it cost him?', 'When God pays the family from his own bounty, who bears the cost of that?'],
  ["In Genesis eighteen, the three men visit Abraham, and the text says the LORD appeared to him; how many times does that chapter name the LORD, and where is each?",
    "In Genesis eighteen, the three men visit Abraham, and the text says the LORD appeared to him; how many times does that chapter name the LORD?"],
  ["Where does the Qur'an say which parts of the Gospel it corrects and which it confirms?", "Where does the Qur'an say which parts of the Gospel it corrects?"],
];
const reply = (q: string) => `<member>No, I don't think so.</member> Time out. Coach here. Try asking him, "${q}" Back to Yusuf.`;

function streamed(text: string, size: number) {
  let out = "";
  const f = oneAskFilter((t) => { out += t; });
  for (let i = 0; i < text.length; i += size) f.push(text.slice(i, i + size));
  f.flush();
  return out;
}

describe("the time-out hint is cut to its first ask", () => {
  it.each(asked)("%s", (two, one) => {
    expect(withOneAsk(reply(two))).toBe(reply(one));
    for (const size of [1, 3, 7, 50, 1000]) expect(streamed(reply(two), size)).toBe(reply(one));
  });

  it("leaves a hint that asks one thing as it is, and an 'and' that joins no ask", () => {
    const one = reply("What makes you sure of that?");
    const and = reply("What did Andriy and his wife hear at the liturgy?");
    for (const text of [one, and, "Coach here, with no time-out.", "<member>And who are you?</member>"]) {
      expect(withOneAsk(text)).toBe(text);
      expect(streamed(text, 3)).toBe(text);
    }
  });

  it("keeps a second question mark's closing quote only", () => {
    expect(withOneAsk(reply("Where is it written? And who wrote it?"))).toBe(reply("Where is it written?"));
  });

  it("passes on the words before the hint at once", () => {
    let out = "";
    const f = oneAskFilter((t) => { out += t; });
    f.push("<member>No.</member> Time out. Coach here. Try asking him, \"Who bears it");
    expect(out).toContain("Try asking him");
    f.push(", and what does it cost?\" Back to Yusuf.");
    f.flush();
    expect(out).toBe("<member>No.</member> Time out. Coach here. Try asking him, \"Who bears it?\" Back to Yusuf.");
  });
});
