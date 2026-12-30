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
};

describe("a second ask is cut off after a first that opens 'To whom ...'", () => {
  it("cuts the hint that stopped the release", () => {
    const heard = 'He says Jesus prayed, so Jesus can\'t be God. Try asking him, "To whom did he pray?"';
    says('He says Jesus prayed, so Jesus can\'t be God. Try asking him, "To whom did he pray, and how does he speak of himself in that prayer?"', heard);
    expect(asksOneThing(hintOf(reply(heard)))).toBe(true);
  });

  it.each([
    ["To whom did he pray and how does he speak?", "To whom did he pray?"],
    ["To whom did he pray and does he pray to himself?", "To whom did he pray?"],
    ["In what verse does John say so, and what does it mean?", "In what verse does John say so?"],
    ["Of whom does the prophet speak, and is that man God?", "Of whom does the prophet speak?"],
    ["For how many days was he dead, and who raised him?", "For how many days was he dead?"],
    ["Under which law was she living, and could it save her?", "Under which law was she living?"],
    ["By what authority is this done, and who gave it?", "By what authority is this done?"],
    ["From whom do you have that, and when was it written?", "From whom do you have that?"],
    ["In whose name were they baptized, and who told them to be?", "In whose name were they baptized?"],
    ["In what verse is there hope, and who gives it?", "In what verse is there hope?"],
    ["Through whom were all things made, and could a creature be he?", "Through whom were all things made?"],
    ["In what verse does Jesus say who he is and what he came to do?", "In what verse does Jesus say who he is?"],
  ])("%s", (ask, first) => says(`Try asking him, "${ask}"`, `Try asking him, "${first}"`));
});

describe("knows such an opening by its first words, its helping verb and its subject", () => {
  const cut = (first) => says(`Try asking him, "${first}, and what came of it?"`, `Try asking him, "${first}?"`);
  it.each(["About", "At", "By", "For", "From", "In", "Of", "On", "Through", "To", "Under", "With"])("%s", (word) => cut(`${word} whom did he speak`));
  it.each(["And", "Or", "So", "But", "Yet", "Then", "Now", "Well,", "Okay,", "Ok,"])("%s to whom", (word) => cut(`${word} to whom did he pray`));
  it.each(["did", "does", "do", "is", "are", "was", "were", "can", "could", "would", "will", "should", "has", "have", "had"])("%s", (word) => cut(`To whom ${word} they go`));
  it.each(["he", "she", "it", "they", "we", "you", "I", "a Muslim", "an angel", "the man", "his son", "her son", "its writer", "their king", "our Lord",
    "your book", "my Lord", "this man", "that man", "these men", "those men", "there one", "all men", "Paul"])("%s", (who) => cut(`To whom did ${who} go`));
});

// Reviews of earlier mends: each of these asks one thing, and came out as half a sentence, or lost its question.
it.each([
  'Try asking him, "To whom did the one who came and was seen speak?"',
  'Try asking him, "To whom did the one who came and was seen, as John says, speak?"',
  'Try asking him, "About what he did and what he did not, who decides?"',
  'Try asking him, "About what Paul says in Colossians, and what John says, do they agree?"',
  'Try asking him, "In what Moses did, and what the rabbis added, who leads?"',
  'Try asking him, "About what is here, and what is not, who decides?"',
  'Try asking him, "About what the prophets foretold was the sign, and what came of it, who decides?"',
  'Try asking him, "You named the one in whom is the life of men, and who is he?"',
  'Try asking him, "To what Scripture and which Gospel does the Qur\'an point?"',
  'Try asking him, "To what end, and how, would God allow that?"',
  'Try asking him, "To him who overcomes he gives a crown, and what is that crown?"',
  'Try asking him, "Might the Word who was with God and was God be a creature?"',
  'Try asking him, "Why would God\u2014and do think it over\u2014let his word be lost?"',
  'From what Karim just said, and what you showed him, ask, "Which one stands?"',
  'From what he did there, and what he said after, ask him, "Which do you trust?"',
  'From what you have there, and how the Bible says it, ask him, "Which would you keep?"',
  'From what you have there and what Karim said, ask him, "Which would you keep?"',
  'From what you have there, and how plainly John says it, ask him, "Which would you keep?"',
  'From what he did there and what he said after, ask him: \u201CWhich do you trust?\u201D',
  'Try asking him, "About what he did the first time, and what he did the second, who decides?"',
  'Try asking him, "Of what John says was God, and what he says became flesh, are they the same one?"',
  'Try asking him, "To whom did he say that all who believe, and are baptized, will be saved?"',
  'From what he said, stay calm and have him explain, "What did he mean?"',
  'Have him explain, "If Jesus was only a man, and did no sin, why did he forgive sins?"',
])("a hint that asks one thing is said whole: %s", (hint) => says(hint, hint));
