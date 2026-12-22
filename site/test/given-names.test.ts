import { describe, expect, it } from "vitest";
import { givenNames, ungivenNamesFilter, withoutUngivenNames } from "../src/given-names";

// The member's lines from runs 50945358247 and 50947130932 (icon veneration), which called the trainee by names no
// one had given.
const cases: [string, string][] = [
  ["<member>By the church's memory, Mark.</member>", "<member>By the church's memory.</member>"],
  ["<member>I'd follow the two together, Mark. They agree.</member>", "<member>I'd follow the two together. They agree.</member>"],
  ["<member>But I don't know, Marcus... I mean, I don't want to argue.</member>", "<member>But I don't know... I mean, I don't want to argue.</member>"],
  ["<member>Is that so, Marcus?</member>", "<member>Is that so?</member>"],
];

function streamed(text: string, given: string[], size: number) {
  let out = "";
  const f = ungivenNamesFilter((t) => { out += t; }, given);
  for (let i = 0; i < text.length; i += size) f.push(text.slice(i, i + size));
  f.flush();
  return out;
}

describe("names the trainee never gave, taken out of the member's lines", () => {
  it.each(cases)("%s", (said, heard) => {
    expect(withoutUngivenNames(`Here's Michael. ${said} Back to Michael.`, [])).toBe(`Here's Michael. ${heard} Back to Michael.`);
    for (const size of [1, 2, 3, 5, 8, 1000]) expect(streamed(said, [], size)).toBe(heard);
  });

  it("keeps a name they gave, a list of names, God and the coach's own words", () => {
    for (const text of [
      "<member>Fair enough, Grace.</member>",
      "<member>Read Matthew, Mark.</member>",
      "<member>Glory to you, Lord.</member>",
      "Time out. Coach here. Try asking him, \"Why?\" Back to Michael.",
      "<member>Read it, then. Mark it well.</member>",
    ]) {
      expect(withoutUngivenNames(text, ["Grace"])).toBe(text);
      expect(streamed(text, ["Grace"], 3)).toBe(text);
    }
  });

  it("finds the names they gave", () => {
    expect(givenNames(["Hi, I'm Grace.", "My name is Ruth, and this is fun.", "Hello."])).toEqual(["Grace"]);
    expect(givenNames(["Hello, my name is Ruth."])).toEqual(["Ruth"]);
  });

  it("streamed in pieces, comes out as it would whole", () => {
    const words = ["Mark.", "Mark,", "memory,", "Grace.", "Matthew,", "know,", "Marcus...", "you", "Lord.", "I", "so?", "and", "Tom", "Tom."];
    let seed = 11;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 300; i++) {
      const line = Array.from({ length: 4 + Math.floor(next() * 10) }, () => words[Math.floor(next() * words.length)]).join(" ");
      const reply = `Here's Tom. <member>${line}</member> Back to Tom.`;
      const whole = withoutUngivenNames(reply, ["Grace"]);
      for (const size of [1, 2, 4, 9]) expect(streamed(reply, ["Grace"], size)).toBe(whole);
    }
  });
});
