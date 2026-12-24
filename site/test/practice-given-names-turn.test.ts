import { describe, expect, it } from "vitest";
import { newPracticeSession, takeTurn } from "../src/engine";
import type { CoachReply, Models } from "../src/engine";

// Run 50947130932 (icon veneration): the member called the trainee "Marcus", a name no one had given. In practice the
// website takes such a name out of his lines, and keeps a name the trainee gave.
const SETUP = "You're having coffee after liturgy. Here's Michael. <member>Do you venerate icons?</member>";

function models(...replies: string[]): Models {
  return {
    async coach(_messages, say = () => {}): Promise<CoachReply> {
      const text = replies.shift()!;
      for (let i = 0; i < text.length; i += 3) say(text.slice(i, i + 3));
      return { text };
    },
  };
}

describe("names in a practice turn", () => {
  it("takes out one the trainee never gave, and keeps one they did", async () => {
    const session = newPracticeSession("2026-12-22", { id: "councils", name: "What the councils command", rows: [1] } as never, "a layman");
    const m = models(SETUP, "<member>But I don't know, Marcus... I mean, I don't want to argue.</member>", "<member>Fair enough, Grace.</member>");
    await takeTurn(session, "Hi.", m);
    let heard = "";
    const first = await takeTurn(session, "Why do you bow to them?", m, (t) => { heard += t; });
    expect(heard).toBe("<member>But I don't know... I mean, I don't want to argue.</member>");
    expect(first.reply).toBe(heard);
    expect((await takeTurn(session, "I'm Grace, by the way.", m)).reply).toBe("<member>Fair enough, Grace.</member>");
  });

  // Site round 51596302001: Grace called the priest "Father", and he called her "Father" back.
  it("takes out the title they call him by, and leaves it to God until they do", async () => {
    const session = newPracticeSession("2026-12-24", { id: "incarnation", name: "Does God becoming man allow images of Christ?", rows: [9] } as never, "a priest");
    const m = models(SETUP, "<member>He showed us the one we pray to, Father.</member>", "<member>I'll think on it, Father.</member>");
    await takeTurn(session, "", m);
    expect((await takeTurn(session, "Who did he show us?", m)).reply).toBe("<member>He showed us the one we pray to, Father.</member>");
    expect((await takeTurn(session, "I think that's wrong, Father, because Paul says so.", m)).reply).toBe("<member>I'll think on it.</member>");
  });
});
