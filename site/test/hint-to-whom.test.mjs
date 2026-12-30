import { describe, expect, it } from "vitest";
import { asksOneThing, hintOf } from "../rounds/practice-shape.mjs";
import { oneAskFilter, withOneAsk } from "../src/hint";

// Release run 52637490529 (Islam): the hint reached her whole, since the site knew no ask that opens "To whom". The
// round's check knew it, and the release stopped.
const reply = (hint) => `Time out. Coach here. ${hint} Back to Karim.`;
const streamed = (text, size) => {
  let said = "";
  const filter = oneAskFilter((t) => { said += t; });
  for (let i = 0; i < text.length; i += size) filter.push(text.slice(i, i + size));
  filter.flush();
  return said;
};
const says = (hint, heard) => {
  expect(withOneAsk(reply(hint))).toBe(reply(heard));
  for (const size of [1, 2, 3, 5, 9, 40]) expect(streamed(reply(hint), size), `in pieces of ${size}`).toBe(reply(heard));
  expect(asksOneThing(hintOf(reply(heard))), heard).toBe(true);
};

describe("a second ask is cut off after a first that opens 'To whom ...'", () => {
  it("cuts the hint that stopped the release", () =>
    says('He says Jesus prayed, so Jesus can\'t be God. Try asking him, "To whom did he pray, and how does he speak of himself in that prayer?"',
      'He says Jesus prayed, so Jesus can\'t be God. Try asking him, "To whom did he pray?"'));

  it.each([
    ["In what verse does he say so, and what does it mean?", "In what verse does he say so?"],
    ["To whom did he pray and how does he speak?", "To whom did he pray?"],
    ["Of whom does he speak, and is that man God?", "Of whom does he speak?"],
    ["For how many days was he dead, and who raised him?", "For how many days was he dead?"],
    ["Under which law was she living, and could it save her?", "Under which law was she living?"],
  ])("%s", (ask, first) => says(`Try asking him, "${ask}"`, `Try asking him, "${first}"`));
});

// Two reviews of the first mend, which cut wherever the round's wider rule saw two asks: each of these came out as half a
// sentence ("Might the Word who was with God?").
it.each([
  'Try asking him, "To whom did the one who came and was seen speak?"',
  'Try asking him, "About what he did, and what he did not, who decides?"',
  'Try asking him, "About what the prophets wrote, and what they did not, who decides?"',
  'Try asking him, "To him who overcomes he gives a crown, and what is that crown?"',
  'Try asking him, "Might the Word who was with God and was God be a creature?"',
  'Try asking him, "Why would God\u2014and do think it over\u2014let his word be lost?"',
  'From what he said, stay calm and have him explain, "What did he mean?"',
  `He used the word, 'Trinity', when pressed, and was quiet. Try asking him, 'Where is it written?'`,
  'Have him explain, "If Jesus was only a man, and did no sin, why did he forgive sins?"',
  "Have him tell you, 'If the apostles' witness is false, and was never checked, who gained?'",
  `Try asking him, "What did he mean by 'I know where I came from and where I am going'?"`,
])("a hint that asks one thing is said whole: %s", (hint) => says(hint, hint));
