import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { COACH_MAX_TOKENS, TOOLS, askAgain, coachRequest, unheard } from "../src/anthropic";
import { INVALID, NOT_SAVED, REFUSED, SAVED, newSession, resumeTurn, sameDrillTurn, takeTurn } from "../src/engine";
import type { CoachReply, Models } from "../src/engine";
import { costMicros } from "../src/pricing";
import { coachMessages } from "../src/round";
import type { ChatMessage } from "../src/round";

function fake(replies: CoachReply[]) {
  const calls: ChatMessage[][] = [];
  const models: Models = {
    async coach(messages, say) {
      calls.push(JSON.parse(JSON.stringify(messages)));
      const reply = replies.shift();
      if (!reply) throw new Error("unexpected call to the coach");
      // As the real coach does, hand his words over a few at a time while they are written.
      for (const word of reply.text.match(/\s*\S+/g) ?? []) say?.(word);
      return reply;
    },
  };
  return { models, calls };
}

const words = (text: string) => text.replace(/\s+/g, " ").trim();

describe("a session", () => {
  it("opens with the coach, who is given the card", async () => {
    const session = newSession("Next: step 2.", "2026-11-27");
    const { models, calls } = fake([{ text: "Welcome back." }]);
    const result = await takeTurn(session, "Train me to talk with Muslims.", models);
    expect(result.reply).toBe("Welcome back.");
    expect(calls).toHaveLength(1);
    expect(calls[0][0].content).toContain("Next: step 2.");
    expect(calls[0][0].content).toContain("Train me to talk with Muslims.");
    expect(session.roundStart).toBeNull();
  });

  // The owner's page lists a session's card as the one saved in it, so an older card must not
  // be passed off as this session's when the coach saved none.
  it("returns no card when the coach saved none", async () => {
    const { models } = fake([{ text: "Welcome back." }]);
    expect((await takeTurn(newSession("Next: step 2.", "2026-11-27"), "Hello.", models)).card).toBeUndefined();
  });

  it("is answered by one call to the coach on every kind of turn", async () => {
    const session = newSession(null, "2026-11-27");
    const { models, calls } = fake([
      { text: "You're at Hamza's stall. About five turns. The Bible was changed.", roundStarted: true },
      { text: "Everyone knows that." },
      { text: "Time out. Ask for his reasons. Back to Hamza." },
      { text: "Go in peace. Time out. Coach here. Two of three: not a pass yet.", roundEnded: "goal met", save: { card: "Boot camp log", fields: {} } },
    ]);
    for (const line of ["Ready.", "How do you know it was changed?", "No it wasn't.", "Thanks for your time."])
      await takeTurn(session, line, models);
    expect(calls).toHaveLength(4);
  });

  it("marks where a practice conversation begins and ends, and keeps it on through a hint", async () => {
    const session = newSession(null, "2026-11-27");
    const { models } = fake([
      { text: "You're at Hamza's stall. The Bible was changed.", roundStarted: true },
      { text: "Time out. Ask for his reasons. Back to Hamza." },
      { text: "Go in peace. Coach here. Not a pass yet.", roundEnded: "turns ran out" },
    ]);
    const begun = await takeTurn(session, "Ready.", models);
    expect(begun.round).toBe("started");
    expect(session.roundStart).toBe(1);
    const hint = await takeTurn(session, "No it wasn't.", models);
    expect(hint.round).toBeUndefined();
    expect(session.roundStart).toBe(1);
    const closed = await takeTurn(session, "Thanks.", models);
    expect(closed.round).toBe("ended: turns ran out");
    expect(session.roundStart).toBeNull();
  });

  // Nothing about who speaks turns on the mark: a coach who forgets it still carries the round.
  it("goes on as a conversation when the coach marks no round at all", async () => {
    const session = newSession(null, "2026-11-27");
    const { models } = fake([{ text: "The Bible was changed." }, { text: "Everyone knows that." }]);
    await takeTurn(session, "Ready.", models);
    expect((await takeTurn(session, "How do you know?", models)).reply).toBe("Everyone knows that.");
    expect(session.roundStart).toBeNull();
  });

  it("gives the coach the whole conversation, his own member's lines included", async () => {
    const session = newSession(null, "2026-11-27");
    const { models, calls } = fake([
      { text: "You're at Hamza's stall. The Bible was changed.", roundStarted: true },
      { text: "Everyone knows that." },
      { text: "Coach here. One of two.", roundEnded: "goal met" },
    ]);
    await takeTurn(session, "Ready.", models);
    await takeTurn(session, "How do you know it was changed?", models);
    await takeTurn(session, "Thanks for talking.", models);
    expect(calls[2].map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "user"]);
    expect(calls[2][1].content).toBe("You're at Hamza's stall. The Bible was changed.");
    expect(calls[2][3].content).toBe("Everyone knows that.");
  });

  // Every later request must begin with the same messages as the one before, or the model's cache
  // of the conversation is thrown away and the whole of it is paid for again.
  it("only ever adds to what the coach was sent before", async () => {
    const session = newSession("An old card.", "2026-11-27");
    const { models, calls } = fake([
      { text: "A round. Hello.", roundStarted: true },
      { text: "Coach here. A pass.", roundEnded: "goal met", save: { card: "A new card.", fields: {} } },
      { text: "Next drill." },
      { text: "Fine." },
    ]);
    for (const line of ["Ready.", "Thanks.", "What now?", "Go on."]) await takeTurn(session, line, models);
    for (let i = 1; i < calls.length; i++) expect(calls[i].slice(0, calls[i - 1].length)).toEqual(calls[i - 1]);
  });
});

describe("a card the coach saves", () => {
  it("is kept, and is given back to him with the trainee's next line", async () => {
    const session = newSession("The card the session began with.", "2026-11-27");
    const { models, calls } = fake([
      { text: "Coach here. That's a pass, the first of two in a row.", save: { card: "Passed: 1 of 2 in a row.", fields: {} } },
      { text: "Same drill again." },
      { text: "Go on." },
    ]);
    const closed = await takeTurn(session, "Thanks for talking.", models);
    expect(closed.card).toBe("Passed: 1 of 2 in a row.");
    await takeTurn(session, "What's next?", models);
    const told = calls[1].at(-1)!.content;
    expect(told).toContain("What's next?");
    expect(told).toContain(SAVED("Passed: 1 of 2 in a row.", {}));
    // Once, with the next line; not again with every line after.
    await takeTurn(session, "Ready.", models);
    expect(calls[2].at(-1)!.content).toBe("Ready.");
  });

  it("is not saved when it was cut off, and the coach is told to save it again", async () => {
    const session = newSession(null, "2026-11-27");
    const { models, calls } = fake([
      { text: "Coach here. A pass. Your card is saved.", cardCutOff: true },
      { text: "Go on.", save: { card: "Whole.", fields: {} } },
    ]);
    const cut = await takeTurn(session, "Thanks.", models);
    expect(cut.card).toBeUndefined();
    expect(cut.cutOff).toBe(true);
    const next = await takeTurn(session, "What's next?", models);
    expect(calls[1].at(-1)!.content).toContain(NOT_SAVED);
    expect(next.card).toBe("Whole.");
  });
});

describe("the words handed over to be spoken while a turn is answered", () => {
  // The page speaks the pieces as they come and never sees the reply whole first, so the pieces
  // must come to the same words as the reply.
  async function heard(script: CoachReply[]) {
    const { models } = fake(script);
    const pieces: string[] = [];
    const result = await takeTurn(newSession(null, "2026-11-27"), "Hello.", models, (piece) => pieces.push(piece));
    return { result, pieces, said: words(pieces.join("")) };
  }

  it("are the coach's reply, in more than one piece", async () => {
    const { result, pieces, said } = await heard([{ text: "Welcome. Which group shall we train for?" }]);
    expect(said).toBe(words(result.reply));
    expect(pieces.length).toBeGreaterThan(1);
  });

  it("are the site's own words when the coach declines, or says nothing", async () => {
    for (const reply of [{ text: "", refused: true }, { text: "" }]) {
      const { result, said } = await heard([reply]);
      expect(result.reply).toBe(REFUSED);
      expect(said).toBe(REFUSED);
    }
  });
});

describe("what is sent for the coach", () => {
  it("is one model with the whole skill and the group's materials", () => {
    const request = coachRequest("islam");
    expect(request.system).toHaveLength(2);
    expect(request.system[0].text).toContain('<file name="SKILL.md">');
    expect(request.system[1].text).toContain("Muslims");
    expect(request.max_tokens).toBe(COACH_MAX_TOKENS);
    expect(request.tools).toBe(TOOLS);
    expect(request.thinking).toEqual({ type: "adaptive" });
    // The cost figures in the README stand on the materials being kept for an hour.
    expect(request.system.map((block) => block.cache_control)).toEqual([
      { type: "ephemeral", ttl: "1h" },
      { type: "ephemeral", ttl: "1h" },
    ]);
  });

  // A round ends in the ways the skill gives. A jab is met with a time-out and a hint, never a close.
  it("offers no ending the skill does not have", () => {
    const how = (TOOLS[1].input_schema.properties as { how: { enum: string[] } }).how.enum;
    expect(how).not.toContain("he lost the person");
  });

  // The owner's own card ran to about 7,700 tokens; a card cut off part-way is never saved.
  it("leaves room for a long card", () => expect(COACH_MAX_TOKENS).toBeGreaterThanOrEqual(16000));

  it("has its tools, none of which hands the speaking to another voice", () => {
    expect(TOOLS.map((t) => t.name)).toEqual(["start_round", "end_round", "save_card", "save_progress", "save_round", "save_milestones"]);
    expect(JSON.stringify(TOOLS)).not.toMatch(/another voice/i);
  });

  it("tells the coach to play the member himself", () => {
    const preamble = coachRequest("islam").system[0].text;
    expect(preamble).toContain("You play the member yourself");
    expect(preamble).not.toContain("Another voice plays the member");
  });
});

describe("coachMessages", () => {
  it("reads a session kept from before one coach answered every turn", () => {
    const old = {
      roundStart: null,
      lines: [
        { speaker: "trainee" as const, text: "Ready." },
        { speaker: "coach" as const, text: "Setup." },
        { speaker: "member" as const, text: "The Bible was changed." },
        { speaker: "trainee" as const, text: "How do you know?" },
      ],
    };
    expect(coachMessages(old)).toEqual([
      { role: "user", content: "Ready." },
      { role: "assistant", content: "Setup.\n\nThe Bible was changed." },
      { role: "user", content: "How do you know?" },
    ]);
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
  it("prices a turn on the small model", () =>
    expect(costMicros("claude-haiku-5-5", { input_tokens: 20000, output_tokens: 100 })).toBe(2000 + 50));
  it("charges an unknown model at the dearest rate", () =>
    expect(costMicros("something-else", { input_tokens: 1000, output_tokens: 0 })).toBe(4000));
});

describe("askAgain", () => {
  const text = (t: string) => ({ type: "text", text: t, citations: null }) as Anthropic.ContentBlock;
  const tool = { type: "tool_use", id: "t1", name: "start_round", input: { drill: "step 2" } } as Anthropic.ContentBlock;

  it("asks again after a tool call made before he spoke", () => {
    expect(askAgain("tool_use", 1, [tool])).toBe(true);
    expect(askAgain("tool_use", 1, [text("  "), tool])).toBe(true);
  });

  it("does not ask again once he has spoken, so the tool's reply is never answered aloud", () => {
    expect(askAgain("tool_use", 1, [text("Here's Mark: I'm not claiming anything."), tool])).toBe(false);
  });

  it("does not ask again when he called no tool", () => {
    expect(askAgain("end_turn", 0, [text("That's a pass.")])).toBe(false);
    expect(askAgain("tool_use", 0, [])).toBe(false);
  });
});

describe("unheard", () => {
  it("tells the coach, as a note from the site, that nothing has been heard and what to say now", () => {
    expect(unheard("Close the conversation and coach it now, in full.")).toBe(
      "\n\n[Site note, not said by the trainee: he has heard nothing from you in this turn, because the tool was called before you spoke. " +
        "Close the conversation and coach it now, in full.]",
    );
  });
});

describe("coming back to a session that stopped", () => {
  it("tells the coach to carry on, in a line that holds no words of the trainee's", async () => {
    const session = newSession("Next: step 2.", "2026-11-27");
    const { models, calls } = fake([{ text: "Understood." }, { text: "Where were we: what would you ask second?" }]);
    await takeTurn(session, "Hello.", models);
    await takeTurn(session, resumeTurn(session), models);
    const last = calls[1][calls[1].length - 1];
    expect(last.role).toBe("user");
    expect(last.content).toMatch(/^\[Site note, not said by the trainee: he has come back/);
    expect(last.content).toMatch(/carry on from where you left off/);
    expect(last.content).not.toMatch(/practice conversation/);
  });
  it("ends a practice conversation that was running, and tells the coach to start a new one", () => {
    const session = newSession(null, "2026-11-27");
    session.roundStart = 3;
    const told = resumeTurn(session);
    expect(session.roundStart).toBeNull();
    expect(told).toMatch(/Start a new one for the same drill/);
  });
});

describe("coming back on a later day, and asking for the same drill again", () => {
  it("has a short spoken review first on a later day, with today's date", () => {
    const told = resumeTurn(newSession(null, "2026-11-27"), true, "2026-12-09");
    expect(told).toMatch(/later day; today is 2026-12-09/);
    expect(told).toMatch(/two or three recall questions, one a turn/);
    expect(told).not.toMatch(/at most one short sentence/);
  });
  it("brings him back in a sentence the same day", () => {
    expect(resumeTurn(newSession(null, "2026-11-27"), false)).toMatch(/at most one short sentence/);
  });
  it("sets up a new round for the drill the coach named, with no review", async () => {
    const session = newSession(null, "2026-11-27");
    const { models } = fake([{ text: "Here's Sarah. <member>Hello.</member>", roundStarted: true, drill: "rescues" }]);
    await takeTurn(session, "Ready.", models);
    expect(session.drill).toBe("rescues");
    session.roundStart = 2;
    const told = sameDrillTurn(session);
    expect(told).toMatch(/same drill again; set up a new round for the drill rescues/);
    expect(told).not.toMatch(/recall/);
    expect(session.roundStart).toBeNull();
  });
});

describe("a card whose fields the site could not keep", () => {
  it("tells the coach once, with the next line, what was wrong", async () => {
    const session = newSession(null, "2026-11-27");
    const { models, calls } = fake([
      { text: "A pass.", save: { fields: { stage: "method" } } },
      { text: "Go on." },
    ]);
    await takeTurn(session, "Thanks.", models, () => {}, async (save) => ({ card: "", fields: null, problems: ["card.next is missing"] }));
    await takeTurn(session, "What now?", models);
    const told = calls[1].at(-1)!.content;
    expect(told).toContain(INVALID(["card.next is missing"], false));
    expect(told).toMatch(/fields were invalid: card.next is missing\. None of the fields were saved\. Save the card again/);
  });
  it("gives back only the fields when the written card did not change", () => {
    expect(SAVED("Old words.", { stage: "method" }, false)).toMatch(/Its written card is unchanged\.\s+Its fields, as the website now holds them:\n\{"stage":"method"\}$/);
    expect(SAVED("Old words.", { stage: "method" }, false)).not.toContain("Old words.");
  });
});
