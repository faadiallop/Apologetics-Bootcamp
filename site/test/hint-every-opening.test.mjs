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

describe("a second ask is cut off however the first opens", () => {
  it("cuts the hint that stopped the release", () =>
    says('He says Jesus prayed, so Jesus can\'t be God. Try asking him, "To whom did he pray, and how does he speak of himself in that prayer?"',
      'He says Jesus prayed, so Jesus can\'t be God. Try asking him, "To whom did he pray?"'));

  it.each([
    ["In what verse does he say so, and what does it mean?", "In what verse does he say so?"],
    ["Or did he mean it, and what does that tell you?", "Or did he mean it?"],
    ["Might he mean more, and what would that be?", "Might he mean more?"],
    ["Didn't he say so, and why?", "Didn't he say so?"],
    ["To whom did he pray—and how does he speak?", "To whom did he pray?"],
    ["To whom did he pray — and how does he speak?", "To whom did he pray?"],
    ["In that prayer—to whom did he pray and how does he speak of himself?", "In that prayer—to whom did he pray?"],
    ["He said, 'glorify me.' To whom did he pray and how does he speak?", "He said, 'glorify me.' To whom did he pray?"],
  ])("%s", (ask, first) => says(`Try asking him, "${ask}"`, `Try asking him, "${first}"`));
});

it.each([
  ["What is he, and who sent him?", "What is he?"],
  ["To whom did he pray, and how does he speak?", "To whom did he pray?"],
  ['Stay calm and have him explain, "To whom did he pray, and how does he speak?"', 'Stay calm and have him explain, "To whom did he pray?"'],
  ["What is he, and is he eternal?", "What is he?"],
  ["What does he mean by 'the Word was God,' and is he right?", "What does he mean by 'the Word was God,'?"],
])("cuts one whose lead-in names no asking: %s", (hint, first) => says(hint, first));

// The review of the first mend: with the new openings known, an "and" in the lead-in took the whole question with it.
// The second review: an apostrophe that ends a word ("Jesus'") was taken for the mark that closes the question's own
// quotation, and hid the "and" in between.
it.each([
  ["Stay with one thing: 'What is he, and who leads the Witnesses' meetings?'", "Stay with one thing: 'What is he?'"],
  ["Stay with one thing: 'What is he, and who is baptized in Jesus' name?'", "Stay with one thing: 'What is he?'"],
  ["Stay with this: 'What did he mean, and why did he say 'I am'?'", "Stay with this: 'What did he mean?'"],
])("cuts one though a mark like a quotation's stands in its second ask: %s", (hint, first) => says(hint, first));

it("cuts one that quotes a question after its second ask", () =>
  says('What is he, and who sent him, if he says, "Why call me good"?', "What is he?"));

describe("a hint that asks one thing is said whole", () => {
  it.each([
    'Don\'t argue that yet, and do ask him, "What makes you so sure of that?"',
    'From what he said, he is sure and has no doubt, so try asking him, "What makes you so sure?"',
    'On what he just granted, stay there and have him explain it: "What did he mean by that?"',
    'Try asking him, "In that chapter he prays and gives thanks. To whom does he pray?"',
    'Try asking him, "I agree that he prayed, and what did he ask for?"',
    'Try asking him, "To him who overcomes he gives a crown, and what is that crown?"',
    'From what he said, stay calm and have him explain, "What did he mean?"',
    'From what he said, stay calm and have him explain, "To whom did he pray?"',
    `Try asking him, "Where John says 'the Word was with God and was God,' who is the Word with?"`,
    `Try asking him, "Who is it that says, 'I am he who lives and was dead'?"`,
    `Try asking him, "What did he mean by 'I know where I came from and where I am going'?"`,
    // The second review: an "and" that goes on with what was said was cut there, and left half a sentence.
    'Try asking him, "Might the Word who was with God and was God be a creature?"',
    'Try asking him, "To whom did the one who came and was seen speak?"',
    'Try asking him, "About what he did and did not say, who decides?"',
    'Try asking him, "Or is the one who was dead and is alive someone else?"',
    'Try asking him, "How can he be a man and have two natures?"',
  ])("%s", (hint) => says(hint, hint));
});

it("says a hint with no question mark whole", () => {
  const hint = "Ask him to whom Jesus prayed and what he asked for.";
  expect(withOneAsk(reply(hint))).toBe(reply(hint));
  for (const size of [1, 3, 40]) expect(streamed(reply(hint), size)).toBe(reply(hint));
});

it("does not take a second ask for part of the lead-in, when it quotes a question", () => {
  const hint = `Have him explain, "What did he mean, and why did he say, 'Who do you say I am'?"`;
  expect(asksOneThing(hint)).toBe(false);
  expect(asksOneThing(hintOf(withOneAsk(reply(hint))))).toBe(true);
});
