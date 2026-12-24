import { describe, expect, it } from "vitest";
import { takeTry } from "../src/engine";
import type { Session } from "../src/engine";
import type { SecondTry } from "../src/ending";

// Blueprint #511, T9, D6, C26: what the coach says once the second try is made or skipped. The expected words are the
// criterion's own: "You said" and the trainee's words, when both askings of the search found the answer in the try and the
// words they give are hers; a line to compare; never that the try was right, and never that it failed.

const LINE = "Ask him what he means by tired.";
const second: SecondTry = {
  quote: "Jesus got tired and fell asleep in the boat, so how can he be God?",
  answer: "He took on a human body, so he could be tired and still be the one who stills the storm.",
  line: LINE,
  worked: "What would count as an answer for you?",
  next_topic: "jesus-god",
  next_member: "Academic",
};
const HERS = "He took on a human body, so he could be tired.";
const tried = "Um, he took on a human body, so he could be tired. And that is who he is.";

async function said(text: string, found: (string[] | null)[] | undefined) {
  const session = { lines: [], roundStart: null, header: "", mode: "practice", second: { ...second } } as unknown as Session;
  const asks: { answer: string; lines: string[] }[] = [];
  const out: string[] = [];
  const result = await takeTry(session, "islam", text, found && (async (answer, lines) => { asks.push({ answer, lines }); return found; }), (w) => out.push(w));
  return { reply: result.reply, spoken: out.join(""), asks, session, result };
}

const notRight = /\b(right|correct|well done|great|exactly|perfect)\b/i;
const notFailed = /fail|wrong|incorrect|miss|did not|didn't|not quite/i;
const next = /For your next practice, try "Is Jesus God, the Son of God\?" with an academic\./;

describe("C26: when both askings find the answer in the try itself, and the words are hers", () => {
  it("says You said and her words, then a line to compare, and never that the try was right", async () => {
    const { reply, asks } = await said(tried, [[HERS], [HERS]]);
    expect(reply).toMatch(/You said, "he took on a human body, so he could be tired\./i);
    expect(reply.indexOf("You said")).toBeLessThan(reply.indexOf(LINE));
    expect(reply).toContain(LINE);
    expect(reply).not.toMatch(notRight);
    expect(reply).not.toMatch(notFailed);
    expect(reply).toMatch(next);
    expect(asks).toEqual([{ answer: second.answer, lines: [`Trainee: ${tried}`] }]);
  });

  it("leaves out her stumbles when it says her words back", async () => {
    const { reply } = await said(tried, [["Um, he took on a human body, so he could be tired"], ["Um, he took on a human body, so he could be tired"]]);
    expect(reply).toMatch(/You said, "he took on a human body, so he could be tired\./i);
    expect(reply).not.toMatch(/\bum\b/i);
  });
});

describe("C26: otherwise it gives only the line, and nothing says the try failed", () => {
  const onlyTheLine = (reply: string) => {
    expect(reply).not.toMatch(/You said/);
    expect(reply).toContain(LINE);
    expect(reply).not.toMatch(notFailed);
    expect(reply).toMatch(next);
  };

  it("after a miss, when neither asking finds the answer", async () => {
    onlyTheLine((await said("I am not sure what to say.", [[], []])).reply);
  });

  it("after a split search, when one asking finds it and the other does not", async () => {
    onlyTheLine((await said(tried, [[HERS], []])).reply);
    onlyTheLine((await said(tried, [[], [HERS]])).reply);
  });

  it("when an asking could not say, or no search could be made", async () => {
    onlyTheLine((await said(tried, [[HERS], null])).reply);
    onlyTheLine((await said(tried, undefined)).reply);
  });

  it("when the words the search gives are not hers", async () => {
    onlyTheLine((await said(tried, [["He is God, one in being with the Father"], ["He is God, one in being with the Father"]])).reply);
  });

  it("after a skip, with no search and no words of hers", async () => {
    const { reply, asks, session } = await said("", []);
    onlyTheLine(reply);
    expect(asks).toEqual([]);
    expect(session.lines).toEqual([{ speaker: "coach", text: reply }]);
  });
});

describe("C28: no further try is taken", () => {
  it("clears the second try from the session once it is made or skipped, and says it as the practice's end", async () => {
    const { session, spoken, reply, result } = await said(tried, [[], []]);
    expect(session.second).toBeNull();
    expect(spoken).toBe(reply);
    expect(result.practiceEnd).toMatchObject({ worked: second.worked, try_saying: LINE, next_topic: "jesus-god", next_member: "Academic" });
  });
});
