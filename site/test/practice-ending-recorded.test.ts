import { describe, expect, it } from "vitest";
import { coachRequest, coachingToSay, followEnding, newEndState } from "../src/anthropic";
import { useFakeCoach } from "./fake-claude-code";

// The end of a practice as the bridge's record showed it in the practice rounds of Dec 21, 2026 (run 50929761888,
// Islam, both tries), replayed through the real bridge, tool server and website code with Claude Code stood in for.
// Both times the coach gave the member's parting, then called check_point, and after its answer called end_practice
// with no words; the end was refused, and he called it again (once after a second check) with no words, so the
// practice closed with no coaching. The end now carries the coaching, and the website says it when he did not.

const { ending } = useFakeCoach();

const history = [
  { role: "user" as const, content: "Hi, I'm Grace." },
  { role: "assistant" as const, content: "You meet at a cafe. Here's Omar. <member>He was never crucified.</member>" },
  { role: "user" as const, content: "That's fair, Omar, and thanks for thinking it through with me." },
];
const parting = { say: "<member>Yeah, it seems beneath him. I should get back to my desk, though. Thanks for being straight with me.</member>" };
const check = { tool: "check_point", input: { point: "God would not let his great prophet die shamed on a cross." } };
const COACHING = "Coach here. 'How would it feel to know for sure that God had forgiven you?' opened him up. His strongest point was that God would not let his prophet die shamed, and you did answer it.";
const fields = { worked: "How would it feel to know for sure?", try_saying: "x", next_topic: "crucifixion", next_member: "Academic" };
const endCarrying = { tool: "end_practice", input: { coaching: COACHING, ...fields } };

describe("the end of a practice in the orders the record showed", () => {
  it("try one: the parting and the check, then the end with no words, carrying the coaching", async () => {
    const { reply, requests, replies } = await ending([[[parting, check], [endCarrying], [check], [endCarrying]]], history);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text).toContain("Thanks for being straight with me.");
    expect(reply.text.match(/opened him up/g)).toHaveLength(1);
    expect(reply.text.indexOf("Coach here.")).toBeGreaterThan(reply.text.indexOf("straight with me"));
    expect(replies.map(([tool]) => tool)).toEqual(["check_point", "end_practice"]);
    expect(replies.some(([, text]) => text.includes("Not yet"))).toBe(false);
    expect(requests).toBe(1);
  }, 20000);

  it("try two: the same, with the end called twice after the check", async () => {
    const { reply, replies } = await ending([[[parting, check], [endCarrying], [endCarrying]]], history, "No");
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text.match(/opened him up/g)).toHaveLength(1);
    expect(replies.filter(([tool]) => tool === "end_practice")).toHaveLength(1);
  }, 20000);

  it("coaching he said himself after the check is not said again", async () => {
    const { reply } = await ending([[[check], [parting, { say: " " + COACHING }, endCarrying]]], history);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text.match(/opened him up/g)).toHaveLength(1);
  }, 20000);

  // Until Dec 22, 2026 such an end was refused once, so the check came first; with the refusal taken out it is taken,
  // and the coaching it carries goes unchecked.
  it("an end that carries the coaching with no check is taken, and the coaching it carries is said", async () => {
    const { reply, replies } = await ending([[[parting, endCarrying], [check], [endCarrying]]], history);
    expect(replies).toEqual([["end_practice", "Noted."]]);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text.match(/opened him up/g)).toHaveLength(1);
  }, 20000);
});

describe("the coaching that end_practice carries", () => {
  it("is asked for by the tool", () => {
    const tool = coachRequest("islam", "practice").tools.find((t) => t.name === "end_practice")!;
    const schema = tool.input_schema as { required: string[]; properties: Record<string, unknown> };
    expect(schema.required).toContain("coaching");
    expect(schema.properties.coaching).toBeTruthy();
  });

  it("counts only when it has words of the coach's own", () => {
    expect(coachingToSay({ coaching: "Coach here. Well done." })).toBe("Coach here. Well done.");
    expect(coachingToSay({ coaching: "<member>Goodbye.</member>" })).toBe("");
    expect(coachingToSay({ coaching: "  " })).toBe("");
    expect(coachingToSay({})).toBe("");
  });

  it("is said for him after the check, with no words between, and an end that carries none has none said", () => {
    const content = [
      { type: "tool_use", id: "c", name: "check_point", input: { point: "x" } },
      { type: "tool_use", id: "e", name: "end_practice", input: { coaching: "Coach here. Well done.", ...fields } },
    ] as Parameters<typeof followEnding>[0];
    const state = newEndState();
    followEnding(content, state);
    expect(state.sayFor).toBe("e");
    const without = content.map((b) => (b.type === "tool_use" && b.name === "end_practice" ? { ...b, input: fields } : b)) as typeof content;
    const none = newEndState();
    followEnding(without, none);
    expect(none.sayFor).toBeUndefined();
  });
});
