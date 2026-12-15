import { describe, expect, it } from "vitest";
import { newSession, resumeTurn, takeTurn } from "../src/engine";
import type { CoachReply, Models } from "../src/engine";
import type { ChatMessage } from "../src/round";

// The round screen's "Pick up where you left off" resumes the session. In the Dec 15 local run the
// trainee left just after the rescues were cleared, when the coach had begun the steamroller lesson
// and asked its check question. On resuming, the coach must be told to ask that question again, with
// the question itself still before him, and not to set up another round.

function fake(replies: CoachReply[]) {
  const calls: ChatMessage[][] = [];
  const models: Models = {
    async coach(messages) {
      calls.push(JSON.parse(JSON.stringify(messages)));
      const reply = replies.shift();
      if (!reply) throw new Error("unexpected call to the coach");
      return reply;
    },
  };
  return { models, calls };
}

const QUESTION = "So if Khalid cuts in on you the first time, what do you say?";

describe("picking up where he left off, after the coach asked a lesson question he never answered", () => {
  it("gives the coach his unanswered question and tells him to ask it again, not to start a round", async () => {
    const session = newSession(null, "2026-12-15");
    const { models, calls } = fake([
      { text: "Here's Khalid. <member>Prove it, and don't dodge.</member>", roundStarted: true, drill: "rescues" },
      {
        text: `<member>Prayer is starting, so I'm going back in.</member> Time out. Coach here. That's a pass, the second in a row, so the rescues are cleared. Next is the steamroller. ${QUESTION}`,
        roundEnded: "goal met",
      },
      { text: `Back to the steamroller. ${QUESTION}` },
    ]);
    await takeTurn(session, "Let's go.", models);
    await takeTurn(session, "I'm asking so we can understand what we're talking about.", models);
    expect(session.roundStart).toBeNull();

    await takeTurn(session, resumeTurn(session), models);

    const sent = calls[2];
    const told = sent[sent.length - 1];
    expect(told.role).toBe("user");
    expect(told.content).toMatch(/If your last words asked him something he did not answer, ask it again in other words/);
    expect(told.content).toMatch(/go on with the step you were on/);
    expect(told.content).not.toMatch(/practice conversation|new round|same drill/);
    const before = sent[sent.length - 2];
    expect(before.role).toBe("assistant");
    expect(before.content).toContain(QUESTION);
  });
});
