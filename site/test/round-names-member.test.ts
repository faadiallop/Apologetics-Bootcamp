import { describe, expect, it } from "vitest";
import { TOOLS } from "../src/anthropic";
import { newSession, takeTurn, type CoachReply, type Models } from "../src/engine";
import type { CardSave } from "../src/card";

// The start of a round names the member it is played against, and a save in that round carries it to the card.

const coachSays = (replies: CoachReply[]): Models => ({ coach: async () => replies.shift()! });
const save: CardSave = { fields: { next: "The second member again." } };

describe("the round's start names the member", () => {
  it("asks the coach for the member with every start, 1 to 3 or none", () => {
    const schema = TOOLS.find((t) => t.name === "start_round")!.input_schema as { properties: Record<string, { enum?: unknown[] }>; required: string[] };
    expect(schema.properties.member.enum).toEqual([1, 2, 3, null]);
    expect(schema.required).toEqual(["drill", "member"]);
  });

  it("hands the member of the round under way to the save that ends it", async () => {
    const session = newSession(null, "2026-12-19");
    const kept: (number | null | undefined)[] = [];
    const keep = async (s: CardSave, _ended?: string, member?: number | null) => { kept.push(member); return { card: "", fields: s.fields, problems: [] }; };
    const models = coachSays([
      { text: "Here's Bilal. <member>Salaam.</member>", roundStarted: true, drill: "full_conversation", member: 2 },
      { text: "Time out. Coach here. A pass.", roundEnded: "goal met", save },
      { text: "Here's Karim. <member>Hello.</member>", roundStarted: true, drill: "bridge", member: null },
      { text: "Time out. Coach here. A pass.", roundEnded: "goal met", save },
    ]);
    for (const said of ["Ready.", "Would you read Luke with me?", "Yes.", "May I tell you what the Injil says?"]) await takeTurn(session, said, models, () => {}, keep);
    expect(kept).toEqual([2, null]);
  });
});
