import { afterEach, describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { CHECKED, coachRequest, coachWith, makeBridgeModels } from "../src/anthropic";
import type { CoachResponse } from "../src/anthropic";
import { ANSWER_SLOT, LINES_SLOT, POINT_CHECK_MODEL, answerCheckRequest, conversationLines, fitRequest, fitRequests, makeAnswerCheck, makeFitCheck } from "../src/point-check";
import { bankRows, bankClaims } from "../src/practice";
import { askFit, filled, findAnswer } from "../local/point-check.mjs";
import { oneOf, said as words } from "./wordings";

// The answer check (src/point-check.ts): the coach hands over one claim of the member's with check_point, and the
// response bank's answer to it; a small request to Haiku looks for a line of hers that gives that answer, anywhere in
// the conversation; and the website says the ending by where that line stands (src/ending.ts). It replaces a yes or no
// on whether she had answered his point (the owner, Dec 22, 2026: "Build both").

afterEach(() => vi.unstubAllGlobals());

const history = [
  { role: "user" as const, content: "Hi, I'm Grace.\n\n[Site note, not said by the trainee: today is 2026-12-21. This is a practice conversation.]" },
  { role: "assistant" as const, content: "You meet at a cafe. Here's Hassan. <member>The Injil was corrupted by Paul.</member>" },
  { role: "user" as const, content: "Which Injil do you mean?\n\nPaul's letters came before the Gospels were set down." },
  { role: "assistant" as const, content: "<member>Well, God does not let one soul bear another's burden.</member>" },
  { role: "user" as const, content: "What does Paul say that the Gospels don't?" },
  { role: "assistant" as const, content: "<member>That he died for sins. I should get back to work.</member>" },
  { role: "user" as const, content: "Okay, goodbye." },
];
const ANSWER = "Paul preached what the eyewitnesses preached, and he says so himself.";

describe("the answer check is one small request", () => {
  const req = answerCheckRequest(ANSWER, conversationLines(history));

  // Run 50897769001: low effort with thinking, on the conversation, got the most right of the settings tried.
  it("goes to Haiku at low effort, with room for its thinking and a short answer", () => {
    expect(req.model).toBe(POINT_CHECK_MODEL);
    expect(POINT_CHECK_MODEL).toBe("claude-haiku-5-5");
    expect(req.max_tokens).toBe(2048);
    expect("thinking" in req).toBe(false);
    expect(req.output_config).toEqual({ effort: "low" });
  });

  it("holds the answer and the whole conversation's words, the member's and the trainee's in order, without notes or scene", () => {
    const asked = req.messages[0].content;
    expect(req.messages).toHaveLength(1);
    expect(asked).toContain(`The answer: ${ANSWER}\n`);
    expect(asked).toContain([
      "Trainee: Hi, I'm Grace.",
      "Member: The Injil was corrupted by Paul.",
      "Trainee: Which Injil do you mean?",
      "Trainee: Paul's letters came before the Gospels were set down.",
      "Member: Well, God does not let one soul bear another's burden.",
      "Trainee: What does Paul say that the Gospels don't?",
      "Member: That he died for sins. I should get back to work.",
      "Trainee: Okay, goodbye.",
    ].join("\n"));
    expect(asked).not.toContain("Site note");
    expect(asked).not.toContain("cafe");
  });

  // She may have said it before he made his claim (release run 51136006893, Latter-day Saints: Matthew 28:20), and
  // telling her that she left out what she said is the worst fault this coaching can have.
  it("looks anywhere in the conversation, in any words, counts a doubt for her, and asks for her words, not a verdict", () => {
    const asked = req.messages[0].content;
    expect(asked).toContain("Did any of the trainee's lines, anywhere in the conversation, give this answer?");
    expect(asked).toContain("in any words, even without its verse or every detail");
    expect(asked).toContain("when you are unsure whether a line gives it, count it");
    expect(asked).toContain("the member's own lines do not count");
    expect(asked).toContain('write "Theirs:" and then copy that line\'s words that give it, word for word');
    expect(asked).toContain("write only: none");
    expect(asked + req.system).not.toMatch(/yes or no|claim|brackets/i);
  });

  it("gives her lines as the check copied them, [] for none, and null when it could not say", async () => {
    // The client takes fetch when it is made, so each answer gets a check of its own.
    const check = (text: string) => {
      vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
        model: POINT_CHECK_MODEL, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text }],
      }), { status: 200, headers: { "content-type": "application/json" } }));
      return makeAnswerCheck("sk-ant-not-a-key", () => {}, (why) => { throw new Error(why); })!(ANSWER, conversationLines(history));
    };
    // Asked twice, so two finds.
    expect(await check("Theirs: Which Injil do you mean?")).toEqual([["Which Injil do you mean?"], ["Which Injil do you mean?"]]);
    expect(await check("none")).toEqual([[], []]);
    expect(await check("Perhaps.")).toEqual([null, null]);
  });

  // The first try of the check on today's tries (run 50892621616) answered none of 13, and the reason was lost.
  it("says why a check failed, by the API's status and message", async () => {
    const told: string[] = [];
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "bad field" } }), { status: 400, headers: { "content-type": "application/json" } }));
    const check = makeAnswerCheck("sk-ant-not-a-key", () => {}, (why) => told.push(why))!;
    expect(await check("An answer.", ["A line."])).toEqual([null, null]);
    expect(told).toHaveLength(2);
    expect(told[0]).toMatch(/^400: /);
    expect(told[0]).toContain("bad field");
    expect(told[0]).not.toContain("sk-ant");
  });

  it("is not made without a key", () => {
    expect(makeAnswerCheck("", () => {})).toBeUndefined();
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
const PAUL = "The Injil was corrupted by Paul.";
const TRY = "Which thing in Paul's message do the Gospels lack?";
// The coach copies, beside the row, what its member says there, as the site asks.
const ROW_69 = new Map(bankClaims("islam")).get(69)!;
const check = (claim: string, id = "c1", more = {}) => ({ type: "tool_use", id, name: "check_point", input: { claim, row: 69, row_says: ROW_69, next_words: "Which Injil do you mean?", answer: ANSWER, try_saying: TRY, ...more } });
const end = (id = "e1", worked = "Paul's letters came before the Gospels were set down.") => ({ type: "tool_use", id, name: "end_practice", input: {
  worked, next_topic: "paul", next_member: "Academic" } });
const resultsOf = (messages: Anthropic.MessageParam[]) => JSON.stringify(messages.at(-1));
const holds = (text: string) => JSON.stringify(text).slice(1, -1);

/** The site's own turn, with the check finding as given; what it said, the reply, what the coach was sent, and the checks asked. */
async function site(turns: Block[][], found: string[] | null, again = found, talk = history) {
  const { sent, call } = scripted(turns);
  const asked: [string, string[]][] = [];
  let said = "";
  const reply = await coachWith(() => {}, practiceTools, "islam", call, async (answer, lines) => (asked.push([answer, lines]), [found, again])).coach(talk, (t) => (said += t));
  return { said, reply, sent, asked };
}

describe("the website takes the ending's parts and says the ending itself", () => {
  it("asks the check for the coach's answer in the whole conversation, and says what she left out when it finds none", async () => {
    const { said, reply, sent, asked } = await site([[check(PAUL)], [end()]], []);
    expect(asked).toEqual([[ANSWER, conversationLines(history)]]);
    expect(resultsOf(sent[1])).toContain(holds(CHECKED.taken));
    expect(sent).toHaveLength(2);
    expect(reply.roundEnded).toBe("practice");
    expect(said).toBe(reply.text);
    expect(said).toMatch(new RegExp("^" + words(`<member>${oneOf("goodbye")}</member> Coach here\\.`,
      oneOf("worked", '"Paul\'s letters came before the Gospels were set down."'), oneOf("toWorkOn", `"${PAUL}"`), oneOf("nextWords", '"Which Injil do you mean?"'),
      oneOf("left"), ANSWER.replace(/\./g, "\\."), oneOf("trySaying", `"${TRY}"`)).source));
    expect(reply.practiceEnd).toEqual({ worked: "Paul's letters came before the Gospels were set down.", try_saying: TRY, next_topic: "paul", next_member: "Academic" });
  });

  // The two tests of the check (Dec 22, 2026): it credited her with answers she did not give, once and twice over.
  it("says nothing of whether she met it when either asking found a line, and gives her the answer to have ready", async () => {
    const line = ["What does Paul say that the Gospels don't?"];
    for (const again of [[], line]) {
      const { said, reply } = await site([[check(PAUL)], [end()]], line, again);
      expect(said).toMatch(words(oneOf("claim", `"${PAUL}"`), oneOf("ready"), "Paul preached"));
      expect(said).not.toMatch(/left out|You met|You answered|already had|Next time|try something like/);
      // Words to try would tell her to say what she may have said (release run 51334558064).
      expect(reply.practiceEnd?.try_saying).toBe("");
    }
  });

  // Run 51051093906: told only yes, the coach quoted a hint's words as hers. The website quotes only words code finds in her lines.
  it("says nothing of what she left out when the check could not say, or copied words that are not hers", async () => {
    for (const found of [null, ["Paul knew the eyewitnesses himself"]]) {
      const { said } = await site([[check(PAUL)], [end()]], found);
      expect(said).toMatch(words(oneOf("claim", `"${PAUL}"`), oneOf("ready"), "Paul preached"));
      expect(said).not.toMatch(/left out|knew the eyewitnesses/);
    }
  });

  // Release run 51044175882: the coach gave the check a line of the trainee's as the member's point.
  it("sends back a claim that is not in one line of his, once, then asks no check and names no claim", async () => {
    const theirs = "Paul's letters came before the Gospels were set down.";
    const { sent, asked, reply } = await site([[check(theirs)], [check(theirs, "c2")], [end()]], []);
    expect(resultsOf(sent[1])).toContain(holds(CHECKED.notHis));
    expect(resultsOf(sent[2])).toContain(holds(CHECKED.noClaim));
    expect(asked).toHaveLength(0);
    expect(reply.text).toMatch(new RegExp(`Coach here\\. ${oneOf("worked", `"${theirs}"`)} ${oneOf("next", "Did Paul change Jesus' message?", "an academic")}$`));
  });

  it("takes a claim she had too few turns to answer, and sends back a row the bank does not hold", async () => {
    const late = await site([[check("Well, God does not let one soul bear another's burden.", "c1", { next_words: "" })], [check(PAUL, "c2")], [end()]], []);
    // Two turns of hers follow that claim, so it is taken; only his last line comes too late.
    expect(resultsOf(late.sent[1])).toContain(holds(CHECKED.taken));
    const last = await site([[check("That he died for sins. I should get back to work.", "c1", { next_words: "" })], [check(PAUL, "c2")], [end()]], []);
    // Blueprint #511, C17: a claim with too little time after it is taken, and she is told nothing of leaving it out.
    expect(resultsOf(last.sent[1])).toContain(holds(CHECKED.taken));
    const row = await site([[check(PAUL, "c1", { row: 999 })], [check(PAUL, "c2")], [end()]], []);
    expect(resultsOf(row.sent[1])).toContain(holds(CHECKED.noRow));
    expect(row.said).toMatch(new RegExp(oneOf("toWorkOn", `"${PAUL}"`)));
  });

  it("refuses an end with no claim before it once, and takes the next after the check", async () => {
    const { sent, reply } = await site([[end()], [check(PAUL)], [end("e2")]], []);
    expect(resultsOf(sent[1])).toContain(holds(CHECKED.early));
    expect(sent).toHaveLength(3);
    expect(reply.roundEnded).toBe("practice");
  });

  it("sends a line that worked back once when it is not hers word for word, then takes her sentence nearest to it", async () => {
    const { sent, said, reply } = await site([[check(PAUL)], [end("e1", "Which Gospel?")], [end("e2", "Which Gospel?")]], []);
    expect(resultsOf(sent[2])).toContain(holds(CHECKED.notHers));
    expect(said).not.toContain("Which Gospel?");
    expect(reply.practiceEnd?.worked).toBe("Which Injil do you mean?");
  });

  // Release rounds before this: "Ronen has already said goodbye, so I'll go straight to the coaching."
  it("passes on none of the coach's own words in the turn that ends the practice", async () => {
    const { said } = await site([[{ type: "text", text: "Hassan has gone, so I'll go straight to the coaching." }, check(PAUL)], [end()]], []);
    expect(said).not.toContain("straight to the coaching");
    expect(said).toMatch(new RegExp(`^<member>${oneOf("goodbye")}</member> Coach here\\.`));
  });

  it("passes on the coach's words in a turn that ends nothing, once the call ends", async () => {
    const hint = "Time out. Coach here. Try asking him, \"Which verse?\" Back to Hassan.";
    const { said, reply } = await site([[{ type: "text", text: hint }]], [], [], [...history.slice(0, -1), { role: "user" as const, content: "Time out." }]);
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

  it("the check's request with places for the answer and the conversation, the site's answers, the lines and the bank's rows, in practice only", async () => {
    const sent = bridge();
    await makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice").coach(history);
    await makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "training").coach(history);
    expect(sent[0].check).toEqual(answerCheckRequest(ANSWER_SLOT, [LINES_SLOT]));
    expect(sent[0].checked).toEqual(CHECKED);
    expect(sent[0].checkLines).toEqual(conversationLines(history));
    expect(sent[0].rows).toEqual(bankClaims("islam"));
    expect(bankClaims("islam").map(([row]) => row)).toEqual(bankRows("islam"));
    expect(bankRows("islam")).toContain(69);
    expect(sent[1].check).toBeNull();
    expect(sent[1].rows).toEqual([]);
  });

  it("says the ending the bridge took, and does not ask again", async () => {
    const sent: unknown[] = [];
    const claim = { at: 1, quote: PAUL, row: 69, next: "Which Injil do you mean?", answer: ANSWER, trySaying: TRY };
    const ended = { claim, outcome: "left", end: { ...end().input } };
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      sent.push(init.body);
      const content = [check(PAUL), end()];
      return new Response(JSON.stringify({ done: { model: "m", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "tool_use", content, ended } }) + "\n");
    });
    const reply = await makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice").coach(history);
    expect(sent).toHaveLength(1);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).toMatch(new RegExp(oneOf("left")));
  });
});

describe("the local bridge's check", () => {
  const LINES = ["Member: Paul corrupted the Injil, I say.", "Trainee: Which Injil?"];
  const request = answerCheckRequest(ANSWER_SLOT, [LINES_SLOT]);

  // The site through the API builds the question in one step, the bridge and the check's cases in two: they must be the same words.
  it("puts the answer and the conversation in their places, word for word the question the site itself asks", () => {
    expect(filled(request, "It costs $& and $1.", LINES)).toEqual(answerCheckRequest("It costs $& and $1.", LINES));
  });

  it("asks the API with a key", async () => {
    const calls: { url: string; body: unknown; key: string }[] = [];
    const call = async (url: string, init: { body: string; headers: Record<string, string> }) => {
      calls.push({ url, body: JSON.parse(init.body), key: init.headers["x-api-key"] });
      return new Response(JSON.stringify({ content: [{ type: "text", text: "Theirs: Which Injil?" }] }));
    };
    expect(await findAnswer(request, ANSWER, LINES, { key: "k", call })).toEqual([["Which Injil?"], ["Which Injil?"]]);
    const one = { url: "https://api.anthropic.com/v1/messages", body: answerCheckRequest(ANSWER, LINES), key: "k" };
    expect(calls).toEqual([one, one]);
  });

  // Dec 21, 2026: the test key ran out of credit, and the owner asked that tests run on his own Claude usage.
  // Without a key named for the check, it is asked of Claude Code, with the request's model, effort, system and question.
  it("without a key, asks Claude Code the same question on the request's model and effort", async () => {
    const asked: unknown[] = [];
    expect(await findAnswer(request, ANSWER, LINES, { key: "", ask: async (body) => (asked.push(body), "none") })).toEqual([[], []]);
    expect(asked).toEqual([answerCheckRequest(ANSWER, LINES), answerCheckRequest(ANSWER, LINES)]);
  });

  it("finds nothing out, and says why, when the call fails", async () => {
    const told: string[] = [];
    const onError = (why: string) => told.push(why);
    expect(await findAnswer(request, "a", [], { key: "k", call: async () => { throw new Error("down"); }, onError })).toEqual([null, null]);
    expect(await findAnswer(request, "a", [], { key: "", ask: async () => { throw new Error("signed out"); }, onError })).toEqual([null, null]);
    expect(await findAnswer(request, "a", [], {
      key: "k", onError,
      call: async () => new Response(JSON.stringify({ error: { message: "Your credit balance is too low" } }), { status: 400 }),
    })).toEqual([null, null]);
    expect(told).toEqual(["down", "down", "signed out", "signed out", "400: Your credit balance is too low", "400: Your credit balance is too low"]);
  });
});

describe("the site's answers to the ending's parts", () => {
  it("have a reply for every verdict on a claim or an end", async () => {
    const { CLAIM_REPLIES, END_REPLIES } = await import("../src/ending-parts.mjs");
    for (const name of [...Object.values(CLAIM_REPLIES), ...Object.values(END_REPLIES)]) expect(CHECKED[name as keyof typeof CHECKED], name).toMatch(/\S/);
  });
});

// Issue #522: whether the coach's answer is one to the words he quoted (src/ending-parts.mjs, judgeFit).
describe("the fit check", () => {
  const CLAIM = "It still does not change that he slept like any other man.", HOUR = "Ask why it names the Son above the angels.", ROW = "Jesus didn't know the hour of the end.";
  const LINES = ["Trainee: What do they mean by Son of God?", `Member: ${CLAIM}`];
  const answersWith = (text: string, seen: { system: string; messages: { content: string }[] }[] = []) =>
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      seen.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ model: POINT_CHECK_MODEL, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text }] }), { status: 200, headers: { "content-type": "application/json" } });
    });

  it("asks a small request with his words, the lines they stand in and the answer, and counts a doubt for the answer", () => {
    const { model, output_config, messages: [{ content }] } = fitRequest(CLAIM, HOUR, LINES);
    expect(model).toBe("claude-haiku-5-5");
    expect(output_config).toEqual({ effort: "low" });
    for (const part of [LINES.join("\n"), `The member's words: ${CLAIM}`, `The coach's answer: ${HOUR}`, "Do not judge whether the answer is true or strong", "When you are unsure, count it as an answer to his words", '"Replies: yes" or "Replies: no"'])
      expect(content).toContain(part);
    expect(content).not.toContain("written for this claim");
  });

  // Run 51502472445: asked only whether the answer took up his words, the check reasoned the fault of issue #522 into a link.
  it("compares his words with the claim the answer was written for, when it is a bank row's", () => {
    const { content } = fitRequest(CLAIM, HOUR, LINES, ROW).messages[0];
    for (const part of [LINES.join("\n"), `The member's words: ${CLAIM}`, `The coach's answer: ${HOUR}`, `written for this claim of another member's: ${ROW}`, "Do the member's words make that same claim",
      "though it is on the same subject or leads to the same conclusion", "do not look for a link between them", "When you are unsure, say yes", '"Replies: yes" or "Replies: no"']) expect(content).toContain(part);
    expect(content).not.toContain("that isn't what I said");
  });

  it("is asked twice through the API, and each asking counts as what it cost", async () => {
    const seen: { messages: { content: string }[] }[] = [];
    let recorded = 0;
    answersWith("Replies: no", seen as never);
    expect(await makeFitCheck("sk-ant-not-a-key", () => recorded++)!(CLAIM, HOUR, LINES, ROW)).toEqual([false, false]);
    expect(seen.map((s) => s.messages)).toEqual([fitRequest(CLAIM, HOUR, LINES, ROW).messages, fitRequest(CLAIM, HOUR, LINES, ROW).messages]);
    expect(recorded).toBe(2);
    vi.unstubAllGlobals();
  });

  it("is not made without a key", () => expect(makeFitCheck(" ", () => {})).toBeUndefined());

  it("asks the same question through the bridge, and could not say when the call fails", async () => {
    const asked: unknown[] = [], told: string[] = [];
    const { row, own } = fitRequests();
    const ask = async (body: unknown) => (asked.push(body), "Replies: yes");
    expect(await askFit(row, CLAIM, HOUR, LINES, ROW, { key: "", ask })).toEqual([true, true]);
    expect(await askFit(own, CLAIM, HOUR, LINES, "", { key: "", ask })).toEqual([true, true]);
    const [ofRow, ofOwn] = [fitRequest(CLAIM, HOUR, LINES, ROW), fitRequest(CLAIM, HOUR, LINES)];
    expect(asked).toEqual([ofRow, ofRow, ofOwn, ofOwn]);
    expect(await askFit(row, CLAIM, HOUR, LINES, ROW, { key: "", ask: async () => { throw new Error("signed out"); }, onError: (why) => told.push(why) })).toEqual([null, null]);
    expect(told).toEqual(["signed out", "signed out"]);
  });

  it("tells the coach all that a new answer needs", () => {
    for (const part of ["another claim", "its member's words copied word for word", "its answer", "own_answer", "rests_on", "new words to try"]) expect(CHECKED.anotherClaims).toContain(part);
  });

  it("sends the coach back once for another answer, and then the ending goes out with none and nothing to try", async () => {
    const asked: unknown[] = [];
    const go = async (turns: Block[][], says: (boolean | null)[]) => {
      const { sent, call } = scripted(turns);
      let searched = 0;
      const reply = await coachWith(() => {}, practiceTools, "islam", call, async () => (searched++, [[], []]), false, async (...a) => (asked.push(a), says)).coach(history, () => {});
      return { sent, reply, searched };
    };
    const lines = conversationLines(history);
    const twice = await go([[check(PAUL)], [check(PAUL, "c2")], [end()]], [false, false]);
    expect(resultsOf(twice.sent[1])).toContain(holds(CHECKED.anotherClaims));
    expect(resultsOf(twice.sent[2])).toContain(holds(CHECKED.taken));
    expect(twice.reply.text).toContain(PAUL);
    expect(twice.reply.text).not.toContain(ANSWER);
    expect(twice.reply.text).not.toContain(TRY);
    expect(twice.reply.practiceEnd?.again).toBeUndefined();
    // Each answer is looked for in her lines while its fit is asked, and what was found of one that goes back is dropped.
    expect(twice.searched).toBe(2);
    const [quote, answer, given, row] = asked[0] as [string, string, string[], string];
    // The claim is the bank row's, less its marks (src/ending-parts.mjs, rowClaim).
    expect(row).toBe(new Map(bankClaims("islam")).get(check(PAUL).input.row as number)!.replace(/\*/g, ""));
    expect([quote.includes(PAUL), answer]).toEqual([true, ANSWER]);
    expect(given.at(-1)).toBe(lines.find((l) => l.startsWith("Member: ") && l.includes(PAUL)));
    const fits = await go([[check(PAUL)], [end()]], [true, true]);
    expect(resultsOf(fits.sent[1])).toContain(holds(CHECKED.taken));
    expect(fits.reply.text).toContain(ANSWER);
    expect(fits.searched).toBe(1);
  });

  it("says nothing of leaving out an answer that a claim taken before had, when the last one goes out with none", async () => {
    const { call } = scripted([[check(PAUL)], [check(PAUL, "c2")], [check(PAUL, "c3")], [end()]]);
    const says = [[true, true], [false, false], [false, false]];
    const reply = await coachWith(() => {}, practiceTools, "islam", call, async () => [[], []], false, async () => says.shift()!).coach(history, () => {});
    expect(reply.text).toContain(PAUL);
    expect(reply.text).not.toMatch(/left out/);
    expect(reply.text).not.toContain(ANSWER);
  });

  it("leaves the end its step when every part goes back once", async () => {
    const early: Block[] = [end()];
    const { sent, call } = scripted([[{ type: "tool_use", id: "a", name: "answer_last_words", input: { reply: "Thanks, goodbye." } }],
      [{ type: "tool_use", id: "b", name: "answer_last_words", input: { reply: "I would ask what the Injil says." } }], early, [check("words he never said in any line")], [check(PAUL)], [check(PAUL, "c2")], [end()]]);
    const reply = await coachWith(() => {}, practiceTools, "islam", call, async () => [[], []], false, async () => [false, false]).coach(history, () => {});
    expect(sent).toHaveLength(7);
    expect(reply.practiceEnd?.next_topic).toBe("paul");
  });
});
