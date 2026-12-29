import { describe, expect, it, vi } from "vitest";
import { makeModels } from "../src/anthropic";
import { newPracticeSession, newSession, takeTurn } from "../src/engine";
import type { CoachReply, Models, Session } from "../src/engine";
import type { Plan } from "../src/sittings";

// Blueprint #391, T2, C5: the drill note, seen through the coach's turn with a stand-in coach.

const DRILL = "\n\n[Site note, not said by the trainee: he is drilling Burden of proof. If his last words were a chance for it and he missed it, " +
  "call a time-out if the skill's rules for one allow it now. If the round's goal is now met, let the member take his leave, then coach the round. " +
  "Otherwise the member answers him.]";
const WORDS = "How do you know that?";

/** A coach who answers each turn with the next reply; heard: the newest message he was given. */
function coach(helps: boolean, ...replies: Partial<CoachReply>[]) {
  const heard: string[] = [];
  const models: Models = {
    helps,
    coach: async (messages) => {
      heard.push(messages.at(-1)!.content);
      return { text: "Go on.", ...replies[heard.length - 1] };
    },
  };
  return { models, heard };
}

const sitting = (more: Partial<Plan>) => ({ closing: false, windDown: false, closeAtPartEnd: false, ...more }) as Plan;
const training = () => newSession(null, "2026-12-29");

/** A turn in a round of the drill given, and what the coach was given for it. */
async function inRound(drill: string, { helps = true, words = WORDS, plan = undefined as Plan | undefined, session = training() as Session } = {}) {
  const { models, heard } = coach(helps, { roundStarted: true, drill });
  await takeTurn(session, "Let's drill.", models);
  await takeTurn(session, words, models, undefined, undefined, plan);
  return { given: heard[1]!, session, heard, models };
}

describe("C5: with the helps on, a round that drills one tactic", () => {
  it("C5: each of his turns in it carries the note, which names the tactic", async () => {
    const { given, session, models, heard } = await inRound("burden_of_proof");
    expect(given).toContain(WORDS + "\n\n[Site note");
    expect(given.endsWith(DRILL)).toBe(true);
    await takeTurn(session, "And why?", models);
    expect(heard[2]!.endsWith(DRILL)).toBe(true);
  });

  it("C5: not before the round, nor once it is over", async () => {
    const session = training();
    const { models, heard } = coach(true, {}, { roundStarted: true, drill: "burden_of_proof" }, { roundEnded: "goal met" });
    for (const words of ["Hello.", "Let's drill.", "That's all.", "Thanks."]) await takeTurn(session, words, models);
    expect([heard[0], heard[1], heard[3]].filter((m) => m!.includes("he is drilling"))).toEqual([]);
    expect(heard[2]).toContain("he is drilling");
  });

  for (const drill of ["full_conversation", "bridge"])
    it(`C5: not in a ${drill} round`, async () => {
      expect((await inRound(drill)).given).not.toContain("he is drilling");
    });

  it("C5: not when he calls time out", async () => {
    expect((await inRound("burden_of_proof", { words: "Time out, coach." })).given).not.toContain("he is drilling");
  });

  it("C5: not beside the note that the sitting is near its end", async () => {
    const { given } = await inRound("burden_of_proof", { plan: sitting({ windDown: true }) });
    expect(given).toContain("this sitting is near its end");
    expect(given).not.toContain("he is drilling");
  });

  it("C5: not beside the note that this reply is the last", async () => {
    const { given } = await inRound("burden_of_proof", { plan: sitting({ closing: true }) });
    expect(given).toContain("this reply is the last");
    expect(given).not.toContain("he is drilling");
  });

  it("C5: beside the note that a long sitting may end with the part in hand", async () => {
    const { given } = await inRound("burden_of_proof", { plan: sitting({ closeAtPartEnd: true }) });
    expect(given).toContain("this sitting ends with the next part he finishes");
    expect(given).toContain(DRILL);
  });

  it("C5: not in practice", async () => {
    const session = newPracticeSession("2026-12-29", { id: "t", name: "T", rows: [1] }, "A member");
    session.drill = "burden_of_proof";
    session.roundStart = 0;
    const { models, heard } = coach(true);
    session.lines.push({ speaker: "coach", text: "<member>Hello.</member>" });
    await takeTurn(session, WORDS, models);
    expect(heard[0]).not.toContain("he is drilling");
  });

  it("C5: with the helps off there is no note", async () => {
    expect((await inRound("burden_of_proof", { helps: false })).given).not.toContain("he is drilling");
  });

  it("C5: the helps of the coach who is asked are what the turn goes by", async () => {
    const sent: string[] = [];
    vi.stubGlobal("fetch", async (_url: unknown, init: { body: string }) => {
      sent.push(init.body);
      throw new Error("enough");
    });
    try {
      for (const helps of [true, false]) {
        const session = training();
        session.roundStart = 0;
        session.drill = "burden_of_proof";
        const models = makeModels("a-key", "islam", () => {}, "training", undefined, undefined, undefined, { model: "claude-haiku-5-5", effort: "low", thinking: true, helps });
        sent.length = 0;
        await takeTurn(session, WORDS, models).catch(() => {});
        expect(JSON.stringify(JSON.parse(sent[0]!).messages).includes("he is drilling Burden of proof")).toBe(helps);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  }, 30000);
});
