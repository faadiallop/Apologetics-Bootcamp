import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { newSession, takeTurn, ROUND_NOT_SAVED } from "../src/engine";
import type { CoachReply } from "../src/engine";
import { SAVE_THE_ROUND, TOOLS, coachWith, makeModels } from "../src/anthropic";
import type { CoachResponse } from "../src/anthropic";

// Run 52613491021 (Dec 29, 2026): the coach coached the round, called end_round and start_round, and saved nothing. The
// one coached round that the live site then held had reached no card either.

type Block = { type: string; [k: string]: unknown };
const text = (t: string): Block => ({ type: "text", text: t });
const tool = (name: string, input: object = {}): Block => ({ type: "tool_use", id: name, name, input });
const COACHING = "Time out. Coach here. Not a pass yet. Ready to run it again?";
const ended = (how = "goal met") => tool("end_round", { how });
const next = tool("start_round", { drill: "gather", member: null });
const card = tool("save_card", { card: "## Peter\n\nNot a pass." });
const result = tool("save_round", { last_round: { drill: "gather", passed: false }, on_topic: null, passages: [], new_objections: [] });
const history = [
  { role: "user" as const, content: "Let's begin." },
  { role: "assistant" as const, content: "<member>I have to go.</member>" },
  { role: "user" as const, content: "Goodbye, Sarah." },
];

async function turn(plays: (Block[] | Error)[], group?: "islam", stop?: string) {
  const sent: Anthropic.MessageParam[][] = [], heard: string[] = [], paid: string[] = [], signals: (AbortSignal | undefined)[] = [], heardBefore: string[] = [];
  const call = async (messages: Anthropic.MessageParam[], onText: (delta: string) => void, _replies: unknown, { signal }: { signal?: AbortSignal }): Promise<CoachResponse> => {
    sent.push(structuredClone(messages));
    signals.push(signal);
    heardBefore.push(heard.join(""));
    const content = plays[sent.length - 1] ?? [];
    if (content instanceof Error) throw content;
    for (const b of content) if (b.type === "text") onText(String(b.text));
    const last = sent.length === plays.length ? stop : undefined;
    return { model: "claude-sonnet-5-5", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: last ?? (content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn"), content: content as never };
  };
  const reply = await coachWith((role) => void paid.push(role), new Set(TOOLS.map((t) => t.name)), group, call).coach(history, (t) => heard.push(t));
  return { reply, sent, paid, signals, heardBefore, heard: heard.join("").trim() };
}

describe("a training round that he coached and saved nothing of", () => {
  it("is asked for once in the same turn, in words alone, after what he said, and paid for", async () => {
    const { reply, sent, paid } = await turn([[text(COACHING), ended(), next], [result, card]]);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual([...history, { role: "assistant", content: COACHING }, { role: "user", content: SAVE_THE_ROUND }]);
    expect(reply.save?.card).toContain("Not a pass.");
    expect(reply.save?.fields.last_round).toMatchObject({ passed: false });
    expect(reply.roundUnsaved).toBe(false);
    expect(paid).toEqual(["coach", "coach"]);
  });

  it("is asked for when he saved the card but not the round's result", async () => {
    const { reply, sent } = await turn([[text(COACHING), ended(), card], [result]]);
    expect(sent).toHaveLength(2);
    expect(reply.save).toMatchObject({ card: "## Peter\n\nNot a pass.", fields: { last_round: { passed: false } } });
  });

  it("lets his last sentence be said before the save, and does not wait for it without end", async () => {
    const { heardBefore, signals } = await turn([[text(COACHING), ended()], [result]]);
    expect(heardBefore[1]).toBe(COACHING + " ");
    expect(signals[0]).toBeUndefined();
    expect(signals[1]).toBeInstanceOf(AbortSignal);
  });

  it("changes nothing he hears, and marks no round by what is called then", async () => {
    const { reply, heard } = await turn([[text(COACHING), ended()], [text("Saved."), card, next]]);
    expect(heard).toBe(COACHING);
    expect(reply.text).toBe(COACHING);
    expect(reply.roundEnded).toBe("goal met");
    expect(reply.roundStarted).toBeUndefined();
  });

  it("is asked for no second time, and the turn stands when the save fails", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const second of [[text("Later.")], new Error("overloaded")]) {
      const { reply, sent } = await turn([[text(COACHING), ended()], second]);
      expect(sent).toHaveLength(2);
      expect(reply.text).toBe(COACHING);
      expect(reply.save).toBeUndefined();
      expect(reply.roundUnsaved).toBe(true);
    }
    expect(String(warned.mock.calls[0]![0])).toContain("round not saved");
    warned.mockRestore();
  });

  it("is told of in his next turn when the save was cut off, though he had saved the card", async () => {
    for (const saved of [[], [card]]) {
      const { reply } = await turn([[text(COACHING), ended(), ...saved], [result]], undefined, "max_tokens");
      expect(reply.save?.fields.last_round).toBeUndefined();
      expect(reply).toMatchObject({ cardCutOff: true, roundUnsaved: true });
    }
  });

  it("is not asked for when his coaching was cut off, never came or failed", async () => {
    expect((await turn([[ended()], [text(COACHING)]], undefined, "max_tokens")).sent).toHaveLength(2);
    expect((await turn([[ended()], []])).sent).toHaveLength(2);
    await expect(turn([[ended()], new Error("overloaded")])).rejects.toThrow("overloaded");
    await expect(turn([[text(COACHING), ended()], new Error("overloaded")])).resolves.toBeTruthy();
  });

  it("ends the live site's request when its time is up, tries it no more, and keeps the turn", async () => {
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(limit.signal);
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const usage = { input_tokens: 1, output_tokens: 1 };
    const events: [string, object][] = [
      ["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, stop_sequence: null, usage } }],
      ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
      ["content_block_delta", { index: 0, delta: { type: "text_delta", text: COACHING } }],
      ["content_block_stop", { index: 0 }],
      ["content_block_start", { index: 1, content_block: { type: "tool_use", id: "t", name: "end_round", input: {} } }],
      ["content_block_delta", { index: 1, delta: { type: "input_json_delta", partial_json: '{"how":"goal met"}' } }],
      ["content_block_stop", { index: 1 }],
      ["message_delta", { delta: { stop_reason: "tool_use", stop_sequence: null }, usage }],
      ["message_stop", {}],
    ];
    let asked = 0;
    vi.stubGlobal("fetch", async (_url: unknown, init: RequestInit) => {
      if (++asked === 1) return new Response(events.map(([type, body]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
      return new Promise<Response>((_, fail) => {
        init.signal!.addEventListener("abort", () => fail(new DOMException("aborted", "AbortError")));
        setTimeout(() => limit.abort(), 10);
      });
    });
    try {
      const reply = await makeModels("a-key", "islam", () => {}).coach(history);
      expect(asked).toBe(2);
      expect(reply).toMatchObject({ text: COACHING, roundUnsaved: true });
    } finally {
      vi.unstubAllGlobals();
      timeout.mockRestore();
      warned.mockRestore();
    }
  });

  it("tells him to save nothing when the coaching is still to come", () => {
    expect(SAVE_THE_ROUND).toContain("If its coaching is still to come, as when you first asked him what he saw in it, save nothing yet.");
  });
});

describe("no other turn is asked again", () => {
  it.each([
    ["the round was saved", [text(COACHING), ended(), result], undefined],
    ["he stopped the round part-way", [text(COACHING), ended("he stopped it")], undefined],
    ["no round ended", [text("Here's Sarah."), next], undefined],
    ["it is a practice", [text(COACHING), ended()], "islam" as const],
    ["he refused what he was sent", [text(COACHING), ended()], undefined, "refusal"],
  ] as [string, Block[], "islam" | undefined, string?][])("%s", async (_when, play, group, stop) => {
    const { sent } = await turn(stop ? [play] : [play, [text("Goodbye.")]], group, stop);
    expect(JSON.stringify(sent)).not.toContain("is not on his card");
  });
});

describe("what the website does with the round", () => {
  const take = async (reply: Partial<CoachReply>) => {
    const session = newSession(null, "2026-12-29");
    session.lines.push({ speaker: "coach", text: "Here's the first member." });
    session.roundStart = 0;
    session.member = 1;
    const kept: unknown[][] = [];
    await takeTurn(session, "Goodbye.", { coach: async () => ({ text: COACHING, ...reply }) }, () => {}, async (...given) => {
      kept.push(given);
      return { card: "", fields: null, problems: [] };
    });
    return { session, kept };
  };
  const save = { fields: { last_round: { passed: true } } };

  it("credits a round to its own member when the next one's start is marked in the same turn", async () => {
    const { session, kept } = await take({ save, endedFirst: "goal met", roundStarted: true, drill: "full_conversation", member: 2 });
    expect(kept).toEqual([[save, "goal met", 1]]);
    expect(session.member).toBe(2);
    // Saved a turn late, beside the next one's start.
    expect((await take({ save, roundStarted: true, drill: "full_conversation", member: 2 })).kept).toEqual([[save, undefined, 1]]);
  });

  it("tells him in his next turn of a round that is still not saved, and only then", async () => {
    expect((await take({ roundEnded: "goal met", roundUnsaved: true })).session.pending).toContain(ROUND_NOT_SAVED);
    expect((await take({ roundEnded: "goal met", save })).session.pending).not.toContain(ROUND_NOT_SAVED);
  });
});

it("notes how the first round ended when he then marks the next one's start", async () => {
  const { reply } = await turn([[text(COACHING), ended(), next, result]]);
  expect(reply).toMatchObject({ endedFirst: "goal met", roundStarted: true });
});
