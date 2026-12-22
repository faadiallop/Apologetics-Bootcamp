import { describe, expect, it } from "vitest";
import { CHECKED, coachRequest } from "../src/anthropic";
import { BAD_GOODBYES, LDS_HISTORY, SHEMA_HISTORY } from "./kept-endings";
import { useFakeCoach } from "./fake-claude-code";
import { oneOf, said } from "./wordings";

// The ending of a practice, turn by turn, through the real local bridge, tool server and website code with Claude
// Code stood in for (test/fake-claude-code.ts). The coach says nothing in its own voice in that turn: it hands over
// checked parts with check_point and end_practice, and the website says the ending itself.

const { ending } = useFakeCoach();

const JOINED = "If Jesus said his church wouldn't fail, then either he was wrong or we're reading it wrong, but Joseph Smith's whole story kind of depends on it being gone";
const ldsEnd = (worked = "What is it about that one that bugs you most?") => ({
  tool: "end_practice",
  input: {
    reply_to_them: "",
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
    // The check reads the conversation with his line that the site took (line 9 of the kept conversation) marked.
    expect(checks).toHaveLength(1);
    expect(checks[0]).toContain("The member's point: wouldn't fail, then either he was wrong or we're reading it wrong.");
    expect(checks[0]).toContain("Member (his point in brackets): I think it's that I always just accepted both things together");
    expect(checks[0]).toContain("If he said it [wouldn't fail, then either he was wrong or we're reading it wrong.]");
    expect(reply.text).toMatch(new RegExp("^" + said(
      `<member>${oneOf("goodbye")}</member> Coach here\\.`,
      oneOf("point", "\"wouldn't fail, then either he was wrong or we're reading it wrong.\""),
      oneOf("answered", "\"When you say 'we're reading it wrong,' what do you think Jesus meant by his promise?\""),
      oneOf("fuller"), "Jesus promised in Matthew sixteen that the gates of Hades would not prevail against his church, so it was never lost\\.",
      oneOf("worked", "\"What is it about that one that bugs you most?\""),
      oneOf("trySaying", "\"If Jesus kept his promise, what does that mean for a great falling away?\""),
      oneOf("next", "Did the church need restoring?", "a Fading member"),
    ).source + "$"));
  }, 20000);

  it("quotes no reply of hers from before his line", async () => {
    const { reply } = await ending([[[check(JOINED)], [check(JOINED)], [ldsEnd()]]], LDS_HISTORY,
      "Yes\nTheirs: What is it about that one that bugs you most?", "latter-day-saints");
    expect(reply.text).toMatch(said("we're reading it wrong\\.\"", oneOf("answeredPlain"), oneOf("fuller")));
  }, 20000);

  it("takes his words from one line at once, and says a no as the point left unanswered", async () => {
    const { reply, replies } = await ending([[[check("Joseph Smith's whole story kind of depends on it being gone")], [ldsEnd()]]], LDS_HISTORY, "No", "latter-day-saints");
    expect(answers(replies)).toEqual([CHECKED.taken, CHECKED.ended]);
    expect(reply.text).toMatch(said(oneOf("point", "\"Joseph Smith's whole story kind of depends on it being gone.\""), oneOf("unanswered"), oneOf("christian")));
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
  input: { reply_to_them: "", worked, answer: "Evolution, even if true, would describe how life changes, not why there is a world at all.", try_saying: "What would explain why there is anything at all?", next_topic: "order-of-nature", next_member: "Online atheist" },
});

describe("release run 51136006893, atheism: a line that worked, misquoted", () => {
  it("is sent back once, then replaced by her own words nearest to it, and the ending goes out", async () => {
    const misquoted = "What would count as evidence against it?";
    const { reply, replies } = await ending([[[check("evolution explains everything about us, no God needed")], [atheismEnd(misquoted)], [atheismEnd(misquoted)]]], atheism, "Yes", "atheism");
    expect(answers(replies)).toEqual([CHECKED.taken, CHECKED.notHers, CHECKED.ended]);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).not.toContain(`"${misquoted}"`);
    expect(reply.text).toMatch(said(oneOf("worked", '"What do you think would count as evidence against it?"')));
    expect(reply.practiceEnd?.worked).toBe("What do you think would count as evidence against it?");
  }, 20000);

  it("is said when it is hers word for word", async () => {
    const worked = "What do you think would count as evidence against it?";
    const { reply, replies } = await ending([[[check("evolution explains everything about us, no God needed")], [atheismEnd(worked)]]], atheism, "Yes", "atheism");
    expect(answers(replies)).toEqual([CHECKED.taken, CHECKED.ended]);
    expect(reply.text).toMatch(said(oneOf("worked", `"${worked}"`)));
    expect(reply.practiceEnd?.worked).toBe(worked);
    expect(reply.text).toMatch(new RegExp(`${oneOf("next", "The order of nature", "an Online atheist")}$`));
  }, 20000);
});

describe("the coach in the turn that ends the practice", () => {
  // Release rounds before this: "Ronen has already said goodbye, so I'll go straight to the coaching."
  it("is not heard in his own voice: what he says before the check is not passed on", async () => {
    const { reply, said } = await ending([[[{ say: "Sam has already said goodbye, so I'll go straight to the coaching." }, check("evolution explains everything about us, no God needed")],
      [atheismEnd("What do you think would count as evidence against it?")]]], atheism, "Yes", "atheism");
    expect(said).not.toContain("straight to the coaching");
    expect(reply.text).not.toContain("straight to the coaching");
    expect(said).toMatch(new RegExp(`^<member>${oneOf("goodbye")}</member> Coach here\\.`));
  }, 20000);

  // His words in his marks pass as they stream, before the site can know the turn ends (0 of the 44 endings replayed
  // on Dec 22 had any); the website's own goodbye then follows.
  it("may give words of the member's in his marks, and the site then says his goodbye", async () => {
    const { reply } = await ending([[[{ say: "<member>See you, Grace.</member>" }, check("evolution explains everything about us, no God needed")],
      [atheismEnd("What do you think would count as evidence against it?")]]], atheism, "Yes", "atheism");
    expect(reply.text).toMatch(new RegExp(`^<member>See you, Grace\\.</member>\n\n<member>${oneOf("goodbye")}</member> Coach here\\.`));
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
    expect(end.required).toEqual(["reply_to_them", "worked", "answer", "try_saying", "next_topic", "next_member"]);
    expect(end.properties.coaching).toBeUndefined();
  });
});

// Run 51060881359, Jewish people, the first try, and its replay of Dec 22: the check copied an earlier line of his as
// where the point started, and her question before the point was quoted as her answer to it.
describe("run 51060881359, Jewish people: her question before his point", () => {
  const history = [...SHEMA_HISTORY];
  const shemaEnd = {
    tool: "end_practice",
    input: { reply_to_them: "", worked: "How many times does that verse name the LORD, and how do you understand it?",
      answer: "Christians do not believe in three gods: Father, Son and Spirit are one God, and the Tanakh shows the LORD acting from the LORD.",
      try_saying: "Is one God speaking with himself in Genesis nineteen?", next_topic: "isaiah-53", next_member: "Orthodox outreach" },
  };
  const before = "I agree with Maimonides that God isn't made of parts or pieces, and I don't believe he is.";

  it("is never quoted as her answer, whatever line of his the check names", async () => {
    const { reply } = await ending([[[check("Father is a someone, Son is a someone, Spirit is a someone.")], [shemaEnd]]], history,
      `Yes\nHis: Well, it rules out parts. God isn't made of pieces, he isn't divided, he isn't a committee.\nTheirs: ${before}`, "jewish-people");
    expect(reply.text).not.toContain(before);
    expect(reply.text).toMatch(new RegExp(`${oneOf("answeredPlain")} ${oneOf("fuller")}`));
  }, 20000);
});

describe("his goodbye, said by the website", () => {
  // The owner, Dec 22, 2026: the website says his goodbye from three plain lines, and the coach gives at most one
  // sentence answering her last words. Each goodbye the coach wrote in the replays is sent back once, then left out.
  it("says none of the goodbyes the coach wrote in the replays", async () => {
    for (const g of BAD_GOODBYES) {
      const bad = atheismEnd("What do you think would count as evidence against it?");
      bad.input = { ...bad.input, reply_to_them: g.parting.replace(new RegExp(g.member, "g"), "Sam") };
      const { reply, replies } = await ending([[[check("evolution explains everything about us, no God needed")], [bad], [bad]]], atheism, "Yes", "atheism");
      expect(answers(replies)).toEqual([CHECKED.taken, CHECKED.notHisToSay, CHECKED.ended]);
      expect(reply.text).toMatch(new RegExp(`^<member>${oneOf("goodbye")}</member> Coach here\\.`));
      for (const w of ["dinner", "cart", "class", "plate", "bus", "afternoon", "Good night", "appreciate", "may God"]) expect(reply.text).not.toContain(w);
    }
  }, 60000);

  it("says his answer to her last words first, when it is only his answer", async () => {
    const answered = atheismEnd("What do you think would count as evidence against it?");
    answered.input = { ...answered.input, reply_to_them: "Fair enough, I'll think about what would count against it" };
    const { reply, replies } = await ending([[[check("evolution explains everything about us, no God needed")], [answered]]], atheism, "Yes", "atheism");
    expect(answers(replies)).toEqual([CHECKED.taken, CHECKED.ended]);
    expect(reply.text).toMatch(new RegExp(`^<member>Fair enough, I'll think about what would count against it\\. ${oneOf("goodbye")}</member> Coach here\\.`));
  }, 20000);
});
