import { describe, expect, it } from "vitest";
import { newPracticeSession, newSession, takeTurn } from "../src/engine";
import type { CoachReply, Models } from "../src/engine";

// After the wording of step 5 and the time-out's site note, the hint still asked two things in four practice tries
// of Dec 21, 2026 (runs 50933139308, 50937120742, 50939845821). The website now keeps the first ask, as it is heard
// and as it is kept.
const TWO = '<member>Bounty, that is all.</member> Time out. Coach here. Try asking him, "Who bears the cost of that, and what does it cost him?" Back to Yusuf.';
const ONE = '<member>Bounty, that is all.</member> Time out. Coach here. Try asking him, "Who bears the cost of that?" Back to Yusuf.';

async function turn(mode: "practice" | "training", said: string) {
  const models: Models = {
    async coach(_messages, say = () => {}): Promise<CoachReply> {
      for (let i = 0; i < TWO.length; i += 5) say(TWO.slice(i, i + 5));
      return { text: TWO };
    },
  };
  const session = mode === "practice"
    ? newPracticeSession("2026-12-21", { id: "bear-sins", name: "Can one bear another's sins?", rows: [1] } as never, "a student")
    : newSession(null, "2026-12-21");
  let heard = "";
  const result = await takeTurn(session, said, models, (t) => { heard += t; });
  return { heard, reply: result.reply, kept: session.lines.at(-1)!.text };
}

describe("a practice time-out's hint, cut to its first ask", () => {
  it("is heard and kept with its first ask alone", async () => {
    const { heard, reply, kept } = await turn("practice", "Time out. What could I ask him here?");
    expect(heard).toBe(ONE);
    expect(reply).toBe(ONE);
    expect(kept).toBe(ONE);
  });

  it("is left as it is outside a practice time-out", async () => {
    expect((await turn("practice", "Who pays for it, then?")).heard).toBe(TWO);
    expect((await turn("training", "Time out. What could I ask him here?")).heard).toBe(TWO);
  });
});
