import { afterEach, describe, expect, it, vi } from "vitest";
import { CHECKED, coachWords, earlyEnds, makeBridgeModels, newEndState } from "../src/anthropic";
import { POINT_CHECK_MODEL, POINT_SLOT, conversationLines, makePointCheck, pointCheckRequest, readAnswer } from "../src/point-check";
import { checkPoint, checkPointAnswer } from "../local/point-check.mjs";
import { REPLY_SLOT } from "../src/point-reply.mjs";

// Practice rounds of Dec 21, 2026 (run 50874875467): in four of six failed tries the coaching called a point unanswered
// that the trainee had answered. The coach now chooses the member's strongest point and calls check_point; a small
// request to Haiku reads the conversation and answers yes or no, and the coaching goes by that answer.

afterEach(() => vi.unstubAllGlobals());

const history = [
  { role: "user" as const, content: "Hi, I'm Grace.\n\n[Site note, not said by the trainee: today is 2026-12-21. This is a practice conversation.]" },
  { role: "assistant" as const, content: "You meet at a cafe. Here's Hassan. <member>The Injil was corrupted by Paul.</member>" },
  { role: "user" as const, content: "Which Injil do you mean?\n\nPaul's letters came before the Gospels were set down." },
  { role: "assistant" as const, content: "<member>Well, God does not let one soul bear another's burden.</member>" },
  { role: "user" as const, content: "Okay, goodbye." },
];

describe("the point check is one small request", () => {
  const req = pointCheckRequest("No bearer of burdens bears another's burden.", conversationLines(history));

  // Run 50897769001: low effort with thinking, on the conversation, got the most right of the settings tried.
  it("goes to Haiku at low effort, with room for its thinking and a short answer", () => {
    expect(req.model).toBe(POINT_CHECK_MODEL);
    expect(POINT_CHECK_MODEL).toBe("claude-haiku-5-5");
    expect(req.max_tokens).toBe(2048);
    expect("thinking" in req).toBe(false);
    expect(req.output_config).toEqual({ effort: "low" });
  });

  // Run 50896626321: with the trainee's lines alone, the check could not tell whether a line came before or after
  // the member made his point, and said yes to one Grace had only quoted before he spoke.
  it("holds the point and the conversation's words, the member's and the trainee's in order, without notes or scene", () => {
    const asked = req.messages[0].content;
    expect(req.messages).toHaveLength(1);
    expect(asked).toContain("The member's point: No bearer of burdens bears another's burden.");
    expect(asked).toContain([
      "Trainee: Hi, I'm Grace.",
      "Member: The Injil was corrupted by Paul.",
      "Trainee: Which Injil do you mean?",
      "Trainee: Paul's letters came before the Gospels were set down.",
      "Member: Well, God does not let one soul bear another's burden.",
      "Trainee: Okay, goodbye.",
    ].join("\n"));
    expect(asked).toContain("A line that came before he made it does not count.");
    expect(asked).not.toContain("Site note");
    expect(asked).not.toContain("cafe");
  });

  // Run 51051093906, Islam: the point given in his later words, her reply between the two times he made it.
  it("counts from the first time he made the same claim, and asks for his first line and her reply after a yes", () => {
    const asked = req.messages[0].content;
    expect(asked).toContain("count from the first line where he made this same claim, not a different claim that is only like it");
    expect(asked).toContain('one starting "His:"');
    // Run 51070823652: "good question about why God would let that happen" was taken for a reply.
    expect(asked).toContain('A line that only thanks him or acknowledges the point ("good question", "I hear you"), without saying anything to it, is not a reply');
    expect(asked).toContain("a brief or weak answer, or a question that presses the point, is.");
    expect(asked).toContain("even briefly or weakly");
    expect(asked).toContain('one starting "Theirs:"');
    expect(req.system).toContain("Answer yes or no on the first line");
  });

  it("gives her reply with the yes only when it is in one of her lines after his point", async () => {
    // The client takes fetch when it is made, so each answer gets a check of its own.
    const answer = (text: string) => {
      vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
        model: POINT_CHECK_MODEL, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text }],
      }), { status: 200, headers: { "content-type": "application/json" } }));
      return makePointCheck("sk-ant-not-a-key", () => {}, (why) => { throw new Error(why); })!;
    };
    const lines = conversationLines(history);
    let check = answer("Yes\nHis: The Injil was corrupted by Paul\nTheirs: Which Injil do you mean?");
    expect(await check("The Injil was corrupted by Paul.", lines)).toEqual({ answer: true, reply: "Which Injil do you mean?" });
    check = answer("Yes\nHis: The Injil was corrupted by Paul\nTheirs: The Gospels were written by Jesus himself");
    expect(await check("The Injil was corrupted by Paul.", lines)).toEqual({ answer: true, reply: null });
    check = answer("Yes");
    expect(await check("The Injil was corrupted by Paul.", lines)).toEqual({ answer: true, reply: null });
    check = answer("No");
    expect(await check("The Injil was corrupted by Paul.", lines)).toEqual({ answer: false, reply: null });
  });

  it("reads yes, no, or neither from the first word", () => {
    expect(readAnswer([{ type: "text", text: "Yes." }])).toBe(true);
    expect(readAnswer([{ type: "text", text: "no" }])).toBe(false);
    expect(readAnswer([{ type: "text", text: "Maybe" }])).toBeNull();
    expect(readAnswer([])).toBeNull();
  });

  // The first try of the check on today's tries (run 50892621616) answered none of 13, and the reason was lost.
  it("says why a check failed, by the API's status and message", async () => {
    const told: string[] = [];
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "bad field" } }), { status: 400, headers: { "content-type": "application/json" } }));
    const check = makePointCheck("sk-ant-not-a-key", () => {}, (why) => told.push(why))!;
    expect(await check("A point.", ["A line."])).toBeNull();
    expect(told).toHaveLength(1);
    expect(told[0]).toMatch(/^400: /);
    expect(told[0]).toContain("bad field");
    expect(told[0]).not.toContain("sk-ant");
  });

  it("is not made without a key, so the coach then judges it himself", () => {
    expect(makePointCheck("", () => {})).toBeUndefined();
  });
});

type Block = { type: string; [k: string]: unknown };
function bridgeAnswering(turns: Block[][]) {
  const sent: { messages: { role: string; content: unknown }[]; check: unknown }[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body));
    const content = turns[sent.length - 1];
    const text = content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const done = { model: "claude-sonnet-5-5", usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", content };
    return new Response((text ? JSON.stringify({ text }) + "\n" : "") + JSON.stringify({ done }) + "\n");
  });
  return sent;
}

const check = (point: string) => ({ type: "tool_use", id: "c1", name: "check_point", input: { point } });
const end = { type: "tool_use", id: "e1", name: "end_practice", input: { worked: "Which Injil do you mean?", try_saying: "x", next_topic: "paul", next_member: "Academic" } };

describe("the coach settles the point before he speaks, and coaches by the check's answer", () => {
  it("asks the check with the point and their lines, then hands its answer back before the coaching", async () => {
    const sent = bridgeAnswering([[check("No bearer of burdens bears another's burden.")], [{ type: "text", text: "Coach here." }, end]]);
    const asked: [string, string[]][] = [];
    const models = makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice", async (point, lines) => {
      asked.push([point, lines]);
      return false;
    });
    await models.coach(history);
    expect(asked).toEqual([["No bearer of burdens bears another's burden.", conversationLines(history)]]);
    expect(sent).toHaveLength(2);
    expect(JSON.stringify(sent[1].messages.at(-1))).toContain(JSON.stringify(CHECKED.no).slice(1, -1));
  });

  // Release run 51044175882: the coach gave the check a line of the trainee's as the member's point.
  it("does not ask the check about a line of theirs, and tells the coach to give his point", async () => {
    const theirs = "Paul's letters came before the Gospels were set down.";
    expect(theirs.split(/\s+/).length).toBeGreaterThanOrEqual(6);
    const sent = bridgeAnswering([[check(theirs)], [{ type: "text", text: "Coach here." }, end]]);
    let calls = 0;
    const models = makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice", async () => (calls++, true));
    await models.coach(history);
    expect(calls).toBe(0);
    expect(JSON.stringify(sent[1].messages.at(-1))).toContain(JSON.stringify(CHECKED.theirs).slice(1, -1));
  });

  // Run 51051093906: the coach quoted a hint's words as hers, and claimed a second point answered.
  it("hands the coach her confirmed reply with the yes, and keeps the yes to that point alone", async () => {
    const sent = bridgeAnswering([[check("The Injil was corrupted by Paul.")], [{ type: "text", text: "Coach here." }, end]]);
    const models = makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice", async () => ({ answer: true, reply: "Which Injil do you mean?" }));
    await models.coach(history);
    const result = JSON.stringify(sent[1].messages.at(-1));
    expect(result).toContain(JSON.stringify(CHECKED.yesWith("Which Injil do you mean?")).slice(1, -1));
    expect(CHECKED.yesWith("x")).toContain("The yes is for this point alone");
    expect(CHECKED.yes).toContain("The yes is for this point alone");
  });

  it("gives the plain yes when the check found no reply of hers it could confirm", async () => {
    const sent = bridgeAnswering([[check("The Injil was corrupted by Paul.")], [{ type: "text", text: "Coach here." }, end]]);
    const models = makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice", async () => ({ answer: true, reply: null }));
    await models.coach(history);
    expect(JSON.stringify(sent[1].messages.at(-1))).toContain(JSON.stringify(CHECKED.yes).slice(1, -1));
  });

  it("sends the bridge the yes with a place for her reply", async () => {
    const sent = bridgeAnswering([[{ type: "text", text: "Coach here." }]]) as unknown as { replies: Record<string, string> }[];
    await makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice").coach(history);
    expect(sent[0].replies.check_point_yes_with).toBe(CHECKED.yesWith(REPLY_SLOT));
  });

  it("sends the bridge their lines and the reply for a line of theirs", async () => {
    const sent = bridgeAnswering([[{ type: "text", text: "Coach here." }]]) as unknown as { replies: Record<string, string>; checkLines: string[] }[];
    await makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice").coach(history);
    expect(sent[0].replies.check_point_theirs).toBe(CHECKED.theirs);
    expect(sent[0].checkLines).toEqual(conversationLines(history));
  });

  it("does not ask again when the run already reached its end (the local bridge answered the check within it)", async () => {
    const sent = bridgeAnswering([[check("A point."), { type: "text", text: "Coach here." }, end]]);
    let calls = 0;
    const models = makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice", async () => (calls++, true));
    await models.coach(history);
    expect(calls).toBe(0);
    expect(sent).toHaveLength(1);
  });

  it("sends the bridge the check's request, with a place for the point, in practice only", async () => {
    const sent = bridgeAnswering([[{ type: "text", text: "Go on." }], [{ type: "text", text: "Go on." }]]);
    await makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice").coach(history);
    await makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "training").coach(history);
    expect(sent[0].check).toEqual(pointCheckRequest(POINT_SLOT, conversationLines(history)));
    expect(sent[1].check).toBeNull();
  });
});

// Practice rounds of Dec 21, 2026 (run 50901233975): in all four failed tries the coach gave the member's parting, then
// called check_point and end_practice together, and the website ended the conversation before any coaching.
describe("an end called beside the check, before the coaching, is refused", () => {
  it("answers the check, refuses the end, and asks again until the coaching is said and the end comes after it", async () => {
    const sent = bridgeAnswering([
      [{ type: "text", text: "<member>I must go.</member>" }, check("A point."), end],
      [{ type: "text", text: "Coach here. You answered it." }, { ...end, id: "e2" }],
    ]);
    const models = makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice", async () => true);
    const reply = await models.coach(history);
    expect(sent).toHaveLength(2);
    const results = JSON.stringify(sent[1].messages.at(-1));
    expect(results).toContain(JSON.stringify(CHECKED.yes).slice(1, -1));
    expect(results).toContain(JSON.stringify(CHECKED.early).slice(1, -1));
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).toContain("Coach here.");
  });

  it("does not end the conversation on the early end alone", async () => {
    bridgeAnswering([[check("A point."), end], [{ type: "text", text: "Still nothing." }], [{ type: "text", text: "x" }], [{ type: "text", text: "y" }]]);
    const reply = await makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice", async () => false).coach(history);
    expect(reply.roundEnded).toBeUndefined();
  });

  // Run 50917307188: the coach coached, then called the check again beside each end, and every end was refused, so it
  // gave the coaching three or four times and told the trainee the site had not registered it.
  it("counts only the first check, and refuses one end at most", async () => {
    const sent = bridgeAnswering([
      [{ type: "text", text: "<member>I must go.</member>" }, check("A point."), end],
      [{ type: "text", text: "Coach here. You answered it." }, { ...check("A point."), id: "c2" }, { ...end, id: "e2" }],
    ]);
    const reply = await makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice", async () => true).coach(history);
    expect(sent).toHaveLength(2);
    expect(reply.roundEnded).toBe("practice");
    const blocks = (...b: object[]) => b as never;
    expect([...earlyEnds(blocks(check("p"), end, { ...check("p"), id: "c2" }, { ...end, id: "e2" }))]).toEqual(["e1"]);
    expect([...earlyEnds(blocks({ type: "text", text: "Coaching." }, check("p"), end))]).toEqual(["e1"]);
    const state = newEndState();
    expect([...earlyEnds(blocks(check("p"), end), state)]).toEqual(["e1"]);
    expect([...earlyEnds(blocks({ ...check("p"), id: "c2" }, { ...end, id: "e2" }), state)]).toEqual([]);
  });

  // The one rule: the first end of a turn is refused unless the check came and then the coach's own words, outside the
  // member's marks. Run 50922215963: the coach gave the goodbye and ended with no check and no coaching.
  it("asks again after an end with no check, until the check, the coaching and the end come", async () => {
    const sent = bridgeAnswering([
      [{ type: "text", text: "<member>I must go.</member>" }, end],
      [check("A point.")],
      [{ type: "text", text: "Coach here. You answered it." }, { ...end, id: "e2" }],
    ]);
    const reply = await makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice", async () => true).coach(history);
    expect(sent).toHaveLength(3);
    expect(JSON.stringify(sent[1].messages.at(-1))).toContain(JSON.stringify(CHECKED.early).slice(1, -1));
    expect(reply.roundEnded).toBe("practice");
  });

  it("takes the first end only after the check and then the coach's own words", () => {
    const blocks = (...b: object[]) => b as never;
    const text = (t: string) => ({ type: "text", text: t });
    expect([...earlyEnds(blocks(check("p"), end))]).toEqual(["e1"]);
    expect([...earlyEnds(blocks(check("p"), text("Coach here. Well done."), end))]).toEqual([]);
    expect([...earlyEnds(blocks(check("p"), text("<member>Goodbye, my friend.</member>"), end))]).toEqual(["e1"]);
    expect([...earlyEnds(blocks(check("p"), text("<member>Goodbye.</member> Coach here. Well done."), end))]).toEqual([]);
    expect([...earlyEnds(blocks(text("<member>Goodbye.</member>"), end))]).toEqual(["e1"]);
    expect([...earlyEnds(blocks(text("Coach here. Well done."), end))]).toEqual(["e1"]);
    expect(coachWords("<member>Bye, bye.</member>  ")).toBe(false);
    expect(coachWords("<member>Bye.</member> Coach here.")).toBe(true);
  });
});

describe("the local bridge's check", () => {
  it("puts the point in its place and reads the answer", async () => {
    const calls: { url: string; body: { messages: { content: string }[] }; key: string }[] = [];
    const fake = async (url: string, init: { body: string; headers: Record<string, string> }) => {
      calls.push({ url, body: JSON.parse(init.body), key: init.headers["x-api-key"] });
      return new Response(JSON.stringify({ content: [{ type: "text", text: "Yes" }] }));
    };
    const answer = await checkPoint(pointCheckRequest(POINT_SLOT, ["Which Injil?"]), "Paul corrupted it.", { key: "k", call: fake });
    expect(answer).toBe(true);
    expect(calls[0].url).toBe("https://api.anthropic.com/v1/messages");
    expect(calls[0].key).toBe("k");
    expect(calls[0].body.messages[0].content).toContain("The member's point: Paul corrupted it.");
    expect(calls[0].body.messages[0].content).not.toContain(POINT_SLOT);
  });

  // Dec 21, 2026: the test key ran out of credit, and the owner asked that tests run on his own Claude usage.
  // Without a key named for the check, it is asked of Claude Code, with the request's model, effort, system and question.
  it("without a key, asks Claude Code the same question on the request's model and effort", async () => {
    const asked: { model: string; system: string; output_config?: { effort?: string }; messages: { content: string }[] }[] = [];
    const answer = await checkPoint(pointCheckRequest(POINT_SLOT, ["Which Injil?"]), "Paul corrupted it.", {
      key: "", ask: async (body) => (asked.push(body), "No."),
    });
    expect(answer).toBe(false);
    expect(asked[0].model).toBe("claude-haiku-5-5");
    expect(asked[0].output_config?.effort).toBe("low");
    expect(asked[0].system).toBe(pointCheckRequest(POINT_SLOT, []).system);
    expect(asked[0].messages[0].content).toContain("The member's point: Paul corrupted it.");
  });

  it("on the bridge, gives her reply only when it is in her lines after his point, and the yes or no alone else", async () => {
    const lines = ["Member: The Injil was corrupted by Paul.", "Trainee: Which Injil do you mean?"];
    const ask = (text: string) => async () => text;
    const request = pointCheckRequest(POINT_SLOT, lines);
    expect(await checkPointAnswer(request, "Paul corrupted it.", { key: "", lines, ask: ask("yes\nHis: The Injil was corrupted by Paul\nTheirs: Which Injil do you mean") }))
      .toEqual({ answer: true, reply: "Which Injil do you mean" });
    expect(await checkPointAnswer(request, "Paul corrupted it.", { key: "", lines, ask: ask("yes\nHis: The Injil was corrupted by Paul\nTheirs: something she never said") }))
      .toEqual({ answer: true, reply: null });
    expect(await checkPointAnswer(request, "Paul corrupted it.", { key: "", lines, ask: ask("yes, she asked which Injil") }))
      .toEqual({ answer: true, reply: null });
    expect(await checkPoint(request, "Paul corrupted it.", { key: "", lines, ask: ask("no") })).toBe(false);
  });

  it("answers nothing, and says why, when the call fails", async () => {
    const told: string[] = [];
    const onError = (why: string) => told.push(why);
    expect(await checkPoint(pointCheckRequest(POINT_SLOT, []), "p", { key: "k", call: async () => { throw new Error("down"); }, onError })).toBeNull();
    expect(await checkPoint(pointCheckRequest(POINT_SLOT, []), "p", { key: "", ask: async () => { throw new Error("signed out"); }, onError })).toBeNull();
    expect(await checkPoint(pointCheckRequest(POINT_SLOT, []), "p", {
      key: "k", onError,
      call: async () => new Response(JSON.stringify({ error: { message: "Your credit balance is too low" } }), { status: 400 }),
    })).toBeNull();
    expect(told).toEqual(["down", "signed out", "400: Your credit balance is too low"]);
  });
});
