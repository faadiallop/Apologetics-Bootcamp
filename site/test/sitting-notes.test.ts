import { describe, expect, it } from "vitest";
import { WIND_DOWN, newSession, takeTurn } from "../src/engine";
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
