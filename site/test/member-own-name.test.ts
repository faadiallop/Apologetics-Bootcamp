import { describe, expect, it } from "vitest";
import { memberName, ownNameFilter, withoutOwnName } from "../src/member-name";

// The member's lines from the practice rounds of Dec 21-22, 2026 that used his own name (runs 50942009594,
// 50939845821, 50926777320), as the round reports quoted them.
const cases: [string, string][] = [
  ["<member>I'd look to the Church for that, Tom.</member>", "<member>I'd look to the Church for that.</member>"],
  ["<member>Because Christ gave the Church authority, Tom, and it has spoken.</member>", "<member>Because Christ gave the Church authority, and it has spoken.</member>"],
  ["<member>Maybe another time, Tom. Go well.</member>", "<member>Maybe another time. Go well.</member>"],
  ["<member>But Tom... I mean, you're making me think.</member>", "<member>But... I mean, you're making me think.</member>"],
  ["<member>I don't know, Tom. That's uncomfortable.</member>", "<member>I don't know. That's uncomfortable.</member>"],
  ["<member>Tom, you're making me think.</member>", "<member>You're making me think.</member>"],
  ["<member>I have to go, Tom's wife is waiting with the car.</member>", "<member>I have to go, my wife is waiting with the car.</member>"],
];

function streamed(text: string, name: string, size: number) {
  let out = "";
  const f = ownNameFilter((t) => { out += t; }, name);
  for (let i = 0; i < text.length; i += size) f.push(text.slice(i, i + size));
  f.flush();
  return out;
}

describe("the member's own name, taken out of his lines", () => {
  it.each(cases)("%s", (said, heard) => {
    const reply = `Time out over. ${said} Back to Tom.`;
    const want = `Time out over. ${heard} Back to Tom.`;
    expect(withoutOwnName(reply, "Tom")).toBe(want);
    for (const size of [1, 2, 3, 5, 8, 13, 1000]) expect(streamed(reply, "Tom", size)).toBe(want);
  });

  it("leaves the coach's words, other names and words that only begin with his, as they are", () => {
    for (const text of [
      "You're chatting after Mass. Here's Tom. <member>Did you hear about the weeping icon?</member>",
      "<member>Thomas Aquinas said so, and Tomorrow I'll ask.</member> Back to Tom.",
      "<member>Grace, I'd look to the Church.</member>",
    ]) {
      expect(withoutOwnName(text, "Tom")).toBe(text);
      expect(streamed(text, "Tom", 3)).toBe(text);
    }
  });

  it("finds his name in the first reply, and does nothing without one", () => {
    expect(memberName("You're at the parish hall. Here's Tom, a lifelong Catholic. <member>Hi.</member>")).toBe("Tom");
    expect(memberName("Let's begin.")).toBeNull();
    expect(streamed("<member>Fine, Tom.</member>", null as never, 2)).toBe("<member>Fine, Tom.</member>");
  });
});

describe("streamed in pieces, the reply comes out as it would whole", () => {
  it("for many lines with his name in many places", () => {
    const words = ["Tom", "Tom,", "Tom's", "Tom...", "Tom.", "you", "I", "think", "Grace,", "Tomorrow", "well.", "so?", "and", "Thomas"];
    let seed = 7;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 300; i++) {
      const line = Array.from({ length: 4 + Math.floor(next() * 10) }, () => words[Math.floor(next() * words.length)]).join(" ");
      const reply = `Here's Tom. <member>${line}</member> Back to Tom.`;
      const whole = withoutOwnName(reply, "Tom");
      for (const size of [1, 2, 4, 9]) expect(streamed(reply, "Tom", size)).toBe(whole);
    }
  });
});
