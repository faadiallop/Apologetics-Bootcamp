import { describe, expect, it } from "vitest";
import { coachRequest, coachWith } from "../src/anthropic";
import type { CoachResponse } from "../src/anthropic";
import { courtesies, judgeAnswer, newEnding, partsFromHim } from "../src/ending-parts.mjs";
import { useFakeCoach } from "./fake-claude-code";
import { oneOf } from "./wordings";

// Practice run 51663359023 (Dec 24, 2026): the member took 10.7 seconds to say goodbye. The trainee had said only
// "Okay, thank you for talking with me, Eyal. Go well.", the coach wrote a thanks for him, which the website says itself,
// and it was sent back; the coach had already gone on to the coaching, and wrote it again only after that. Nine of the
// twenty endings recorded on Dec 23 and 24 went back so. The owner: "drastically reduced".
const TALK = ["Member: Isaiah calls Israel the servant.", "Trainee: Where does he say so?", "Member: In forty-one.", "Trainee: Who bears whose sins in fifty-three?",
  "Member: Israel suffers for the nations.", "Trainee: Where does Isaiah say that?", "Member: I'd have to look.", "Trainee: Who are my people in verse eight?", "Member: I should get back to the others now."];
const after = (words: string, talk = TALK) => [...talk, `Trainee: ${words}`];

// The simulated trainee's last words in those nine.
const SENT_BACK = [
  "Okay, Craig, thanks for talking with me, and God bless you.",
  "Okay, Trevor, thanks for talking with me, and take care.",
  "Of course, Karim, go well. Thank you for talking with me.",
  "Merry Christmas, Shane. Thanks for the good talk.",
  "Of course, Vasily, go and help with the chairs. It was good talking with you.",
  "Thank you for talking with me, Tariq, and go in peace.",
  "Thank you for your time, and for being honest with me. Have a good evening.",
  "Thanks, Eyal, I enjoyed talking with you. Take care.",
  "Okay, thank you for talking with me, Eyal. Go well.",
];
const POINTS = [
  "What would count as evidence for you?",
  "Thanks, but Isaiah fifty-three is about Jesus. Bye.",
  "Thanks for showing me that your hope rests on works. Take care.",
  "Take care of the poor, as James tells us.",
  "Thanks for the talk, repent and be baptized.",
  "Good night, he is risen.",
  "Thank you for talking. God loves you.",
  "Goodbye, and I hope you find him.",
  "Thank you, Gary, I'd really like that. I'll look forward to hearing what you find.",
];

describe("last words that only part from him", () => {
  it.each(SENT_BACK)("are told as such: %s", (words) => expect(partsFromHim(after(words))).toBe(true));
  it.each(POINTS)("are not those that could make a point: %s", (words) => {
    expect(partsFromHim(after(words))).toBe(false);
    expect(courtesies(after(words))).toBe(false);
  });

  it.each(["Thank you.", "Okay.", "Go on.", "Sure, go ahead.", "Thank you for your honesty, Craig.", "Thanks for the explanation.", "I appreciate you telling me."])("are not a thanks or a word that goes on with the talk: %s", (words) =>
    expect(partsFromHim(after(words))).toBe(false));

  it("are not a greeting that opens it", () => {
    for (const words of ["Thanks for talking with me, Karim.", "Peace be upon you, Karim.", "Shalom, Eyal.", "Merry Christmas, Shane.", "Nice meeting you."])
      expect(partsFromHim(after(words, TALK.slice(0, 1))), words).toBe(false);
    expect(partsFromHim(TALK)).toBe(false);
  });
});

describe("his answer to courtesies", () => {
  it.each(SENT_BACK)("is not sent back for a thanks of his; it is left out: %s", (words) => {
    const state = newEnding("Eyal");
    expect(judgeAnswer(state, { reply: "Thank you too, Eyal says goodbye." }, after(words))).toBe("taken");
    expect(state.answer).toEqual({ reply: "" });
  });

  it.each(POINTS)("still goes back when her words could make a point: %s", (words) => {
    const state = newEnding("Eyal");
    expect(judgeAnswer(state, { reply: "I'd have to look, and thanks for the talk." }, after(words))).toBe("not his");
    expect(state.answer).toBeNull();
  });
});

const goodbye = oneOf("goodbye");
const history = (lines: string[]) => lines.map((l) => (l.startsWith("Member: ")
  ? { role: "assistant" as const, content: `<member>${l.slice(8)}</member>` } : { role: "user" as const, content: l.slice(9) }));
const tools = new Set(coachRequest("jewish-people", "practice").tools.map((t) => t.name));
const reply = (...content: object[]) => ({ model: "m", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "tool_use", content }) as unknown as CoachResponse;
const finish = { worked: "Who bears whose sins in fifty-three?", next_topic: "messiah", next_member: "Secular or skeptical Jew" };
const end = { type: "tool_use", id: "e", name: "end_practice", input: finish };

describe("his goodbye", () => {
  it("is said before the coach is asked anything, once, and none of the coach's own words after it", async () => {
    const said: string[] = [], heardFirst: string[] = [], asked: string[] = [];
    const call = async (messages: { content: unknown }[], onText: (t: string) => void) => {
      if (!asked.length) heardFirst.push(...said);
      asked.push(JSON.stringify(messages.at(-1)!.content));
      onText("<member>Thank you, and goodbye to you too.</member>");
      return reply(end);
    };
    const got = await coachWith(() => {}, tools, "jewish-people", call).coach(history(after(SENT_BACK[8])), (t) => said.push(t));
    expect(heardFirst.join("")).toMatch(new RegExp(`^<member>${goodbye}</member>$`));
    expect(asked[0]).toContain("the website has said his goodbye");
    expect(got.text).toMatch(new RegExp(`^<member>${goodbye}</member> Coach here\\.`));
    expect(got.text).toBe(said.join(""));
    expect(got.text.match(/<member>/g)).toHaveLength(1);
    expect(got.roundEnded).toBe("practice");
  });

  it("waits for his answer when her last words could make a point", async () => {
    const heardFirst: string[] = [], said: string[] = [];
    const plays = [reply({ type: "tool_use", id: "a", name: "answer_last_words", input: { reply: "I would need to read it." } }), reply(end), reply(end)];
    const got = await coachWith(() => {}, tools, "jewish-people", async () => { if (plays.length === 3) heardFirst.push(...said); return plays.shift()!; })
      .coach(history(after(POINTS[0])), (t) => said.push(t));
    expect(heardFirst).toEqual([]);
    expect(got.text).toMatch(new RegExp(`^<member>I would need to read it\\. ${goodbye}</member>`));
  });

  it("says nothing of the kind in training", async () => {
    const got = await coachWith(() => {}, new Set(), undefined, async (_m, onText) => { onText("Go on."); return { ...reply(), stop_reason: "end_turn", content: [{ type: "text", text: "Go on." }] } as unknown as CoachResponse; })
      .coach(history(after(SENT_BACK[8])), () => {});
    expect(got.text).toBe("Go on.");
  });
});

describe("his goodbye through the bridge", () => {
  const { ending } = useFakeCoach();
  it("is said once, and the coaching follows, though the coach still hands over an answer with a thanks", async () => {
    const got = await ending([[[{ tool: "answer_last_words", input: { reply: "Thank you, goodbye." } }], [{ tool: "end_practice", input: finish }], [{ tool: "end_practice", input: finish }]]],
      history(after(SENT_BACK[8])), "none", "jewish-people");
    expect(got.reply.text).toMatch(new RegExp(`^<member>${goodbye}</member> Coach here\\.`));
    expect(got.reply.text.match(/<member>/g)).toHaveLength(1);
    expect(got.replies.filter(([name]) => name === "answer_last_words")).toHaveLength(1);
  }, 30000);
});
