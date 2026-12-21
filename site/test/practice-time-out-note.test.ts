import { describe, expect, it } from "vitest";
import { TIME_OUT_HINT, newPracticeSession, newSession, takeTurn } from "../src/engine";
import type { CoachReply, Models } from "../src/engine";
import type { ChatMessage } from "../src/round";

// Practice rounds of Dec 21, 2026 (runs 50855167272 and 50868082587): after three changes to the wording of
// step 5, the time-out hint still asked two things in one sentence ("whose feast did Aaron say it was, and what
// did God call what they did?"), drawn from material that lists its questions in pairs. So the site itself
// notices a called time-out and gives the hint's shape at the turn it applies, not only among the twelve steps.

async function lastMessageTo(mode: "practice" | "training", said: string): Promise<string> {
  const calls: ChatMessage[][] = [];
  const models: Models = {
    async coach(messages): Promise<CoachReply> {
      calls.push(JSON.parse(JSON.stringify(messages)));
      return { text: "Go on." };
    },
  };
  const session = mode === "practice"
    ? newPracticeSession("2026-12-21", { id: "exodus-20", name: "Exodus 20 and images", rows: [1] } as never, "a priest")
    : newSession(null, "2026-12-21");
  await takeTurn(session, said, models);
  return calls[0].at(-1)!.content;
}

describe("a time-out called in practice carries the hint's shape as a site note", () => {
  it("carries it when they call time out, however it is written", async () => {
    for (const said of ["Time out. What could I ask him here?", "timeout, what should I ask?", "Can I call a time-out?"]) {
      const told = await lastMessageTo("practice", said);
      expect(told).toContain("[Site note, not said by the trainee:");
      expect(told).toContain(TIME_OUT_HINT);
    }
  });

  it("does not carry it on any other turn, or in the training", async () => {
    expect(await lastMessageTo("practice", "Why do you say the honor passes to the image?")).not.toContain(TIME_OUT_HINT);
    expect(await lastMessageTo("training", "Time out. What could I ask him here?")).not.toContain(TIME_OUT_HINT);
  });

  it("asks for one thing, gives only the first of the material's questions when they come together, and hands back", () => {
    expect(TIME_OUT_HINT).toContain("asks one thing");
    expect(TIME_OUT_HINT).toContain("give only the first");
    expect(TIME_OUT_HINT).toContain('"Back to"');
  });
});
