import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { SAVE_THE_ROUND, TOOLS, coachWith } from "../src/anthropic";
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
const history = [
  { role: "user" as const, content: "Let's begin." },
  { role: "assistant" as const, content: "<member>I have to go.</member>" },
  { role: "user" as const, content: "Goodbye, Sarah." },
];

async function turn(plays: (Block[] | Error)[], group?: "islam", stop?: string) {
  const sent: Anthropic.MessageParam[][] = [], heard: string[] = [], paid: string[] = [];
  const call = async (messages: Anthropic.MessageParam[], onText: (delta: string) => void): Promise<CoachResponse> => {
    sent.push(structuredClone(messages));
    const content = plays[sent.length - 1] ?? [];
    if (content instanceof Error) throw content;
    for (const b of content) if (b.type === "text") onText(String(b.text));
    const last = sent.length === plays.length ? stop : undefined;
    return { model: "claude-sonnet-5-5", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: last ?? (content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn"), content: content as never };
  };
  const reply = await coachWith((role) => void paid.push(role), new Set(TOOLS.map((t) => t.name)), group, call).coach(history, (t) => heard.push(t));
  return { reply, sent, paid, heard: heard.join("").trim() };
}

describe("a training round that he coached and saved nothing of", () => {
  it("is asked for once in the same turn, in words alone, after what he said, and paid for", async () => {
    const { reply, sent, paid } = await turn([[text(COACHING), ended(), next], [card]]);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual([...history, { role: "assistant", content: COACHING }, { role: "user", content: SAVE_THE_ROUND }]);
    expect(reply.save?.card).toContain("Not a pass.");
    expect(paid).toEqual(["coach", "coach"]);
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
    }
    expect(String(warned.mock.calls[0]![0])).toContain("round not saved");
    warned.mockRestore();
  });

  it("is told of in his next turn when the save was cut off", async () => {
    const { reply } = await turn([[text(COACHING), ended()], [card]], undefined, "max_tokens");
    expect(reply.save).toBeUndefined();
    expect(reply.cardCutOff).toBe(true);
  });

  it("tells him to save nothing when the coaching is still to come", () => {
    expect(SAVE_THE_ROUND).toContain("If its coaching is still to come, as when you first asked him what he saw in it, save nothing yet.");
  });
});

describe("no other turn is asked again", () => {
  it.each([
    ["the round was saved", [text(COACHING), ended(), card], undefined],
    ["he stopped the round part-way", [text(COACHING), ended("he stopped it")], undefined],
    ["no round ended", [text("Here's Sarah."), next], undefined],
    ["it is a practice", [text(COACHING), ended()], "islam" as const],
  ])("%s", async (_when, play, group) => {
    const { sent } = await turn([play, [text("Goodbye.")]], group);
    expect(JSON.stringify(sent)).not.toContain("is not on his card");
  });
});
