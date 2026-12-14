import { describe, expect, it } from "vitest";
import { newSession, takeTurn } from "../src/engine";
import type { CoachReply, Models } from "../src/engine";
import type { ChatMessage } from "../src/round";

function fakeCoach(replies: CoachReply[]) {
  const requests: ChatMessage[][] = [];
  const models: Models = {
    async coach(messages) {
      requests.push(JSON.parse(JSON.stringify(messages)));
      const reply = replies.shift();
      if (!reply) throw new Error("unexpected call to the coach");
      return reply;
    },
  };
  return { models, requests };
}

describe("notes for the coach folded into the trainee's line", () => {
  it("C1: the next request begins with every message of the one before, notes included", async () => {
    const session = newSession(null, "2026-12-14");
    const { models, requests } = fakeCoach([
      { text: "Saved.", save: { card: "Next: step 2.", fields: { stage: 1 } } },
      { text: "Good. On to step 2." },
      { text: "Ask him for his reasons." },
    ]);

    await takeTurn(session, "Save my card.", models);
    expect(session.pending?.length).toBeGreaterThan(0);

    await takeTurn(session, "What is next?", models);
    await takeTurn(session, "How do I start?", models);

    const [, first, second] = requests;
    expect(first[first.length - 1].content).toContain("Next: step 2.");
    expect(second.length).toBeGreaterThan(first.length);
    expect(second.slice(0, first.length)).toEqual(first);
  });
});
