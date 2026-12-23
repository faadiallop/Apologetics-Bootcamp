import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { TOOLS, coachWith, toolReplies } from "../src/anthropic";
import type { CoachResponse } from "../src/anthropic";

// Release run 51202183594 (Dec 22, 2026), the site round's first try, turn 7: the trainee asked "He's using the laws
// of logic, right?", and the coach called save_progress before saying a word. The site's note said only "Say now what
// he is to hear", and he went on from where he had meant to be: "Whenever you're ready, give me those three in your own
// words", with her question unanswered and the three never set up. The note now quotes her last words and asks for the
// whole reply from its start.

const LAST = "He's using the laws of logic, right? He's saying the argument breaks a rule of reasoning.";
const history = [
  { role: "user" as const, content: "Teach me the foundation." },
  { role: "assistant" as const, content: "The argument is this: to argue against God, he must stand on things only God provides." },
  { role: "user" as const, content: `${LAST}\n\n[Site note, not said by the trainee: today is 2026-12-22.]` },
];

const save = { type: "tool_use", id: "t1", name: "save_progress", input: { stage: "foundation" } };

function scripted(turns: { type: string; [k: string]: unknown }[][]) {
  const sent: Anthropic.MessageParam[][] = [];
  const call = async (messages: Anthropic.MessageParam[], onText: (delta: string) => void): Promise<CoachResponse> => {
    sent.push(structuredClone(messages));
    const content = turns[sent.length - 1] ?? [];
    for (const b of content) if (b.type === "text") onText(String(b.text));
    return { model: "claude-sonnet-5-5", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", content: content as never };
  };
  return { sent, call };
}

describe("a save called before he says a word", () => {
  it("is answered with her last words, so that he starts his reply with his answer to them", async () => {
    const { sent, call } = scripted([[save], [{ type: "text", text: "Yes, the laws of logic. Now give me the three." }]]);
    await coachWith(() => {}, new Set(TOOLS.map((t) => t.name)), undefined, call).coach(history);
    const answered = JSON.stringify(sent[1].at(-1));
    expect(answered).toContain("Start from the beginning of your reply, with your answer to his last words");
    expect(answered).toContain(LAST);
    expect(answered).not.toContain("today is 2026-12-22");
  });

  it("gives every tool that changes nothing he hears the same last words", () => {
    for (const reply of Object.values(toolReplies("Which Injil?"))) expect(reply).toContain('his last words: "Which Injil?"');
  });
});
