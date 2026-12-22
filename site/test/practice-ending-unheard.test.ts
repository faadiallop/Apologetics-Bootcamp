import { describe, expect, it } from "vitest";
import { followEnding, newEndState } from "../src/anthropic";
import { useFakeCoach } from "./fake-claude-code";

// The end of a practice as the bridge's record showed it in run 50933139308 (icon veneration's first try and Islam's
// second), replayed through the real bridge, tool server and website code with Claude Code stood in for. The trainee
// said goodbye; the coach called check_point first, as he should, and then end_practice with no words. The end was
// taken, but he was told he had been heard by no one, so he called it again, and again, and then said "I've said the
// parting and the coaching in full above", which the website took for his coaching. Now an end that carries the
// coaching is his last message, and the website says what it carries.

const { ending } = useFakeCoach();

const history = [
  { role: "user" as const, content: "Hi, I'm Grace." },
  { role: "assistant" as const, content: "You meet after the service. Here's Tom. <member>An image of Christ honours the incarnation.</member>" },
  { role: "user" as const, content: "Of course, Tom, thanks for talking with me, and say hello to your wife." },
];
const check = { tool: "check_point", input: { point: "Refusing images of Christ denies the incarnation." } };
const CARRIED = "<member>I will, thank you. Go well.</member> Coach here. 'What do you make of the second commandment?' was a good question to ask him.";
const fields = { worked: "x", try_saying: "x", next_topic: "incarnation", next_member: "x" };
const endCarrying = { tool: "end_practice", input: { coaching: CARRIED, ...fields } };
const claim = { say: "I've said the parting and the coaching in full above, and the practice is closed." };

describe("an end with no words that carries the coaching", () => {
  it("icon veneration's first try: the check, then the end with no words, is his last message, and the site says it", async () => {
    const { reply, requests, replies } = await ending([[[check], [endCarrying], [endCarrying], [claim]]], history);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).toContain("Go well.");
    expect(reply.text.match(/a good question to ask him/g)).toHaveLength(1);
    expect(reply.text).not.toContain("in full above");
    expect(replies.filter(([tool]) => tool === "end_practice")).toHaveLength(1);
    expect(replies.some(([, text]) => text.includes("heard nothing"))).toBe(false);
    expect(requests).toBe(1);
  }, 20000);

  it("Islam's second try: the same with the check answered no", async () => {
    const { reply } = await ending([[[check], [endCarrying], [endCarrying], [endCarrying], [claim]]], history, "No");
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text.match(/a good question to ask him/g)).toHaveLength(1);
    expect(reply.text).not.toContain("in full above");
  }, 20000);
});

describe("which end has its coaching said for him", () => {
  const blocks = (...b: object[]) => b as never;
  const check = { type: "tool_use", id: "c1", name: "check_point", input: { point: "p" } };
  const end = { type: "tool_use", id: "e1", name: "end_practice", input: { coaching: "Coach here. Well done.", ...fields } };

  it("the end taken after the check with no coaching of his own before it", () => {
    const state = newEndState();
    followEnding(blocks(check, end, { type: "text", text: "I've said it all above." }), state);
    expect(state.sayFor).toBe("e1");
  });

  it("none, when he coached aloud after the check", () => {
    const state = newEndState();
    followEnding(blocks(check, { type: "text", text: "Coach here. Well done." }, end), state);
    expect(state.sayFor).toBeUndefined();
  });
});
