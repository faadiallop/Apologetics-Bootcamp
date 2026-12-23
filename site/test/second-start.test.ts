import type Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TOOLS, coachWith, makeBridgeModels, practiceTools } from "../src/anthropic";
import type { CoachResponse } from "../src/anthropic";
import { PRACTICE_START, newPracticeSession, newSession, resumeTurn, takeTurn } from "../src/engine";
import type { Models, Session } from "../src/engine";
import { PRACTICE_TOPICS } from "../src/practice";

const SCENE = "You're at a stall in the market. Here's Omar. <member>Your book was changed.</member>";
const ANSWER = "<member>My teacher told me so.</member>";
const NEXT_WORDS = "Who told you that?";
const START_MARKED = "Do not mark its start again";

type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: object };
const says = (text: string): Block => ({ type: "text", text });
const calls = (name: string, input: object = {}): Block => ({ type: "tool_use", id: "t1", name, input });
const start = calls("start_practice");
const startRound = calls("start_round", { drill: "gather", member: null });

type Step = Block[] | ((toolAnswer: string) => Block[]);

function standInCoach(steps: Step[], tools: Anthropic.Tool[], group?: "islam") {
  const sent: Anthropic.MessageParam[][] = [];
  const models = coachWith(() => {}, new Set(tools.map((t) => t.name)), group, async (messages, onText): Promise<CoachResponse> => {
    const step = steps[sent.length];
    sent.push(structuredClone(messages));
    const content = typeof step === "function" ? step(JSON.stringify(messages.at(-1))) : step;
    for (const b of content) if (b.type === "text") onText(b.text);
    return { model: "claude-sonnet-5-5", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", content: content as never };
  });
  return { models, sent, last: (call: number) => JSON.stringify(sent[call].at(-1)) };
}

const practiceCoach = (...steps: Step[]) => standInCoach(steps, practiceTools("islam"), "islam");
const trainingCoach = (...steps: Step[]) => standInCoach(steps, TOOLS);

const doesAsTold = (toolAnswer: string) => [says(toolAnswer.includes("Set the scene and give") ? SCENE : ANSWER)];

const practice = () => newPracticeSession("2026-12-23", PRACTICE_TOPICS.islam[0], "Academic");
const begin = (session: Session, models: Models) => takeTurn(session, PRACTICE_START, models);

describe("a practice's start marked again after its opening", () => {
  it("has the member answer the trainee's first words, and never sets the scene again", async () => {
    const session = practice();
    const { models, last } = practiceCoach([says(SCENE), start], [start], doesAsTold);
    await begin(session, models);
    expect((await takeTurn(session, NEXT_WORDS, models)).reply).toBe(ANSWER);
    expect(last(2)).toContain("already under way");
    expect(last(2)).toContain(NEXT_WORDS);
  });

  it("has him answer them too when the opening was never marked", async () => {
    const session = practice();
    const { models } = practiceCoach([says(SCENE)], [start], doesAsTold);
    await begin(session, models);
    expect((await takeTurn(session, NEXT_WORDS, models)).reply).toBe(ANSWER);
  });

  it("is told so through the local bridge as well", async () => {
    const replies: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      replies.push(JSON.parse(init.body).replies.start_practice);
      const done = { model: "claude-sonnet-5-5", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "tool_use", content: [says(SCENE), start] };
      return new Response(JSON.stringify({ text: SCENE }) + "\n" + JSON.stringify({ done }) + "\n");
    });
    const session = practice();
    const models = makeBridgeModels("http://bridge.test", "s1", "islam", () => {}, "practice");
    await begin(session, models);
    await takeTurn(session, NEXT_WORDS, models);
    expect(replies[0]).toContain("Set the scene and give the member's first line now");
    expect(replies[1]).not.toContain("Set the scene");
    expect(replies[1]).toContain("already under way");
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("a practice's start marked in its opening", () => {
  it("still asks for the scene and the first line when nothing has been said", async () => {
    const session = practice();
    const { models } = practiceCoach([start], doesAsTold);
    expect((await begin(session, models)).reply).toBe(SCENE);
  });

  it("asks for them again after an opening in which nothing was ever said", async () => {
    const session = practice();
    const silent = Array.from({ length: 6 }, () => [start]);
    const { models, last } = practiceCoach(...silent, [start], doesAsTold);
    await begin(session, models);
    expect((await takeTurn(session, "Hello?", models)).reply).toBe(SCENE);
    expect(last(6)).not.toContain(START_MARKED);
  });
});

describe("what the coach is told when the trainee first speaks", () => {
  it("is that the start is marked, once, with the trainee's first words", async () => {
    const session = practice();
    const { models, sent, last } = practiceCoach([says(SCENE), start], [says(ANSWER)], [says(ANSWER)]);
    await begin(session, models);
    await takeTurn(session, NEXT_WORDS, models);
    await takeTurn(session, "And who told him?", models);
    expect(last(0)).not.toContain(START_MARKED);
    expect(last(1)).toContain(START_MARKED);
    expect(last(2)).not.toContain(START_MARKED);
    expect(JSON.stringify(sent[2])).toContain(START_MARKED);
  });
});

describe("a training round's start marked before a word is said", () => {
  const cases: [string, Step[], string[]][] = [
    ["while the round runs", [[says(SCENE), startRound]], ["Ready."]],
    ["when the round's opening was never marked", [[says(SCENE)]], ["Ready."]],
    ["when the round before was never marked as ended", [[says(SCENE), startRound], [says("Coach here. That's a pass.")]], ["Ready.", "Thanks for your time."]],
    ["when no round has begun", [], []],
  ];
  it.each(cases)("is answered for a round begun and for a new one, %s", async (_when, before, lines) => {
    const session = newSession(null, "2026-12-23");
    const { models, last } = trainingCoach(...before, [startRound], [says(ANSWER)]);
    for (const line of lines) await takeTurn(session, line, models);
    await takeTurn(session, NEXT_WORDS, models);
    const told = last(before.length + 1);
    expect(told).toContain("If you are beginning a practice conversation, give its setup and the member's first line now");
    expect(told).toContain("If you have already said them for the one you are in, do not say them again");
    expect(told).toContain(NEXT_WORDS);
  });

  it("needs no second mark once marked, as his first words after it say", async () => {
    const session = newSession(null, "2026-12-23");
    const { models, last } = trainingCoach([says(SCENE), startRound], [says(ANSWER)]);
    await takeTurn(session, "Ready.", models);
    await takeTurn(session, NEXT_WORDS, models);
    expect(last(1)).toContain(START_MARKED);
  });

  it("needs a new mark when he comes back to a session left just after an opening", async () => {
    const session = newSession(null, "2026-12-23");
    const { models, last } = trainingCoach([says(SCENE), startRound], [says(SCENE), startRound]);
    await takeTurn(session, "Ready.", models);
    await takeTurn(session, resumeTurn(session), models);
    expect(last(1)).not.toContain(START_MARKED);
  });
});
