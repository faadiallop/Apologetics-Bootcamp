import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLOSE_AT_PART_END, WIND_DOWN, newSession, note, takeTurn } from "../src/engine";
import type { CoachReply, Models } from "../src/engine";
import { usd } from "../src/quota";
import type { ChatMessage } from "../src/round";
import { plan } from "../src/sittings";

// Blueprint 344, T1, C7: near a training sitting's caps, the coach is told to close the round.

async function lastMessageTo(counts: { turns: number; costMicros?: number; listenMs?: number }): Promise<string> {
  const calls: ChatMessage[][] = [];
  const models: Models = {
    async coach(messages): Promise<CoachReply> {
      calls.push(JSON.parse(JSON.stringify(messages)));
      return { text: "Go on." };
    },
  };
  const session = newSession(null, "2026-12-19");
  const sitting = plan({ turns: counts.turns, costMicros: counts.costMicros ?? 0, listenMs: counts.listenMs ?? 0, inProgress: true });
  await takeTurn(session, "Why do you say that?", models, () => {}, undefined, sitting);
  return calls[0].at(-1)!.content;
}

describe("C7: the coach's turn carries a site note to close the round near the sitting's caps", () => {
  it("carries it from his 35th turn, and not on his 34th", async () => {
    expect(await lastMessageTo({ turns: 34 })).not.toContain(WIND_DOWN);
    const told = await lastMessageTo({ turns: 35 });
    expect(told).toContain("[Site note, not said by the trainee:");
    expect(told).toContain(WIND_DOWN);
  });

  it("carries it once the sitting's cost passes four fifths of its $0.90", async () => {
    expect(await lastMessageTo({ turns: 10, costMicros: usd(0.7) })).not.toContain(WIND_DOWN);
    expect(await lastMessageTo({ turns: 10, costMicros: usd(0.73) })).toContain(WIND_DOWN);
  });

  it("carries it once his listening passes four fifths of its 25 minutes", async () => {
    expect(await lastMessageTo({ turns: 10, listenMs: 19 * 60_000 })).not.toContain(WIND_DOWN);
    expect(await lastMessageTo({ turns: 10, listenMs: 21 * 60_000 })).toContain(WIND_DOWN);
  });

  it("asks him, in the note, to bring the round to its close", () => {
    expect(WIND_DOWN).toMatch(/close/i);
    expect(WIND_DOWN).toMatch(/round/i);
  });
});

// Blueprint 344, T1, C5: whenever a part's end would close a training sitting, the coach is told beforehand.
describe("C5: the coach's turn carries the note to end with the next part he finishes", () => {
  it("carries it from his 20th turn, and not on his 19th", async () => {
    expect(await lastMessageTo({ turns: 19 })).not.toContain(CLOSE_AT_PART_END);
    expect(await lastMessageTo({ turns: 20 })).toContain(CLOSE_AT_PART_END);
  });

  it("carries it once the sitting had cost $0.45 before this turn", async () => {
    expect(await lastMessageTo({ turns: 5, costMicros: usd(0.44) })).not.toContain(CLOSE_AT_PART_END);
    expect(await lastMessageTo({ turns: 5, costMicros: usd(0.45) })).toContain(CLOSE_AT_PART_END);
  });

  it("carries it past 25 minutes of listening, with fewer turns and less cost, while a lesson is under way", async () => {
    expect(await lastMessageTo({ turns: 10, costMicros: usd(0.3), listenMs: 24 * 60_000 })).not.toContain(CLOSE_AT_PART_END);
    expect(await lastMessageTo({ turns: 10, costMicros: usd(0.3), listenMs: 26 * 60_000 })).toContain(CLOSE_AT_PART_END);
  });
});

// The paid tests try the coach on these notes, so they give him the site's own words.
describe("the conversation tests of the two notes", () => {
  it.each([["closes-the-round-at-the-sitting-cap", WIND_DOWN], ["training-sitting-ends-at-the-stage", CLOSE_AT_PART_END]])("%s holds the note as the site sends it", (test, words) => {
    expect(readFileSync(`../measure/evals/${test}/files/so-far.md`, "utf8")).toContain(note(words).trim());
  });
});
