import { describe, expect, it } from "vitest";
import { newPracticeSession, takeTurn } from "../src/engine";
import type { CoachReply, Models } from "../src/engine";

// Run 50942009594 (icon veneration, both tries): the member called the trainee by his own name in reply after reply.
// In practice the website takes it out of his lines, as they are heard and as they are kept.
const SETUP = "You're chatting after Mass in the parish hall. Here's Tom, a lifelong Catholic. <member>Did you hear about the weeping statue?</member>";
const SAID = "<member>I'd look to the Church for that, Tom. Maybe another time, Tom.</member>";
const CLEAN = "<member>I'd look to the Church for that. Maybe another time.</member>";

function models(...replies: string[]): Models {
  return {
    async coach(_messages, say = () => {}): Promise<CoachReply> {
      const text = replies.shift()!;
      for (let i = 0; i < text.length; i += 4) say(text.slice(i, i + 4));
      return { text };
    },
  };
}

describe("the member's own name in a practice turn", () => {
  it("is taken out of his lines once he has been named", async () => {
    const session = newPracticeSession("2026-12-22", { id: "wonder-icons", name: "Do wonder-working icons prove God approves?", rows: [1] } as never, "a parishioner");
    const m = models(SETUP, SAID);
    expect((await takeTurn(session, "Hi.", m)).reply).toBe(SETUP);
    let heard = "";
    const result = await takeTurn(session, "Where would you look to know what God approves?", m, (t) => { heard += t; });
    expect(heard).toBe(CLEAN);
    expect(result.reply).toBe(CLEAN);
    expect(session.lines.at(-1)!.text).toBe(CLEAN);
  });
});
