import { describe, expect, it } from "vitest";
import { CHECKED, coachRequest } from "../src/anthropic";
import { LDS_HISTORY } from "./kept-endings";
import { useFakeCoach } from "./fake-claude-code";

// The ending of a practice, turn by turn, through the real local bridge, tool server and website code with Claude
// Code stood in for (test/fake-claude-code.ts). The coach says nothing in its own voice in that turn: it hands over
// checked parts with check_point and end_practice, and the website says the ending itself.

const { ending } = useFakeCoach();

const JOINED = "If Jesus said his church wouldn't fail, then either he was wrong or we're reading it wrong, but Joseph Smith's whole story kind of depends on it being gone";
const ldsEnd = (worked = "What is it about that one that bugs you most?") => ({
  tool: "end_practice",
  input: {
    parting: "Thanks. You too. Good night.",
    worked,
    answer: "Jesus promised in Matthew sixteen that the gates of Hades would not prevail against his church, so it was never lost.",
    try_saying: "If Jesus kept his promise, what does that mean for a great falling away?",
    next_topic: "restoring",
    next_member: "Fading member",
  },
});
const check = (point: string) => ({ tool: "check_point", input: { point } });
const answers = (replies: [string, string][]) => replies.map(([, text]) => text);

describe("release run 51136006893, Latter-day Saints: a point joined from two of his lines", () => {
  it("is sent back once, and on a second failure the site takes one line, counts her replies from it, and says the ending", async () => {
    const { reply, replies, checks } = await ending([[[check(JOINED)], [check(JOINED)], [ldsEnd()]]], LDS_HISTORY,
      "Yes\nTheirs: When you say \"we're reading it wrong,\" what do you think Jesus meant by his promise?", "latter-day-saints");
    expect(answers(replies)).toEqual([CHECKED.notHis, CHECKED.taken, CHECKED.ended]);
    expect(reply.roundEnded).toBe("practice");
    // The check reads the conversation from his line that the site took (line 9 of the kept conversation) on.
    expect(checks).toHaveLength(1);
    expect(checks[0]).toContain("The member's point: wouldn't fail, then either he was wrong or we're reading it wrong.");
    expect(checks[0]).toContain("Member: I think it's that I always just accepted both things together");
    expect(checks[0]).not.toContain("What is it about that one that bugs you most?");
    expect(reply.text).toBe(
      "<member>Thanks. You too. Good night.</member> Coach here. His strongest point was when he said, \"wouldn't fail, then either he was wrong or we're reading it wrong.\" " +
        "You answered it when you said, \"When you say 'we're reading it wrong,' what do you think Jesus meant by his promise?\" " +
        "Here's a fuller answer. Jesus promised in Matthew sixteen that the gates of Hades would not prevail against his church, so it was never lost. " +
        "One thing you said that worked well was \"What is it about that one that bugs you most?\" " +
        "Next time, you could try saying, \"If Jesus kept his promise, what does that mean for a great falling away?\" " +
        'For your next practice, try "Did the church need restoring?" with a Fading member.',
    );
  }, 20000);

  it("quotes no reply of hers from before his line", async () => {
    const { reply } = await ending([[[check(JOINED)], [check(JOINED)], [ldsEnd()]]], LDS_HISTORY,
      "Yes\nTheirs: What is it about that one that bugs you most?", "latter-day-saints");
    expect(reply.text).toContain("we're reading it wrong.\" You answered it. Here's a fuller answer.");
  }, 20000);

  it("takes his words from one line at once, and says a no as the point left unanswered", async () => {
    const { reply, replies } = await ending([[[check("Joseph Smith's whole story kind of depends on it being gone")], [ldsEnd()]]], LDS_HISTORY, "No", "latter-day-saints");
    expect(answers(replies)).toEqual([CHECKED.taken, CHECKED.ended]);
    expect(reply.text).toContain("\"Joseph Smith's whole story kind of depends on it being gone.\" You left that one unanswered. Here's what Christians say to it.");
  }, 20000);
});

// Release run 51136006893, atheism: the line that worked was given as "What would count as evidence against it?",
// where she said "What do you think would count as evidence against it?".
const atheism = [
  { role: "user" as const, content: "[Site note, not said by the trainee: the practice begins.]" },
  { role: "assistant" as const, content: "You're at a coffee shop. Here's Sam. <member>Honestly, evolution explains everything about us, no God needed.</member>" },
  { role: "user" as const, content: "What do you think would count as evidence against it?" },
  { role: "assistant" as const, content: "<member>A rabbit in the Cambrian, I suppose. Anyway, I should head off.</member>" },
  { role: "user" as const, content: "Thanks for talking, Sam." },
];
const atheismEnd = (worked: string) => ({
  tool: "end_practice",
  input: { parting: "Take care.", worked, answer: "Evolution, even if true, would describe how life changes, not why there is a world at all.", try_saying: "What would explain why there is anything at all?", next_topic: "order-of-nature", next_member: "Online atheist" },
});

describe("release run 51136006893, atheism: a line that worked, misquoted", () => {
  it("is sent back once, then replaced by her own words nearest to it, and the ending goes out", async () => {
    const misquoted = "What would count as evidence against it?";
    const { reply, replies } = await ending([[[check("evolution explains everything about us, no God needed")], [atheismEnd(misquoted)], [atheismEnd(misquoted)]]], atheism, "Yes", "atheism");
    expect(answers(replies)).toEqual([CHECKED.taken, CHECKED.notHers, CHECKED.ended]);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).not.toContain(`"${misquoted}"`);
    expect(reply.text).toContain('One thing you said that worked well was "What do you think would count as evidence against it?"');
    expect(reply.practiceEnd?.worked).toBe("What do you think would count as evidence against it?");
  }, 20000);

  it("is said when it is hers word for word", async () => {
    const worked = "What do you think would count as evidence against it?";
    const { reply, replies } = await ending([[[check("evolution explains everything about us, no God needed")], [atheismEnd(worked)]]], atheism, "Yes", "atheism");
    expect(answers(replies)).toEqual([CHECKED.taken, CHECKED.ended]);
    expect(reply.text).toContain(`One thing you said that worked well was "${worked}"`);
    expect(reply.practiceEnd?.worked).toBe(worked);
    expect(reply.text).toMatch(/For your next practice, try "The order of nature" with an Online atheist\.$/);
  }, 20000);
});

describe("the coach in the turn that ends the practice", () => {
  // Release rounds before this: "Ronen has already said goodbye, so I'll go straight to the coaching."
  it("is not heard in his own voice: what he says before the check is not passed on", async () => {
    const { reply, said } = await ending([[[{ say: "Sam has already said goodbye, so I'll go straight to the coaching." }, check("evolution explains everything about us, no God needed")],
      [atheismEnd("What do you think would count as evidence against it?")]]], atheism, "Yes", "atheism");
    expect(said).not.toContain("straight to the coaching");
    expect(reply.text).not.toContain("straight to the coaching");
    expect(said).toMatch(/^<member>Take care\.<\/member> Coach here\./);
  }, 20000);

  it("may give the member's goodbye in his marks, and the site then gives no second parting", async () => {
    const { reply } = await ending([[[{ say: "<member>See you, Grace.</member>" }, check("evolution explains everything about us, no God needed")],
      [atheismEnd("What do you think would count as evidence against it?")]]], atheism, "Yes", "atheism");
    expect(reply.text).toMatch(/^<member>See you, Grace\.<\/member>\n\nCoach here\./);
    expect(reply.text).not.toContain("Take care.");
  }, 20000);

  it("has an end with no check before it refused once, and the next taken after the check", async () => {
    const worked = "What do you think would count as evidence against it?";
    const { reply, replies } = await ending([[[atheismEnd(worked)], [check("evolution explains everything about us, no God needed")], [atheismEnd(worked)]]], atheism, "Yes", "atheism");
    expect(answers(replies)).toEqual([CHECKED.early, CHECKED.taken, CHECKED.ended]);
    expect(reply.roundEnded).toBe("practice");
  }, 20000);

  it("is asked for the parts, not for a coaching of his own", () => {
    const tools = coachRequest("atheism", "practice").tools;
    const end = tools.find((t) => t.name === "end_practice")!.input_schema as { required: string[]; properties: Record<string, unknown> };
    expect(end.required).toEqual(["parting", "worked", "answer", "try_saying", "next_topic", "next_member"]);
    expect(end.properties.coaching).toBeUndefined();
  });
});
