import { afterEach, describe, expect, it, vi } from "vitest";
import { newSession } from "../src/engine";
import worker from "../src/index";
import type { Env } from "../src/index";

// The round screen's "Pick up where you left off" resumes the day's session. Here the worker is shown
// a session whose last round was the rescues, now cleared, and must tell the coach to go on with the
// step he was on, never to set up the rescues again.

const OWNER = "o".repeat(40);
const LOCAL = "http://127.0.0.1:8787";

afterEach(() => vi.unstubAllGlobals());

function envWith(session: object): Env {
  const statement = (sql: string) => {
    const s = {
      bind: () => s,
      first: async () => (/FROM sessions WHERE id/i.test(sql) ? { grp: "islam", state: JSON.stringify(session), turns: 40, updated_at: Date.now() } : null),
      all: async () => ({ results: [] }),
      run: async () => ({ meta: { changes: 1 } }),
    };
    return s;
  };
  // A batch gives back each statement's row, as D1 does.
  const batch = (all: ReturnType<typeof statement>[]) =>
    Promise.all(all.map(async (s) => {
      const row = await s.first();
      return { results: row ? [row] : [], meta: { changes: 1 } };
    }));
  const DB = { prepare: statement, batch };
  return { DB, OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "", COACH_ENGINE: "claude-code", COACH_BRIDGE_URL: "http://bridge.test" } as unknown as Env;
}

// Sends one turn for the kept session and returns the site's note to the coach for it.
async function toldTheCoach(flags: { resume: true; again?: true }): Promise<string> {
  const session = { ...newSession(null, "2026-12-15"), drill: "rescues", roundStart: null };
  const sent: string[] = [];
  const answer = { model: "claude-sonnet-5-5", usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: "end_turn", content: [{ type: "text", text: "So what do you say?" }] };
  vi.stubGlobal("fetch", async (_url: string, init: { body?: string }) => {
    sent.push(init.body ?? "");
    return new Response(JSON.stringify({ text: "So what do you say?" }) + "\n" + JSON.stringify({ done: answer }) + "\n");
  });
  const waiting: Promise<unknown>[] = [];
  const res = await worker.fetch(
    new Request(LOCAL + "/api/turn", {
      method: "POST",
      headers: { authorization: "Bearer " + OWNER, "content-type": "application/json" },
      body: JSON.stringify({ session_id: "s1", group: "islam", text: "", ...flags }),
    }),
    envWith(session),
    { waitUntil: (p: Promise<unknown>) => waiting.push(p), passThroughOnException() {} } as unknown as ExecutionContext,
  );
  await res.text();
  await Promise.all(waiting);
  expect(res.status).toBe(200);
  // The note the site adds for this turn is the last one in what the bridge was sent.
  const notes = sent.join("\n").match(/\[Site note, not said by the trainee: [^\]]*\]/g) ?? [];
  return notes.at(-1) ?? "";
}

describe("picking up where he left off, after a cleared drill", () => {
  it("tells the coach to go on with the step he was on, not to run the cleared drill again", async () => {
    const told = await toldTheCoach({ resume: true });
    expect(told).toMatch(/carry on from where you left off/);
    expect(told).not.toMatch(/same drill again/);
    expect(told).not.toMatch(/set up a new round/);
  });

  it("runs the same drill again only when he asks for it", async () => {
    expect(await toldTheCoach({ resume: true, again: true })).toMatch(/same drill again; set up a new round for the drill rescues/);
  });
});
