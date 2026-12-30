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

// Release run 52730696639 (Jewish people): the hint asked what he saw and then, joined by "or", asked him to read.
describe("an offer joined by 'or' to a wh- question is a second ask", () => {
  const two = [
    ["What did you see when you read those passages yourself, or would you be willing to read one with me?", "What did you see when you read those passages yourself?"],
    ["So who do you think the servant is or could we read the chapter together?", "So who do you think the servant is?"],
    ["Who is he speaking of, or would you rather look at the next verse, and what does it say?", "Who is he speaking of?"],
    ["To whom did he pray, or would you read it with me?", "To whom did he pray?"],
    ...["would you be open to reading it with me", "would you like to see for yourself", "would you let me show you",
      "may I show you", "shall we look", "can I show you"].map((offer) => [`Who is he, or ${offer}?`, "Who is he?"]),
  ];

  it.each(two)("%s", (asked, one) => {
    expect(withOneAsk(reply(asked))).toBe(reply(one));
    for (const size of [1, 3, 7, 50, 1000]) expect(streamed(reply(asked), size)).toBe(reply(one));
  });

  it("leaves a choice between two answers, and a lone offer", () => {
    for (const q of [
      "Was he speaking of himself, or of someone else?",
      "Who is he speaking of, himself or someone else?",
      "Is it true that he never said it, or would you say he did?",
      "Would you read it with me, or would you rather not?",
      "What would it take for you to read it, or even one verse of it?",
      "When you read Isaiah 53, do you see the nation, or could you see one man?",
      "When you read Isaiah 53 do you see the nation, or could you see one man?",
      "When Mary calls God her Savior, was she already sinless, or would you say she needed saving?",
      "When Thomas called him God, was Thomas right, or would you say he was mistaken?",
      "Which would you trust more, the Watchtower, or would you say the Bible itself?",
      "Where does that moral law come from, from us, or would you say it stands above us?",
      "Which came first for you, the feeling, or would you say the facts did?",
      "When you read Isaiah 53, do you see the nation, or could we say it is one man?",
      "Which would you trust more, the Watchtower, or would you read the Bible itself?",
    ]) {
      expect(withOneAsk(reply(q))).toBe(reply(q));
      for (const size of [1, 3, 7, 50]) expect(streamed(reply(q), size)).toBe(reply(q));
    }
  });
});
