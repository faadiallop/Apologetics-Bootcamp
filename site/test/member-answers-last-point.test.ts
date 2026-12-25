import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHECKED, coachRequest, coachWith } from "../src/anthropic";
import type { CoachResponse } from "../src/anthropic";
import { WORDINGS, endingToSay } from "../src/ending";
import type { Ended } from "../src/ending";
import { judgeAnswer, judgeClaim, judgeEnd, newEnding, backReply, END_REPLIES, CLAIM_REPLIES } from "../src/ending-parts.mjs";
import { bankClaims } from "../src/practice";
import { useFakeCoach } from "./fake-claude-code";
import { oneOf } from "./wordings";

// Blueprint #511, T5: the member answers the trainee's last point (D1, C10, C12, C13) and every quote of the trainee
// leaves out stumbles (D2, C11).

const { talks } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "point-check-cases.json"), "utf8")) as { talks: Record<string, { lines: string[] }> };
const POINT = [...talks.karim.lines.slice(0, 1), "Trainee: But the Gospels say he died, and Paul says he appeared to five hundred people.", "Member: Paul was not there.", "Trainee: Why trust Paul less than Luke?", "Member: Hmm.", "Trainee: What would count as evidence for you?"];
const GOODBYE = [...POINT.slice(0, 5), "Trainee: Thanks for talking, goodbye."];
const goodbye = oneOf("goodbye");

describe("C10: an ending with no answer to the trainee's last words", () => {
  it("goes back once when the last words make a point and the answer is empty, then is taken without one", () => {
    const state = newEnding("Karim");
    expect(judgeAnswer(state, { reply: "" }, POINT)).toBe("no answer");
    expect(state.answer).toBeNull();
    expect(judgeAnswer(state, { reply: "" }, POINT)).toBe("taken");
    expect(state.answer).toEqual({ reply: "" });
  });

  it("takes an empty answer at once when her last words were only a goodbye", () => {
    const state = newEnding("Karim");
    expect(judgeAnswer(state, { reply: "" }, GOODBYE)).toBe("taken");
  });

  it("takes an answer that is his answer", () => {
    const state = newEnding("Karim");
    expect(judgeAnswer(state, { reply: "I would need to see a Gospel that says it." }, POINT)).toBe("taken");
    expect(state.answer).toEqual({ reply: "I would need to see a Gospel that says it." });
  });

  it("sends the end back once when no answer was handed over before it, and takes it the second time", () => {
    const state = newEnding("Karim");
    state.claim = false;
    const input = { worked: "Why trust Paul less than Luke?", next_topic: "x", next_member: "x" };
    expect(judgeEnd(state, input, POINT)).toBe("no answer");
    expect(judgeEnd(state, input, POINT)).toBe("taken");
    expect(state.end?.reply_to_them).toBe("");
  });

  // Site round 51583116712, Jehovah's Witnesses: asked to read Matthew 25 again together, his answer went back for its
  // thanks, the coach went on to the end without it, and the member left her last point unanswered.
  it("asks at the end, once, for the answer that went back and never came again", () => {
    const state = newEnding("Karim");
    state.claim = false;
    expect(judgeAnswer(state, { reply: "I'm willing to look at it, and thanks for the talk." }, POINT)).toBe("not his");
    const input = { worked: "Why trust Paul less than Luke?", next_topic: "x", next_member: "x" };
    expect(judgeEnd(state, input, POINT)).toBe("no answer");
    expect(judgeAnswer(state, { reply: "I'm willing to look at it." }, POINT)).toBe("taken");
    expect(judgeEnd(state, input, POINT)).toBe("taken");
    expect(state.end?.reply_to_them).toBe("I'm willing to look at it.");
  });

  it("does not ask for an answer at the end when her last words were only a goodbye", () => {
    const state = newEnding("Karim");
    state.claim = false;
    expect(judgeEnd(state, { worked: "Why trust Paul less than Luke?", next_topic: "x", next_member: "x" }, GOODBYE)).toBe("taken");
  });
});

describe("C11: a quote of the trainee is said without stumbles", () => {
  const ended = (worked: string, next = ""): Ended => ({
    claim: next ? { at: 0, quote: "Joseph Smith's whole story kind of depends on it being gone", row: 14, next, answer: "Then it can be tested by what Jesus said.", trySaying: "Um, may we test it?" } : null,
    outcome: next ? "left" : null,
    end: { reply_to_them: "", worked, next_topic: "church-lost", next_member: "Fading member" },
  });

  it("leaves out um, uh, er, erm, ah and hmm, and says a word of the list once where it ran twice with no comma", () => {
    const said = endingToSay("latter-day-saints", ended("Um, I think, uh, that the the Gospel of of John, er, says a a lot, erm, and and more, ah, to to him, hmm, okay."));
    expect(said).toContain('"I think, that the Gospel of John, says a lot, and more, to him, okay."');
    expect(said).not.toMatch(/\b(?:um|uh|erm?|ah|hmm)\b/i);
  });

  it("changes nothing else: repeated words with a comma, and other doubled words, stay", () => {
    const said = endingToSay("latter-day-saints", ended("Truly, truly, I say to you. Holy, holy, holy. The the, the. Very very true, and that that is it."));
    expect(said).toContain("Truly, truly, I say to you. Holy, holy, holy. The, the. Very very true, and that that is it.");
  });

  it("cleans her next words as well", () => {
    expect(endingToSay("latter-day-saints", ended("What did Jesus mean?", "Um, what about the the promise?"))).toContain('"what about the promise?"');
  });

  it("reads the words as they were said when it checks that they are hers", () => {
    const state = newEnding("Karim");
    state.claim = false;
    state.answer = { reply: "" };
    const said = "Why, um, trust Paul less than Luke?";
    const lines = ["Member: x.", "Trainee: Why, um, trust Paul less than Luke?"];
    expect(judgeEnd(state, { worked: said, next_topic: "x", next_member: "x" }, lines)).toBe("taken");
    expect(state.end?.worked).toBe(said);
  });
});

const tools = new Set(coachRequest("islam", "practice").tools.map((t) => t.name));
const words = new Map(bankClaims("islam"));
const history = (lines: string[]) => lines.map((l, i) => {
  const [, who, text] = l.match(/^(Trainee|Member): ([\s\S]*)$/)!;
  return { role: who === "Member" ? ("assistant" as const) : ("user" as const), content: who === "Member" ? `<member>${text}</member>` : text, i };
}).map(({ role, content }) => ({ role, content }));
const use = (name: string, input: object, id = Math.random().toString(36)) => ({ type: "tool_use" as const, id, name, input });
const reply = (...content: object[]) => ({ model: "m", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "tool_use", content }) as unknown as CoachResponse;
const good = { claim: "Jonah went into the fish alive and came out alive, so Jesus must have been alive in the tomb too.", row: 36, next_words: "But the Gospels say he died", answer: "The sign Jesus named was three days and three nights.", try_saying: "Karim, do we take Jesus' word?" };
const claim = { ...good, row_says: words.get(36)! };
const finish = { worked: "Why trust Paul less than Luke?", next_topic: "crucifixion", next_member: "Street apologist (dawah)" };

describe("C12: the member's answer is spoken as soon as it is taken", () => {
  it("is said, with the goodbye, before the coach hands over the claim, and the coaching follows it", async () => {
    const said: string[] = [];
    const beforeClaim: string[] = [];
    const plays = [
      () => reply(use("answer_last_words", { reply: "I would need to see a Gospel that says it." })),
      () => { beforeClaim.push(...said); return reply(use("check_point", claim)); },
      () => reply(use("end_practice", finish)),
    ];
    let n = 0;
    const models = coachWith(() => {}, tools, "islam", async () => plays[n++]());
    const got = await models.coach(history(POINT), (t) => said.push(t));
    expect(beforeClaim.join("")).toMatch(new RegExp(`^<member>I would need to see a Gospel that says it\\. ${goodbye}</member> $`));
    expect(said.join("")).toMatch(new RegExp(`^<member>I would need to see a Gospel that says it\\. ${goodbye}</member> Coach here\\.`));
    expect(got.text).toBe(said.join(""));
    expect(got.text.match(/<member>/g)).toHaveLength(1);
  });

  it("is the one tool the website asks first: its description says so", () => {
    const tool = coachRequest("islam", "practice").tools.find((t) => t.name === "answer_last_words")!;
    expect(tool.description).toMatch(/first/i);
    expect((tool.input_schema as { required: string[] }).required).toEqual(["reply"]);
    const end = coachRequest("islam", "practice").tools.find((t) => t.name === "end_practice")!;
    expect(Object.keys((end.input_schema as { properties: object }).properties)).not.toContain("reply_to_them");
  });
});

describe("C13: the trainee always hears the goodbye and the coaching of the parts that were taken", () => {
  const bad = {
    answer: () => reply(use("answer_last_words", { reply: "Thank you, goodbye, God bless you." })),
    claim: () => reply(use("check_point", { ...claim, claim: "Words he never said at all in any of his lines here." })),
    end: () => reply(use("end_practice", { worked: "Words she never said at all in her lines.", next_topic: "nothing", next_member: "nobody" })),
  };

  it("with a stand-in coach whose every part fails twice, says his goodbye and the coaching, never the refusal", async () => {
    const plays = [bad.answer, bad.answer, bad.claim, bad.claim, bad.end, bad.end];
    let n = 0;
    const said: string[] = [];
    const got = await coachWith(() => {}, tools, "islam", async () => plays[n++]()).coach(history(POINT), (t) => said.push(t));
    expect(n).toBe(6);
    expect(got.text).toMatch(new RegExp(`^<member>${goodbye}</member> Coach here\\.`));
    expect(got.text).not.toMatch(/couldn't answer|thank you, goodbye|God bless/i);
    expect(got.roundEnded).toBe("practice");
  });

  it("says them too when the coach stops after a failed part and never ends", async () => {
    const plays = [bad.claim, bad.claim];
    let n = 0;
    const got = await coachWith(() => {}, tools, "islam", async () => (n < plays.length ? plays[n++]() : ({ ...reply(), stop_reason: "end_turn", content: [] }) as CoachResponse)).coach(history(POINT), () => {});
    expect(got.text).toMatch(new RegExp(`^<member>${goodbye}</member> Coach here\\.`));
    expect(got.roundEnded).toBe("practice");
  });

  // An answer that went back and then never came is asked for once more, before the coach is asked for anything, and a
  // claim that goes back too still leaves a step for the end.
  it("gives the whole coaching when his answer went back, the claim came in its place, and the claim went back", async () => {
    const plays = [bad.answer, () => reply(use("check_point", claim)), () => reply(use("answer_last_words", { reply: "I would need to see a Gospel that says it." })),
      bad.claim, () => reply(use("check_point", claim)), () => reply(use("end_practice", finish))];
    const told: string[] = [];
    let n = 0;
    const got = await coachWith(() => {}, tools, "islam", async (messages) => { told.push(JSON.stringify(messages.at(-1)!.content)); return plays[n++](); })
      .coach(history(POINT), () => {});
    expect(told[2]).toContain("call answer_last_words first");
    expect(told[3]).toContain("the website has said his answer to their last words");
    expect(told[3]).toContain("Call check_point now");
    expect(told[5]).toContain("now call end_practice");
    expect(n).toBe(6);
    expect(got.text).toMatch(new RegExp(`^<member>I would need to see a Gospel that says it\\. ${goodbye}</member> Coach here\\.`));
    expect(got.practiceEnd?.worked).toBe(finish.worked);
    expect(got.practiceEnd?.next_topic).toBe("crucifixion");
  });

  it("sends a part back at most once, naming all its faults together", () => {
    const state = newEnding("Karim", "", [[36, words.get(36)!]]);
    const input = { ...claim, claim: "Words he never said at all in any of his lines here.", row: 999 };
    expect(judgeClaim(state, input, POINT)).toBe("not his");
    expect(state.faults).toEqual(["not his", "no row"]);
    const text = backReply(state, "not his", CHECKED, CLAIM_REPLIES);
    expect(text).toContain(CHECKED.notHis.split("[")[0]);
    expect(text).toContain(CHECKED.noRow.split("[")[0]);
    expect(judgeClaim(state, input, POINT)).toBe("none");

    const end = newEnding("Karim");
    const back = judgeEnd(end, { worked: "Nothing she said at all here.", next_topic: "x", next_member: "x" }, POINT);
    expect(back).toBe("early");
    expect(end.faults).toEqual(["early", "no answer", "not hers"]);
    expect(backReply(end, back, CHECKED, END_REPLIES)).toContain(CHECKED.notHers.split("[")[0]);
    expect(judgeEnd(end, { worked: "Nothing she said at all here.", next_topic: "x", next_member: "x" }, POINT)).toBe("taken");
  });
});

describe("C13 and C12 through the bridge's tool calls", () => {
  const { ending } = useFakeCoach();
  const answer = (r: string) => ({ tool: "answer_last_words", input: { reply: r } });
  const badAnswer = answer("Thank you, goodbye, God bless you.");
  const badClaim = { tool: "check_point", input: { ...claim, claim: "Words he never said at all in any of his lines here." } };
  const badEnd = { tool: "end_practice", input: { worked: "Words she never said at all in her lines.", next_topic: "nothing", next_member: "nobody" } };

  it("says the goodbye and the coaching when every part fails twice, each part going back once", async () => {
    const got = await ending([[[badAnswer], [badAnswer], [badClaim], [badClaim], [badEnd], [badEnd]]], history(POINT), "none", "islam");
    expect(got.reply.text).toMatch(new RegExp(`^<member>${goodbye}</member> Coach here\\.`));
    expect(got.reply.text).not.toMatch(/couldn't answer|God bless/);
    expect(got.replies.map(([name]) => name)).toEqual(["answer_last_words", "answer_last_words", "check_point", "check_point", "end_practice", "end_practice"]);
    expect(got.replies.at(-1)![1]).toBe(CHECKED.ended);
  }, 30000);

  it("says them when the coach stops after the failed parts without ending", async () => {
    const got = await ending([[[badClaim], [badClaim]]], history(POINT), "none", "islam");
    expect(got.reply.text).toMatch(new RegExp(`^<member>${goodbye}</member> Coach here\\.`));
    expect(got.reply.roundEnded).toBe("practice");
  }, 30000);

  it("speaks his answer with the goodbye before the coaching", async () => {
    const got = await ending([[[answer("I would need to see a Gospel that says it.")], [{ tool: "check_point", input: good }], [{ tool: "end_practice", input: finish }]]], history(POINT), "none", "islam");
    expect(got.said).toMatch(new RegExp(`^<member>I would need to see a Gospel that says it\\. ${goodbye}</member> Coach here\\.`));
    void WORDINGS;
  }, 30000);
});
