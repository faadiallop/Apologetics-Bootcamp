import { afterEach, describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { CHECKED, coachRequest, coachWith, makeBridgeModels } from "../src/anthropic";
import type { CoachResponse } from "../src/anthropic";
import { LINES_SLOT, POINT_CHECK_MODEL, POINT_SLOT, conversationLines, makePointCheck, pointCheckRequest, readAnswer } from "../src/point-check";
import { checkPoint, checkPointAnswer } from "../local/point-check.mjs";
import { markPoint } from "../src/ending-parts.mjs";
import { oneOf, said as words } from "./wordings";

// Practice rounds of Dec 21, 2026 (run 50874875467): in four of six failed tries the coaching called a point unanswered
// that the trainee had answered. The coach now hands over the member's strongest point with check_point; a small
// request to Haiku reads the conversation from his line that holds it and answers yes or no, and the website says
// the ending by that answer (src/ending.ts).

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
    expect(asked).not.toContain("Site note");
    expect(asked).not.toContain("cafe");
  });

  // Release run 51136006893 and its replay: shown his whole line, the check took her reply to another claim in it;
  // run 51060881359, twice: let count from an earlier line, it took her question before the point.
  it("is handed one claim, in brackets in his marked line, and counts only her lines after that line", () => {
    const asked = req.messages[0].content;
    expect(asked).toContain('The point is the member\'s words in [brackets], in the line marked "Member (his point in brackets)".');
    // The owner's line (Dec 22): a question that presses on his point counts, even if it does not refute it.
    expect(asked).toContain("Did any of the trainee's lines after the marked line take up this point? A line takes it up when it answers the claim in the brackets or asks a question that presses on it, even briefly or weakly, and even if it does not refute it.");
    expect(asked).toContain("A line that only thanks him or says it is a good question, or that takes up only another claim of his, does not.");
    expect(asked).not.toContain('"His:"');
    // Run 51070823652: "good question about why God would let that happen" was taken for a reply.
    expect(asked).toContain('a line starting "Theirs:"');
    expect(req.system).toContain("Answer yes or no on the first line");
  });

  it("gives her reply with the yes only when it is in one of her lines from his point on", async () => {
    // The client takes fetch when it is made, so each answer gets a check of its own.
    const answer = (text: string) => {
      vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
        model: POINT_CHECK_MODEL, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text }],
      }), { status: 200, headers: { "content-type": "application/json" } }));
      return makePointCheck("sk-ant-not-a-key", () => {}, (why) => { throw new Error(why); })!;
    };
    const lines = conversationLines(history);
    let check = answer("Yes\nTheirs: Which Injil do you mean?");
    expect(await check("The Injil was corrupted by Paul.", lines)).toEqual({ answer: true, reply: "Which Injil do you mean?" });
    check = answer("Yes\nTheirs: Which Injil do you mean?");
    expect(await check("Well, God does not let one soul bear another's burden.", lines.slice(4))).toEqual({ answer: true, reply: null });
    check = answer("Yes\nTheirs: The Gospels were written by Jesus himself");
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

/** A coach that plays one list of blocks each time it is asked, and what it was sent. */
function scripted(turns: Block[][]) {
  const sent: Anthropic.MessageParam[][] = [];
  const call = async (messages: Anthropic.MessageParam[], onText: (delta: string) => void): Promise<CoachResponse> => {
    sent.push(structuredClone(messages));
    const content = turns[sent.length - 1] ?? [];
    for (const b of content) if (b.type === "text") onText(String(b.text));
    return { model: "claude-sonnet-5-5", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", content: content as never };
  };
  return { sent, call };
}

const practiceTools = new Set(coachRequest("islam", "practice").tools.map((t) => t.name));
const check = (point: string, id = "c1") => ({ type: "tool_use", id, name: "check_point", input: { point } });
const end = (id = "e1", worked = "Which Injil do you mean?") => ({ type: "tool_use", id, name: "end_practice", input: {
  parting: "I must get back to work.", worked, answer: "The Gospels and Paul's letters agree on who Jesus is.", try_saying: "Which verse shows Paul changed it?", next_topic: "paul", next_member: "Academic" } });
const resultsOf = (messages: Anthropic.MessageParam[]) => JSON.stringify(messages.at(-1));

/** The site's own turn, with the check answering as given; what it said, the reply, what the coach was sent, and the checks asked. */
async function site(turns: Block[][], answer: Awaited<ReturnType<NonNullable<Parameters<typeof coachWith>[4]>>>) {
  const { sent, call } = scripted(turns);
  const asked: [string, string[]][] = [];
  let said = "";
  const reply = await coachWith(() => {}, practiceTools, "islam", call, async (point, lines) => (asked.push([point, lines]), answer)).coach(history, (t) => (said += t));
  return { said, reply, sent, asked };
}

describe("the website takes the ending's parts and says the ending itself", () => {
  it("asks the check with his words from one line and the whole conversation, that line marked, and says a no as left unanswered", async () => {
    const { said, reply, sent, asked } = await site([[check("God does not let one soul bear another's burden.")], [end()]], false);
    expect(asked).toEqual([["God does not let one soul bear another's burden.", markPoint(conversationLines(history), 4, "God does not let one soul bear another's burden.")]]);
    expect(resultsOf(sent[1])).toContain(JSON.stringify(CHECKED.taken).slice(1, -1));
    expect(sent).toHaveLength(2);
    expect(reply.roundEnded).toBe("practice");
    expect(said).toBe(reply.text);
    expect(said).toMatch(new RegExp(`^<member>I must get back to work\\.</member> Coach here\\. ${oneOf("point", '"God does not let one soul bear another\'s burden."')} ${oneOf("unanswered")} `));
    expect(reply.practiceEnd).toEqual({ worked: "Which Injil do you mean?", try_saying: "Which verse shows Paul changed it?", next_topic: "paul", next_member: "Academic" });
  });

  // Run 51051093906: told only yes, the coach quoted a hint's words as hers. The website quotes only her reply as the
  // check gave it and code confirmed it.
  it("quotes her confirmed reply with a yes, and says a plain yes without one", async () => {
    let { said } = await site([[check("The Injil was corrupted by Paul.")], [end()]], { answer: true, reply: "Which Injil do you mean?" });
    // Here the line that worked is her reply itself, so it is said once.
    expect(said).toMatch(words(oneOf("point", '"The Injil was corrupted by Paul."'), oneOf("answeredWell", '"Which Injil do you mean?"'), oneOf("fuller")));
    expect(said.match(/Which Injil do you mean\?/g)).toHaveLength(1);
    ({ said } = await site([[check("The Injil was corrupted by Paul.")], [end()]], { answer: true, reply: null }));
    expect(said).toMatch(words(oneOf("point", '"The Injil was corrupted by Paul."'), oneOf("answeredPlain"), oneOf("fuller")));
    ({ said } = await site([[check("The Injil was corrupted by Paul.")], [end()]], null));
    expect(said).toMatch(words(oneOf("point", '"The Injil was corrupted by Paul."'), oneOf("christian")));
  });

  // Release run 51044175882: the coach gave the check a line of the trainee's as the member's point.
  it("sends back a point that is not in one line of his, once, then asks no check and names no point when no line of his holds six of its words in a row", async () => {
    const theirs = "Paul's letters came before the Gospels were set down.";
    const { sent, asked, reply } = await site([[check(theirs)], [check(theirs, "c2")], [end()]], false);
    expect(resultsOf(sent[1])).toContain(JSON.stringify(CHECKED.notHis).slice(1, -1));
    expect(asked).toHaveLength(0);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).not.toContain(theirs);
    expect(reply.text).toMatch(new RegExp(oneOf("christianNoPoint")));
  });

  it("refuses an end with no check before it once, and takes the next after the check", async () => {
    const { sent, reply } = await site([[end()], [check("The Injil was corrupted by Paul.")], [end("e2")]], true);
    expect(resultsOf(sent[1])).toContain(JSON.stringify(CHECKED.early).slice(1, -1));
    expect(sent).toHaveLength(3);
    expect(reply.roundEnded).toBe("practice");
  });

  it("sends a line that worked back once when it is not hers word for word, then takes her sentence nearest to it", async () => {
    const { sent, said, reply } = await site([[check("The Injil was corrupted by Paul.")], [end("e1", "Which Gospel?")], [end("e2", "Which Gospel?")]], false);
    expect(resultsOf(sent[2])).toContain(JSON.stringify(CHECKED.notHers).slice(1, -1));
    expect(said).not.toContain("Which Gospel?");
    expect(reply.practiceEnd?.worked).toBe("Which Injil do you mean?");
  });

  // Release rounds before this: "Ronen has already said goodbye, so I'll go straight to the coaching."
  it("passes on none of the coach's own words in the turn that ends the practice", async () => {
    const { said } = await site([[{ type: "text", text: "Hassan has gone, so I'll go straight to the coaching." }, check("The Injil was corrupted by Paul.")], [end()]], false);
    expect(said).not.toContain("straight to the coaching");
    expect(said).toMatch(/^<member>I must get back to work\.<\/member> Coach here\./);
  });

  it("passes on the coach's words in a turn that ends nothing, once the call ends", async () => {
    const hint = "Time out. Coach here. Try asking him, \"Which verse?\" Back to Hassan.";
    const { said, reply } = await site([[{ type: "text", text: hint }]], false);
    expect(said).toBe(hint);
    expect(reply.text).toBe(hint);
  });
});

describe("the bridge is sent what it needs to judge the ending within its run", () => {
  function bridge() {
    const sent: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body));
      const done = { model: "claude-sonnet-5-5", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "end_turn", content: [{ type: "text", text: "Go on." }] };
      return new Response(JSON.stringify({ text: "Go on." }) + "\n" + JSON.stringify({ done }) + "\n");
    });
    return sent;
  }

  it("the check's request with places for the point and the conversation from it, the site's answers and the lines, in practice only", async () => {
    const sent = bridge();
    await makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice").coach(history);
    await makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "training").coach(history);
    expect(sent[0].check).toEqual(pointCheckRequest(POINT_SLOT, [LINES_SLOT]));
    expect(sent[0].checked).toEqual(CHECKED);
    expect(sent[0].checkLines).toEqual(conversationLines(history));
    expect(sent[1].check).toBeNull();
  });

  it("says the ending the bridge took, and does not ask again", async () => {
    const sent: unknown[] = [];
    const ended = { point: "The Injil was corrupted by Paul.", answer: false, reply: null, end: { ...end().input } };
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      sent.push(init.body);
      const content = [check("The Injil was corrupted by Paul."), end()];
      return new Response(JSON.stringify({ done: { model: "m", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "tool_use", content, ended } }) + "\n");
    });
    const reply = await makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice").coach(history);
    expect(sent).toHaveLength(1);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).toMatch(new RegExp(oneOf("unanswered")));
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

  it("puts in the conversation from the point's line, as the site sent it", async () => {
    const calls: { body: { messages: { content: string }[] } }[] = [];
    const fake = async (_url: string, init: { body: string }) => (calls.push({ body: JSON.parse(init.body) }), new Response(JSON.stringify({ content: [{ type: "text", text: "No" }] })));
    const lines = ["Member: Paul corrupted the Injil, I say.", "Trainee: Which Injil?"];
    expect(await checkPoint(pointCheckRequest(POINT_SLOT, [LINES_SLOT]), "Paul corrupted the Injil, I say.", { key: "k", call: fake, lines })).toBe(false);
    expect(calls[0].body.messages[0].content).toContain("The conversation:\nMember: Paul corrupted the Injil, I say.\nTrainee: Which Injil?\n");
    expect(calls[0].body.messages[0].content).not.toContain(LINES_SLOT);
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

  it("on the bridge, gives her reply only when it is in her lines from his point on, and the yes or no alone else", async () => {
    const lines = ["Member: The Injil was corrupted by Paul.", "Trainee: Which Injil do you mean?"];
    const ask = (text: string) => async () => text;
    const request = pointCheckRequest(POINT_SLOT, lines);
    expect(await checkPointAnswer(request, "Paul corrupted it.", { key: "", lines, ask: ask("yes\nTheirs: Which Injil do you mean") }))
      .toEqual({ answer: true, reply: "Which Injil do you mean" });
    expect(await checkPointAnswer(request, "Paul corrupted it.", { key: "", lines, ask: ask("yes\nTheirs: something she never said") }))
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
