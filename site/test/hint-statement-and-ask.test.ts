import { describe, expect, it } from "vitest";
import { oneAskFilter, withOneAsk } from "../src/hint";

// Release run 51044175882 (icon veneration, first try): the hint was heard as "Try asking him, 'I agree his body was
// real?'". The website cut it at its first "and" followed by a question word, though what came before the "and" was
// a statement, not an ask, so it cut away the only question. The round's report quoted only what was heard; the
// hint below is the shape that cut gives that result from. A statement joined to one ask is one ask, and stays.
const reply = (q: string) => `<member>We kiss the icon because of whose it is.</member> Time out. Coach here. Try asking him, '${q}' Back to Daniel.`;

function streamed(text: string, size: number) {
  let out = "";
  const f = oneAskFilter((t) => { out += t; });
  for (let i = 0; i < text.length; i += size) f.push(text.slice(i, i + size));
  f.flush();
  return out;
}

describe("a statement joined to one ask is not cut", () => {
  it.each([
    "I agree his body was real, and what made the council sure that painting it honors him?",
    "You said the Church decided it, and who decided which council was the true one?",
  ])("%s", (hint) => {
    expect(withOneAsk(reply(hint))).toBe(reply(hint));
    for (const size of [1, 3, 7, 50, 1000]) expect(streamed(reply(hint), size)).toBe(reply(hint));
  });

  // Site round 51051093906 (Jewish people, isaiah-53): the clause before the "and" was an ask behind a lead-in
  // ("In verse nine, was the nation ..."), and the second ask was left joined to it.
  it("cuts a second ask after a first that has a lead-in", () => {
    const two = reply("In verse nine, was the nation ever without violence or deceit, and does Israel confess its sins on Yom Kippur?");
    expect(withOneAsk(two)).toBe(reply("In verse nine, was the nation ever without violence or deceit?"));
    for (const size of [1, 3, 7, 50, 1000]) expect(streamed(two, size)).toBe(reply("In verse nine, was the nation ever without violence or deceit?"));
  });

  it("still cuts a second ask joined to a first", () => {
    const two = reply("Who bears the cost of that, and what does it cost him?");
    expect(withOneAsk(two)).toBe(reply("Who bears the cost of that?"));
  });
});
