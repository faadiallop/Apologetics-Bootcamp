import { describe, expect, it } from "vitest";
import { CHECKED } from "../src/anthropic";
import { useFakeCoach } from "./fake-claude-code";
import { oneOf } from "./wordings";

// The end of a practice conversation replayed through the real local bridge, tool server and website code, with only
// Claude Code stood in for, in the orders the coach used in the practice rounds of Dec 21, 2026:
//
// - the check alone, then the parting and coaching, then the end (the rounds that passed, run 50901233975);
// - the parting, then the check and the end together (the rounds that failed there);
// - the goodbye and the end with no check at all (run 50922215963, Islam and icon veneration);
// - the coaching before the check, then the check and the end together.
//
// Each order once had a fix of its own. Now the website says the ending from the parts, the coach's own words in that
// turn are not heard, and only an end with no check before it is refused, once: each order ends with the ending said once.

const { ending } = useFakeCoach();

const history = [
  { role: "user" as const, content: "Hi, I'm Grace." },
  { role: "assistant" as const, content: "You meet at a cafe. Here's Omar. <member>Paul changed the message that Jesus brought.</member>" },
  { role: "user" as const, content: "Which message do you mean?" },
  { role: "assistant" as const, content: "<member>That Jesus is a prophet, and no more.</member>" },
  { role: "user" as const, content: "Did the ones who walked with him say that? Thanks for talking, goodbye." },
];

const parting = { say: "<member>I must go, my friend.</member>" };
const coaching = { say: " Coach here. You asked which message he meant; that was good." };
const check = { tool: "check_point", input: { claim: "Paul changed the message that Jesus brought.", row: 69, next_words: "Which message do you mean?", answer: "Paul preached what the eyewitnesses preached.", try_saying: "x" } };
const end = { tool: "end_practice", input: { worked: "Which message do you mean?", next_topic: "paul", next_member: "Academic" } };

async function once(plays: object[][]) {
  const got = await ending([plays as never], history);
  expect(got.reply.roundEnded).toBe("practice");
  expect(got.reply.text.match(/Coach here\./g)).toHaveLength(1);
  expect(got.reply.text).not.toContain("that was good");
  // The member's run, and the coach's.
  expect(got.requests).toBe(2);
  return got;
}

describe("the end of a practice conversation, in the orders the coach used", () => {
  it("the check alone, then a parting, his own coaching and the end: the website's goodbye is said, and nothing of his own", async () => {
    const { reply, replies } = await once([[check], [parting, coaching, end]]);
    expect(replies.map(([, text]) => text)).toEqual([CHECKED.taken, CHECKED.ended]);
    expect(reply.text).toMatch(new RegExp(`^<member>${oneOf("goodbye")}</member> Coach here\\.`));
  }, 20000);

  // His words in his marks pass as they stream, before the site can know the turn ends; the website then says its own
  // goodbye.
  it("the parting, then the check and the end together: both are taken, and his words stay", async () => {
    const { reply, replies } = await once([[parting, check, end], [coaching, end]]);
    expect(replies.map(([, text]) => text)).toEqual([CHECKED.taken, CHECKED.ended]);
    expect(reply.text).toMatch(new RegExp(`^<member>I must go, my friend\\.</member>\n\n<member>${oneOf("goodbye")}</member> Coach here\\.`));
  }, 20000);

  it("the goodbye and the end with no check: the end is refused once, and taken after the check", async () => {
    const { replies } = await once([[parting, end], [check], [coaching, end]]);
    expect(replies.map(([, text]) => text)).toEqual([CHECKED.early, CHECKED.taken, CHECKED.ended]);
  }, 20000);

  it("the coaching before the check, then the check and the end together: the coaching is not heard", async () => {
    const { replies } = await once([[parting, coaching, check, end], [coaching, end]]);
    expect(replies.map(([, text]) => text)).toEqual([CHECKED.taken, CHECKED.ended]);
  }, 20000);
});
