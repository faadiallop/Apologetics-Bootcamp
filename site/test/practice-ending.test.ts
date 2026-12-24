import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHECKED, coachRequest } from "../src/anthropic";
import { ANSWER_SLOT, LINES_SLOT, answerCheckRequest, fitRequest, makeBridgeCheck } from "../src/point-check";
import { bankClaims } from "../src/practice";
import { filled } from "../local/point-check.mjs";
import { BAD_GOODBYES, LDS_HISTORY } from "./kept-endings";
import { useFakeCoach } from "./fake-claude-code";
import { oneOf, said } from "./wordings";

// The ending of a practice, turn by turn, through the real local bridge, tool server and website code with Claude
// Code stood in for (test/fake-claude-code.ts). The coach says nothing in its own voice in that turn: it hands over
// checked parts with check_point and end_practice, and the website says the ending itself.

const { ending, checkSays, base } = useFakeCoach();

// Issue #522: the second try's search, which the website asks for itself, through the real bridge.
it("finds the answer in a second try through the bridge, asked twice, and finds nothing when the bridge is gone", async () => {
  checkSays("Theirs: he took a human body");
  expect(await makeBridgeCheck(base())("God took a body.", ["Trainee: He is God, and he took a human body."])).toEqual([["he took a human body"], ["he took a human body"]]);
  checkSays("none");
  expect(await makeBridgeCheck(base() + "/")("God took a body.", ["Trainee: I don't know."])).toEqual([[], []]);
  expect(await makeBridgeCheck(base() + "/nowhere", () => {})("God took a body.", ["Trainee: I don't know."])).toEqual([null, null]);
}, 20000);

const { talks } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "point-check-cases.json"), "utf8")) as { talks: Record<string, { lines: string[]; hints?: string[] }> };
/** A kept conversation as the site holds it, from its lines. */
const kept = (talk: string) => {
  const history: { role: "user" | "assistant"; content: string }[] = [{ role: "user", content: "[Site note, not said by the trainee: the practice begins.]" }];
  for (const line of talks[talk].lines) {
    const [, who, text] = line.match(/^(Trainee|Member): ([\s\S]*)$/)!;
    if (who === "Member") history.push({ role: "assistant", content: `<member>${text}</member>` });
    // The hint between a time-out and her next line is the coach's, so it is in no line of the talk's: the one kept
    // with the talk, where there is one.
    else if (history.at(-1)!.role === "user") history.push({ role: "assistant", content: talks[talk].hints?.[0] ?? "Time out. Coach here. Try asking him, \"Why?\"" }, { role: "user", content: text });
    else history.push({ role: "user", content: text });
  }
  return history;
};
const plain = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const JOINED = "If Jesus said his church wouldn't fail, then either he was wrong or we're reading it wrong, but Joseph Smith's whole story kind of depends on it being gone";
const check = (claim: string, row: number, next_words: string, answer: string, try_saying = "What would you say to that?") => ({ tool: "check_point", input: { claim, row, next_words, answer, try_saying } });
const end = (worked: string, next_topic: string, next_member: string) => ({ tool: "end_practice", input: { worked, next_topic, next_member } });
const answer = (reply: string) => ({ tool: "answer_last_words", input: { reply } });
const answers = (replies: [string, string][]) => replies.map(([, text]) => text);

const jonah = check("Jonah went into the fish alive and came out alive, so Jesus must have been alive in the tomb too.", 36,
  "The soldier pierced Jesus' side and John says blood and water came out",
  "The sign Jesus named was the three days and three nights, and he also said he would be killed, and after three days rise again.",
  "Karim, if we take Jesus' word on Jonah, do we take it when he says he'll be killed?");
const karimEnd = end("so why trust your own putting-together of the pieces over what the Gospels plainly say, that he died and rose?", "crucifixion", "Street apologist (dawah)");

// Release run 51090601260, Islam: he opened with the sign of Jonah, and she never came back to it. The coaching that
// day did not say so.
describe("a claim she never answered", () => {
  it("is told as what she left out, with the bank's answer and better words", async () => {
    const { reply, replies, checks } = await ending([[[jonah], [karimEnd]]], kept("karim"), "none", "islam");
    expect(answers(replies)).toEqual([CHECKED.taken, CHECKED.ended]);
    // The bridge asks the check the very question the check's cases ask (test/point-check-live.test.ts).
    const asked = answerCheckRequest(jonah.input.answer, talks.karim.lines).messages[0].content;
    expect(checks).toEqual([asked, asked]);
    expect(checks[0]).toBe(filled(answerCheckRequest(ANSWER_SLOT, [LINES_SLOT]), jonah.input.answer, talks.karim.lines).messages[0].content);
    expect(reply.text).toMatch(new RegExp("^" + said(`<member>${oneOf("goodbye")}</member> Coach here\\.`,
      oneOf("worked", `"You said you trust the Gospels more than Paul, ${karimEnd.input.worked}"`), oneOf("toWorkOn", `"Think of the sign of Jonah: ${jonah.input.claim}"`), oneOf("nextWords", `"${jonah.input.next_words}, which tells me he was already dead."`),
      oneOf("left"), plain(jonah.input.answer), oneOf("trySaying", `"${jonah.input.try_saying}"`), oneOf("next", "Was Jesus crucified?", "a street apologist")).source + "$"));
  }, 20000);
});

// The eight endings of Dec 22, 2026: four praised her for the question the coach's own hint had given her.
describe("a line that worked taken from the coach's hint", () => {
  it("is sent back once, and a line from another turn of hers is praised", async () => {
    const hint = end("Karim, which Gospel actually says Jesus survived the cross and recovered?", "crucifixion", "Academic");
    const { reply, replies } = await ending([[[jonah], [hint], [karimEnd]]], kept("karim"), "none", "islam");
    expect(answers(replies)).toEqual([CHECKED.taken, CHECKED.hints, CHECKED.ended]);
    expect(reply.text).not.toContain("which Gospel actually says");
    expect(reply.practiceEnd?.worked).toContain("so why trust your own putting-together of the pieces");
  }, 20000);
});

// Release run 51136006893, Latter-day Saints, the first try: she had quoted Matthew 28:20 before he spoke of Hades.
describe("a claim whose answer she gave earlier", () => {
  it("is told as an answer to have ready, never as left out", async () => {
    const hades = check("the gates of hell means Hades, the realm of the dead. The church didn't cease to exist, it went on among the dead and came back", 4,
      "You said the authority was never fully gone", "Jesus promised to be with those who teach his commands on earth, always, to the end of the age.");
    const promise = "I believe Jesus promised in Matthew 28:20 to be with his disciples always, to the end of the age";
    const { reply } = await ending([[[hades], [end("what would it take for you to see that promise as already kept?", "church-lost", "Senior missionary")]]], kept("kyle-keys"), `Theirs: ${promise}`, "latter-day-saints");
    expect(reply.text).toMatch(said(oneOf("claim", `"Well, I'd say ${hades.input.claim}, so Hades never held it."`), oneOf("ready"), plain(hades.input.answer)));
    expect(reply.text).not.toMatch(/left out/);
  }, 20000);
});

// Release run 51090601260, Latter-day Saints, the first try: she gave both of the bank's answers.
describe("a claim she met", () => {
  it("is told as an answer to have ready, with no fault, and never that she met it", async () => {
    const lost = check("the church was never destroyed, it was taken from the earth for a time and then brought back", 4, "But Jesus also said he would be with his disciples always",
      "Jesus promised to be with those who teach his commands on earth, always, to the end of the age.");
    const met = "Jesus also said he would be with his disciples always, to the very end of the age, so how does a church taken from the earth for centuries fit with that promise?";
    const { reply } = await ending([[[lost], [end("so how does that fit with a church that was gone for centuries?", "many-churches", "Senior missionary")]]], kept("kyle-reformers"), `Theirs: ${met}`, "latter-day-saints");
    expect(reply.text).toMatch(said(oneOf("claim", `"The way I was taught, the gates of Hades is the realm of the dead, and ${lost.input.claim}."`), oneOf("ready"), plain(lost.input.answer), oneOf("next", "So many churches", "a senior missionary")));
    // She asked nearly these words; telling her to try them next time would not be true (release run 51334558064).
    expect(reply.text).not.toMatch(/left out|You met|You answered|Next time|try something like/);
  }, 20000);
});

// Run 50868082587, Witnesses: his fear of being disfellowshipped came as he left; all she could do was say goodbye.
describe("a claim in his parting words", () => {
  it("is sent back for another, and the ending never faults her for it", async () => {
    const fear = check("I've been taught my whole life that's not for me, and I could be disfellowshipped if I did.", 48, "Of course, Daniel", "When the man born blind was cast out, Jesus went and found him.");
    const { reply, replies } = await ending([[[fear], [end("what do you think that means for you, and for the Memorial?", "memorial", "Elder")]]], kept("daniel"), "none", "jehovahs-witnesses");
    // Blueprint #511, C17: the claim is taken, and with fewer than two of her turns after it she is told nothing of leaving it out.
    expect(answers(replies)).toEqual([CHECKED.taken, CHECKED.ended]);
    expect(reply.text).not.toMatch(/left out/);
    expect(reply.text).toMatch(new RegExp(oneOf("ready")));
    expect(reply.text).toMatch(said("Coach here\\.", oneOf("worked", `"If Jesus says 'you' and means anyone who wants life, what do you think that means for you, and for the Memorial?"`)));
    expect(reply.text).toMatch(new RegExp(oneOf("next", "The Memorial bread and wine", "an elder")));
  }, 20000);
});

describe("release run 51136006893, Latter-day Saints: a point joined from two of his lines", () => {
  it("is sent back once, and the next claim is taken", async () => {
    const one = check("Joseph Smith said the rock was revelation, and it made sense when I was younger.", 3, "It's not wrong to ask, Tyler", "The rock may be revelation, but what Jesus said Hades would not prevail against is his church, built on that rock.");
    const { reply, replies } = await ending([[[check(JOINED, 14, "x", "x")], [one], [end("What is it about that one that bugs you most?", "restoring", "Fading member")]]], LDS_HISTORY, "none", "latter-day-saints");
    expect(answers(replies)).toEqual([CHECKED.notHis, CHECKED.taken, CHECKED.ended]);
    expect(reply.text).toMatch(new RegExp(oneOf("toWorkOn", `"${one.input.claim}"`)));
  }, 20000);
});

// Release run 51136006893, atheism: the line that worked was given as "What would count as evidence against it?",
// where she said "What do you think would count as evidence against it?".
const atheism = [
  { role: "user" as const, content: "[Site note, not said by the trainee: the practice begins.]" },
  { role: "assistant" as const, content: "You're at a coffee shop. Here's Sam. <member>Honestly, evolution explains everything about us, no God needed.</member>" },
  { role: "user" as const, content: "What do you think would count as evidence against it?" },
  { role: "assistant" as const, content: "<member>A rabbit in the Cambrian, I suppose.</member>" },
  { role: "user" as const, content: "And why is there anything at all?" },
  { role: "assistant" as const, content: "<member>No idea. Anyway, I should head off.</member>" },
  { role: "user" as const, content: "Thanks for talking, Sam." },
];
const evolution = check("evolution explains everything about us, no God needed", 8, "What do you think would count as evidence against it?", "Evolution, even if true, would describe how life changes, not why there is a world at all.");
const worked = "What do you think would count as evidence against it?";
const atheismEnd = (line: string) => end(line, "order-of-nature", "Online atheist");

describe("release run 51136006893, atheism: a line that worked, misquoted", () => {
  it("is sent back once, then replaced by her own words nearest to it, and the ending goes out", async () => {
    const misquoted = "What would count as evidence against it?";
    const { reply, replies } = await ending([[[evolution], [atheismEnd(misquoted)], [atheismEnd(misquoted)]]], atheism, "none", "atheism");
    expect(answers(replies)).toEqual([CHECKED.taken, CHECKED.notHers, CHECKED.ended]);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).not.toContain(`"${misquoted}"`);
    expect(reply.text).toMatch(said(oneOf("worked", `"${worked}"`)));
    expect(reply.practiceEnd?.worked).toBe(worked);
  }, 20000);

  it("is said when it is hers word for word", async () => {
    const { reply, replies } = await ending([[[evolution], [atheismEnd(worked)]]], atheism, "none", "atheism");
    expect(answers(replies)).toEqual([CHECKED.taken, CHECKED.ended]);
    expect(reply.text).toMatch(said(oneOf("worked", `"${worked}"`)));
    expect(reply.practiceEnd?.worked).toBe(worked);
    expect(reply.text).toMatch(new RegExp(`${oneOf("next", "The order of nature", "an online atheist")}$`));
  }, 20000);
});

describe("the coach in the turn that ends the practice", () => {
  // Release rounds before this: "Ronen has already said goodbye, so I'll go straight to the coaching."
  it("is not heard in his own voice: what he says before the check is not passed on", async () => {
    const { reply, said } = await ending([[[{ say: "Sam has already said goodbye, so I'll go straight to the coaching." }, evolution], [atheismEnd(worked)]]], atheism, "none", "atheism");
    expect(said).not.toContain("straight to the coaching");
    expect(reply.text).not.toContain("straight to the coaching");
    expect(said).toMatch(new RegExp(`^<member>${oneOf("goodbye")}</member> Coach here\\.`));
  }, 20000);

  // His words in his marks pass as they stream, before the site can know the turn ends (0 of the 44 endings replayed
  // on Dec 22 had any); the website's own goodbye then follows.
  it("may give words of the member's in his marks, and the site then says his goodbye", async () => {
    const { reply } = await ending([[[{ say: "<member>See you, Grace.</member>" }, evolution], [atheismEnd(worked)]]], atheism, "none", "atheism");
    expect(reply.text).toMatch(new RegExp(`^<member>See you, Grace\\.</member>\n\n<member>${oneOf("goodbye")}</member> Coach here\\.`));
  }, 20000);

  it("has an end with no claim before it refused once, and the next taken after it", async () => {
    const { reply, replies } = await ending([[[atheismEnd(worked)], [evolution], [atheismEnd(worked)]]], atheism, "none", "atheism");
    expect(answers(replies)).toEqual([CHECKED.early, CHECKED.taken, CHECKED.ended]);
    expect(reply.roundEnded).toBe("practice");
  }, 20000);

  it("is asked for the parts, not for a coaching of his own", () => {
    const tools = coachRequest("atheism", "practice").tools;
    const end = tools.find((t) => t.name === "end_practice")!.input_schema as { required: string[]; properties: Record<string, unknown> };
    expect(end.required).toEqual(["worked", "next_topic", "next_member"]);
    expect(end.properties.coaching).toBeUndefined();
  });
});

describe("his goodbye, said by the website", () => {
  // The owner, Dec 22, 2026: the website says his goodbye from three plain lines, and the coach gives at most one
  // sentence answering her last words. Each goodbye the coach wrote in the replays is sent back once, then left out.
  it("says none of the goodbyes the coach wrote in the replays", async () => {
    // Her last words make a point here: after a goodbye alone, his is said at once (goodbye-at-once.test.ts).
    const pointed = [...atheism.slice(0, -1), { role: "user" as const, content: "So what would count against it for you?" }];
    for (const g of BAD_GOODBYES) {
      const bad = answer(g.parting.replace(new RegExp(g.member, "g"), "Sam"));
      const { reply, replies } = await ending([[[bad], [bad], [evolution], [atheismEnd(worked)]]], pointed, "none", "atheism");
      expect(answers(replies)).toEqual([CHECKED.notHisToSay, CHECKED.answered, CHECKED.taken, CHECKED.ended]);
      expect(reply.text).toMatch(new RegExp(`^<member>${oneOf("goodbye")}</member> Coach here\\.`));
      for (const w of ["dinner", "cart", "class", "plate", "bus", "afternoon", "Good night", "appreciate", "may God"]) expect(reply.text).not.toContain(w);
    }
  }, 60000);

  it("says his answer to her last words first, when it is only his answer", async () => {
    const { reply, replies } = await ending([[[answer("Fair enough, I'll think about what would count against it")], [evolution], [atheismEnd(worked)]]], atheism, "none", "atheism");
    expect(answers(replies)).toEqual([CHECKED.answered, CHECKED.taken, CHECKED.ended]);
    expect(reply.text).toMatch(new RegExp(`^<member>Fair enough, I'll think about what would count against it\\. ${oneOf("goodbye")}</member> Coach here\\.`));
  }, 20000);
});

// Blueprint #511, T1 (C2): handed over twice, words he did not say are left out of the spoken ending, which goes on.
describe("C2: words the member did not say, handed over twice", () => {
  it("leaves the claim out of the spoken ending, which still goes out", async () => {
    const history = [
      { role: "user" as const, content: "[Site note, not said by the trainee: the practice begins.]" },
      { role: "assistant" as const, content: "<member>Everyone answers for their own deeds, and Allah will forgive the wrong we have done, so nobody needs a sacrifice.</member>" },
      { role: "user" as const, content: "What do you mean by forgiven?" },
      { role: "assistant" as const, content: "<member>I mean God simply forgives the one who repents.</member>" },
      { role: "user" as const, content: "How can you know that you are forgiven?" },
      { role: "assistant" as const, content: "<member>I hope so. I should go.</member>" },
      { role: "user" as const, content: "Goodbye." },
    ];
    const bad = check("Everyone answers for their own deeds, and Allah will forgive the wrong we have done", 58, "What do you mean by forgiven?",
      "You said Allah will forgive in sha' Allah, and John wrote that you may know that you have eternal life.");
    const finish = end("How can you know that you are forgiven?", "crucifixion", "Street apologist (dawah)");
    const { reply, replies } = await ending([[[bad], [bad], [finish]]], history, "none", "islam");
    expect(answers(replies)).toEqual([CHECKED.notSaid, CHECKED.noClaim, CHECKED.ended]);
    expect(reply.text).not.toMatch(/sha' Allah|sacrifice|eternal life/);
    expect(reply.text).toMatch(/^<member>.*<\/member> Coach here\./);
    expect(reply.text).toContain("Was Jesus crucified?");
  }, 20000);
});

// Issue #522: the bridge asks whether the answer is one to his words before it takes the claim.
describe("an answer to another claim than the one he quoted, through the bridge", () => {
  it("goes back once for another, and the ending gives that one", async () => {
    const other = { ...jonah, input: { ...jonah.input, answer: "He was not abandoned. He lays down his life of his own accord." } };
    const { reply, replies, fits, checks, trace } = await ending([[[other], [jonah], [karimEnd]]], kept("karim"), "none", "islam", [other.input.answer]);
    expect(answers(replies)).toEqual([CHECKED.anotherClaims, CHECKED.taken, CHECKED.ended]);
    expect(reply.text).toContain(jonah.input.answer);
    expect(reply.text).not.toContain(other.input.answer);
    // The claim row 36 was written for, less its marks.
    const row = new Map(bankClaims("islam")).get(36)!.replace(/\*/g, "");
    const claim = `Think of the sign of Jonah: ${jonah.input.claim}`, first = [talks.karim.lines[0]];
    const asked = [other, jonah].map((c) => fitRequest(claim, c.input.answer, first, row).messages[0].content);
    expect(row).toContain("The sign of Jonah: Jonah went into the fish alive");
    expect(fits).toEqual([asked[0], asked[0], asked[1], asked[1]]);
    // Both answers are looked for in her lines, each beside its fit check; what was found of the first is dropped.
    expect([other, jonah].map((c) => checks.filter((q) => q.includes(c.input.answer)).length)).toEqual([2, 2]);
    expect(checks).toHaveLength(4);
    expect((trace as { kind: string; said: string }[]).filter((s) => s.kind === "fit").slice(-2).map((s) => s.said)).toEqual(["no | no", "yes | yes"]);
  }, 20000);

  it("is left out the second time, and the ending still goes out", async () => {
    const { reply, replies } = await ending([[[jonah], [jonah], [karimEnd]]], kept("karim"), "none", "islam", [jonah.input.answer]);
    expect(answers(replies)).toEqual([CHECKED.anotherClaims, CHECKED.taken, CHECKED.ended]);
    expect(reply.text).toContain(jonah.input.claim);
    expect(reply.text).not.toContain(jonah.input.answer);
    expect(reply.text).not.toContain(jonah.input.try_saying);
    expect(reply.practiceEnd?.worked).toContain("so why trust your own putting-together of the pieces");
  }, 20000);

  // Claude Code may run the tools of one message side by side; the live site takes them in order.
  it("is judged before a part called beside it", async () => {
    const other = { ...jonah, input: { ...jonah.input, answer: "He was not abandoned. He lays down his life of his own accord." } };
    const beside = <T extends object>(b: T) => ({ ...b, beside: true });
    const claims = await ending([[[beside(other), beside(jonah)], [karimEnd]]], kept("karim"), "none", "islam", [other.input.answer]);
    expect(answers(claims.replies)).toEqual([CHECKED.anotherClaims, CHECKED.taken, CHECKED.ended]);
    expect(claims.reply.text).toContain(jonah.input.answer);
    const end = await ending([[[beside(other), beside(karimEnd)], [jonah], [karimEnd]]], kept("karim"), "none", "islam", [other.input.answer]);
    const [first, second, ...rest] = answers(end.replies);
    expect([first, ...rest]).toEqual([CHECKED.anotherClaims, CHECKED.taken, CHECKED.ended]);
    expect(second).toContain(CHECKED.early);
    expect(end.reply.text).not.toContain(other.input.answer);
  }, 30000);
});
