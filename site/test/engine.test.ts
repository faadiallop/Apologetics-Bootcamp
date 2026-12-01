import { describe, expect, it } from "vitest";
import { CROSSED_EARLY, newSession, takeTurn } from "../src/engine";
import type { CoachReply, MemberReply, Models } from "../src/engine";
import { costMicros } from "../src/pricing";
import { ROUTE_SCHEMA, UNREAD, coachMessages, parseRoute } from "../src/round";
import type { ChatMessage, Route } from "../src/round";

function fake(script: { coach?: CoachReply[]; router?: string[]; member?: (string | MemberReply | null)[] }) {
  const calls: { who: string; messages?: ChatMessage[]; route?: Route; round?: string }[] = [];
  const next = <T>(list: T[] | undefined, who: string): T => {
    const value = list?.shift();
    if (value === undefined) throw new Error(`unexpected call to the ${who}`);
    return value;
  };
  const models: Models = {
    async coach(messages, say) {
      calls.push({ who: "coach", messages: JSON.parse(JSON.stringify(messages)) });
      const reply = next(script.coach, "coach");
      // As the real coach does, hand his words over a few at a time while they are written.
      for (const word of reply.text.match(/\s*\S+/g) ?? []) say?.(word);
      return reply;
    },
    async router(round) {
      calls.push({ who: "router", round });
      return next(script.router, "router");
    },
    async member(round, route) {
      calls.push({ who: "member", round, route });
      const said = next(script.member, "member");
      return typeof said === "string" ? { note: "", line: said } : said;
    },
  };
  return { models, calls };
}

describe("parseRoute", () => {
  it("reads the router's line", () =>
    expect(parseRoute('{"route": "close", "kind": "crossed-early", "note": "x"}')).toMatchObject({
      route: "close",
      kind: "crossed-early",
    }));
  it("lets the member speak, and says why, when the answer was cut off before its end", () =>
    expect(parseRoute('{"drilled_tactic":"step 1","his_turns":7,"note":"He said goodbye, so the rou')).toEqual({ route: "member", note: UNREAD }));
  it("reads an answer in the order the schema gives, counts first", () =>
    expect(
      parseRoute('{"drilled_tactic":"step 1","his_turns":7,"leaving_line_given":true,"closing_turns_used":2,"turns_since_last_pause":null,"rule":3,"note":"Second closing turn.","route":"close","kind":"closing-turns-done"}'),
    ).toMatchObject({ route: "close", kind: "closing-turns-done", note: "Second closing turn." }));
  it("takes an empty kind as none", () =>
    expect(parseRoute('{"route":"member","kind":""}').kind).toBeUndefined());
  it("holds the router's answer to the routes the engine knows, with the counts required and written first", () => {
    expect(ROUTE_SCHEMA.properties.route.enum).toEqual(["member", "member-leaving", "member-closing", "close", "hint"]);
    const order = Object.keys(ROUTE_SCHEMA.properties);
    expect(order.indexOf("closing_turns_used")).toBeLessThan(order.indexOf("route"));
    expect(ROUTE_SCHEMA.required).toContain("route");
    expect(ROUTE_SCHEMA.additionalProperties).toBe(false);
  });
  it("reads it out of surrounding text", () =>
    expect(parseRoute('Here:\n{"route":"hint","asked":true}').asked).toBe(true));
  it("stays with the member when the answer can't be read", () => {
    expect(parseRoute("no idea").route).toBe("member");
    expect(parseRoute('{"route":"dance"}').route).toBe("member");
  });
});

describe("a session", () => {
  it("opens with the coach, who is given the card", async () => {
    const session = newSession("Next: step 2.", "2026-11-27");
    const { models, calls } = fake({ coach: [{ text: "Welcome back." }] });
    const result = await takeTurn(session, "Train me to talk with Muslims.", models, null);
    expect(result.reply).toBe("Welcome back.");
    expect(calls.map((c) => c.who)).toEqual(["coach"]);
    expect(calls[0].messages![0].content).toContain("Next: step 2.");
    expect(calls[0].messages![0].content).toContain("Train me to talk with Muslims.");
    expect(session.roundStart).toBeNull();
  });

  // The owner's page lists a session's card as the one saved in it, so an older card must not
  // be passed off as this session's when the coach saved none.
  it("returns no card when the coach saved none, though he has an older one", async () => {
    const session = newSession("Next: step 2.", "2026-11-27");
    const { models } = fake({ coach: [{ text: "Welcome back." }] });
    const result = await takeTurn(session, "Train me to talk with Muslims.", models, "Next: step 2.");
    expect(result.card).toBeUndefined();
  });

  it("hands a round to the member when the coach starts one", async () => {
    const session = newSession(null, "2026-11-27");
    const { models, calls } = fake({
      coach: [{ text: "", startRound: "You're at Hamza's stall. About five turns." }],
      member: ["The Bible was changed."],
    });
    const result = await takeTurn(session, "Ready.", models, null);
    expect(result.reply).toBe("You're at Hamza's stall. About five turns.\n\nThe Bible was changed.");
    expect(calls.map((c) => c.who)).toEqual(["coach", "member"]);
    expect(session.roundStart).toBe(1);
  });

  describe("the round's opening", () => {
    const setup = { text: "", startRound: "You're at Hamza's stall." };
    const open = async (members: string[]) => {
      const session = newSession(null, "2026-11-27");
      const { models, calls } = fake({ coach: [setup], member: members });
      const result = await takeTurn(session, "Ready.", models, null);
      return { result, calls, session };
    };

    it.each([
      "Daniel is a new publisher, so I'll use the New Publisher persona. Opening line from the bank, row 29.",
      "Persona: Layperson-style Khalid, friendly. Opening line, one to three sentences, no name prefix.",
      "The round just opened, so I open as him at the door, with a line from the bank's Opening row.",
    ])("never reaches the reply when it is notes: %s", async (notes) => {
      const { result, calls } = await open([notes, "The Bible was changed."]);
      expect(result.reply).toBe("You're at Hamza's stall.\n\nThe Bible was changed.");
      expect(calls.filter((c) => c.who === "member")).toHaveLength(2);
    });

    it("takes a name off the front of the line", async () => {
      const { result } = await open(['Yusuf: "Hello, friend. The Bible was changed."']);
      expect(result.reply).toBe("You're at Hamza's stall.\n\nHello, friend. The Bible was changed.");
    });

    it("says only the setup when the member gives notes twice", async () => {
      const { result, session } = await open(["Persona: Khalid.", "Opening row 3."]);
      expect(result.reply).toBe("You're at Hamza's stall.");
      expect(session.roundStart).toBeNull();
    });
  });

  describe("the member's note and line", () => {
    it("hears only the line at the opening", async () => {
      const session = newSession(null, "2026-11-27");
      const { models } = fake({
        coach: [{ text: "", startRound: "Setup." }],
        member: [{ note: "row 29, doorstep opener", line: "The Bible was changed." }],
      });
      const result = await takeTurn(session, "Ready.", models, null);
      expect(result.reply).toBe("Setup.\n\nThe Bible was changed.");
      expect(JSON.stringify(session)).not.toContain("row 29");
    });

    it("hears only the line mid-round, and keeps the note out of later transcripts", async () => {
      const session = await inRound();
      const { models, calls } = fake({
        router: ['{"route":"member"}', '{"route":"member"}'],
        member: [{ note: "row 12, escape one", line: "Everyone knows that." }, "Still."],
      });
      const first = await takeTurn(session, "How?", models, null);
      expect(first.reply).toBe("Everyone knows that.");
      await takeTurn(session, "Really?", models, null);
      expect(calls.at(-1)!.round).not.toContain("row 12");
    });

    it("keeps the line check as a second guard", async () => {
      const session = newSession(null, "2026-11-27");
      const { models } = fake({
        coach: [{ text: "", startRound: "Setup." }],
        member: [{ note: "x", line: "I'll use the persona, row 3." }, { note: "y", line: "Hello there." }],
      });
      expect((await takeTurn(session, "Ready.", models, null)).reply).toBe("Setup.\n\nHello there.");
    });

    it("treats a reply with no line as a bad try at the opening", async () => {
      const session = newSession(null, "2026-11-27");
      const { models, calls } = fake({
        coach: [{ text: "", startRound: "Setup." }],
        member: [null, { note: "n", line: "Hello there." }],
      });
      const result = await takeTurn(session, "Ready.", models, null);
      expect(result.reply).toBe("Setup.\n\nHello there.");
      expect(calls.filter((c) => c.who === "member")).toHaveLength(2);
    });

    it("asks once more mid-round when the line is missing, then gives up", async () => {
      const session = await inRound();
      const ok = fake({ router: ['{"route":"member"}'], member: [null, "Fine."] });
      expect((await takeTurn(session, "Well?", ok.models, null)).reply).toBe("Fine.");
      const bad = fake({ router: ['{"route":"member"}'], member: [null, null] });
      await expect(takeTurn(session, "Well?", bad.models, null)).rejects.toThrow(/no line/);
    });
  });

  async function inRound() {
    const session = newSession(null, "2026-11-27");
    const { models } = fake({ coach: [{ text: "", startRound: "Setup." }], member: ["The Bible was changed."] });
    await takeTurn(session, "Ready.", models, null);
    return session;
  }

  it("lets the member answer an ordinary turn, with no call to the coach", async () => {
    const session = await inRound();
    const { models, calls } = fake({ router: ['{"route":"member"}'], member: ["Everyone knows that."] });
    const result = await takeTurn(session, "How do you know it was changed?", models, null);
    expect(result.reply).toBe("Everyone knows that.");
    expect(calls.map((c) => c.who)).toEqual(["router", "member"]);
    expect(calls[0].round).toContain("**Trainee:** How do you know it was changed?");
    expect(calls[0].round).not.toContain("Ready.");
    expect(session.roundStart).toBe(1);
  });

  it("brings the coach back for a hint and keeps the round going", async () => {
    const session = await inRound();
    const { models, calls } = fake({
      router: ['{"route":"hint","note":"He argued the claim."}'],
      coach: [{ text: "Time out. Ask for his reasons. Back to Hamza." }],
    });
    const result = await takeTurn(session, "No it wasn't.", models, null);
    expect(result.reply).toBe("Time out. Ask for his reasons. Back to Hamza.");
    expect(calls.map((c) => c.who)).toEqual(["router", "coach"]);
    expect(calls[1].messages!.at(-1)!.content).toContain("a hint is due now");
    expect(session.roundStart).toBe(1);
  });

  it("closes a round with the member's last line, then the coach, and keeps the card", async () => {
    const session = await inRound();
    const { models, calls } = fake({
      router: ['{"route":"close","kind":"closing-turns-done"}'],
      member: ["Goodbye, then."],
      coach: [{ text: "Coach here. Two of three. Not a pass yet.", card: "Boot camp log" }],
    });
    const result = await takeTurn(session, "Thanks for your time.", models, null);
    expect(result.reply).toBe("Goodbye, then.\n\nCoach here. Two of three. Not a pass yet.");
    expect(result.card).toBe("Boot camp log");
    expect(calls.map((c) => c.who)).toEqual(["router", "member", "coach"]);
    expect(calls[2].messages!.at(-1)!.role).toBe("user");
    expect(calls[2].messages!.at(-1)!.content).toContain('"Goodbye, then."');
    expect(session.roundStart).toBeNull();
    // What is kept alternates between the two sides, as the API requires.
    expect(coachMessages(session).map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(calls[2].messages!.at(-1)!.content).not.toContain(CROSSED_EARLY);
  });

  it("tells the coach to leave the gospel out when he crossed early", async () => {
    const session = await inRound();
    const { models, calls } = fake({
      router: ['{"route":"close","kind":"crossed-early","note":"Her last line called for his reasons: a miss."}'],
      member: ["That's what you believe."],
      coach: [{ text: "Time out. Coach here." }],
    });
    await takeTurn(session, "Jesus gives everlasting life to everyone who believes in him.", models, null);
    const told = calls[2].messages!.at(-1)!.content;
    expect(told).toContain(CROSSED_EARLY);
    expect(CROSSED_EARLY).toContain("Leave how he told the gospel out of the coaching and the scores");
    expect(CROSSED_EARLY).toContain("give no praise, correction or score for it, character included");
    expect(CROSSED_EARLY).toContain("by the member's line he passed over");
  });
});

describe("the words handed over to be spoken while a turn is answered", () => {
  // The page speaks the pieces as they come and never sees the reply whole first, so the pieces
  // must come to the same words as the reply.
  const words = (text: string) => text.replace(/\s+/g, " ").trim();
  async function heard(session: ReturnType<typeof newSession>, text: string, script: Parameters<typeof fake>[0]) {
    const { models, calls } = fake(script);
    const pieces: { text: string; callsSoFar: number }[] = [];
    const result = await takeTurn(session, text, models, null, (piece) => pieces.push({ text: piece, callsSoFar: calls.length }));
    return { result, pieces, said: words(pieces.map((p) => p.text).join("")) };
  }
  const inRound = async () => {
    const session = newSession(null, "2026-11-27");
    await heard(session, "Ready.", { coach: [{ text: "", startRound: "Setup." }], member: ["The Bible was changed."] });
    return session;
  };

  it("are the coach's reply, in more than one piece", async () => {
    const { result, pieces, said } = await heard(newSession(null, "2026-11-27"), "Hello.", {
      coach: [{ text: "Welcome. Which group shall we train for?" }],
    });
    expect(said).toBe(words(result.reply));
    expect(pieces.length).toBeGreaterThan(1);
  });

  it("are the coach's words, the setup and the member's opening when a round starts", async () => {
    const { result, said } = await heard(newSession(null, "2026-11-27"), "Ready.", {
      coach: [{ text: "Good. Here is your round.", startRound: "You're at Hamza's stall." }],
      member: ["Peace be upon you."],
    });
    expect(said).toBe("Good. Here is your round. You're at Hamza's stall. Peace be upon you.");
    expect(said).toBe(words(result.reply));
  });

  it("are the member's line in a round", async () => {
    const { result, said } = await heard(await inRound(), "How do you know?", {
      router: ['{"route":"member"}'],
      member: ["Everyone knows that."],
    });
    expect(said).toBe(result.reply);
  });

  it("give the member's last line before the coach is asked to close the round", async () => {
    const { result, pieces, said } = await heard(await inRound(), "Thanks for talking.", {
      router: ['{"route":"close","kind":"goal-met"}'],
      member: ["Go in peace."],
      coach: [{ text: "Time out. Coach here. You asked for his reasons." }],
    });
    expect(said).toBe(words(result.reply));
    // Two calls had been made (the router, the member) when his line was handed over: the coach was the third.
    expect(pieces[0]).toEqual({ text: "Go in peace.", callsSoFar: 2 });
  });

  it("are the site's own words when the coach declines", async () => {
    const { result, said } = await heard(newSession(null, "2026-11-27"), "Hello.", { coach: [{ text: "", refused: true }] });
    expect(said).toBe(result.reply);
  });
});

describe("costMicros", () => {
  it("prices a cached coach turn", () =>
    expect(
      costMicros("claude-sonnet-5-5", { input_tokens: 500, output_tokens: 300, cache_read_input_tokens: 45000 }),
    ).toBe(500 * 2 + 300 * 10 + 4500));
  it("prices what the coach writes to the one-hour cache at twice the input price", () =>
    expect(
      costMicros("claude-sonnet-5-5", {
        input_tokens: 0,
        output_tokens: 0,
        cache_creation_input_tokens: 61000,
        cache_creation: { ephemeral_1h_input_tokens: 60000 },
      }),
    ).toBe(60000 * 4 + 1000 * 2.5));
  it("prices a member turn on the small model", () =>
    expect(costMicros("claude-haiku-5-5", { input_tokens: 20000, output_tokens: 100 })).toBe(2000 + 50));
  it("charges an unknown model at the dearest rate", () =>
    expect(costMicros("something-else", { input_tokens: 1000, output_tokens: 0 })).toBe(4000));
});
