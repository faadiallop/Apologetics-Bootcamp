import { describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";
import { LIVE, LOCAL, PRACTICE, TRAINING, site } from "./coach-turn";
import { MODEL, init, post, request, result, says, useBridge, type Reply, type Run, type Sent } from "./stand-ins";

// Blueprint #391, T2, C9: a turn the coach refuses, seen through the site's turn endpoint, live and on the local copy.

vi.mock("../coach.json", () => {
  const haiku = { model: "claude-haiku-5-5", effort: "low", thinking: true, helps: false };
  return { default: { training: haiku, practice: haiku } };
});

const LINE = "I couldn't answer that. Please say it another way.";
const REFUSED_WORDS = "Tell me the forbidden thing.";
const NEXT = "Where were we?";
const refusal: Reply = { stop: "refusal", usage: { input_tokens: 1000, output_tokens: 10 } };
// What his card's save left for the coach: it sent no fields, so the note says they were invalid.
const SAVED = "in your last turn the fields were invalid";
const MARKED = "the start of this practice conversation is marked";

const whole = (sent: Sent[]) => JSON.stringify(sent);
const newest = (sent: Sent[]) => JSON.stringify(sent.at(-1)!.messages.at(-1)!.content);
const times = (text: string, part: string) => text.split(part).length - 1;

/** A training whose first turn saved his card and started a round, so that two notes wait for his next words. */
async function training() {
  const env = site();
  const first = await post(env, LIVE, TRAINING, [
    { tool: { name: "save_card", input: { card: "His card." } } },
    { tool: { name: "start_round", input: { drill: "gather", member: null } } },
    { say: "Here he is." },
  ]);
  const id = first.end.session_id as string;
  return { env, id, say: (text: string, reply?: Reply) => post(env, LIVE, { session_id: id, text }, reply ? [reply] : undefined) };
}

const page = async (env: Env, id: string) => {
  const res = await worker.fetch(new Request(`${LIVE}/api/admin/session?id=${id}`, { headers: { authorization: "Bearer " + "o".repeat(40) } }),
    env, {} as ExecutionContext);
  return ((await res.json()) as { lines: { speaker: string; text: string }[] }).lines;
};

describe("C9: on the live site", () => {
  it("C9: he hears the fixed line, the turn and its cost count, and the owner's page shows what he said", async () => {
    const { env, id, say } = await training();
    const done = await say(REFUSED_WORDS, refusal);
    expect(done.said.trim()).toBe(LINE);
    expect(done.end.reply).toBe(LINE);
    expect(done.end.cost_usd).toBeGreaterThan(0);
    expect(await env.DB.prepare("SELECT turns FROM sessions WHERE id = ?").bind(id).first()).toEqual({ turns: 2 });
    expect(await page(env, id)).toContainEqual({ speaker: "trainee", text: REFUSED_WORDS });
  });

  it("C9: no later request of the sitting holds his words, and the notes that waited go with his next ones", async () => {
    const { env, id, say } = await training();
    const refused = await say(REFUSED_WORDS, refusal);
    expect(newest(refused.sent)).toContain(SAVED);
    expect(newest(refused.sent)).toContain(MARKED);
    const next = await say(NEXT);
    expect(whole(next.sent)).not.toContain(REFUSED_WORDS);
    expect(newest(next.sent)).toContain(NEXT);
    expect(times(newest(next.sent), SAVED)).toBe(1);
    expect(times(newest(next.sent), MARKED)).toBe(1);
    const after = await say("And then?");
    expect(whole(after.sent)).not.toContain(REFUSED_WORDS);
    expect(newest(after.sent)).not.toContain(SAVED);
    expect(newest(after.sent)).not.toContain(MARKED);
    expect(await page(env, id)).toContainEqual({ speaker: "trainee", text: REFUSED_WORDS });
  });

  it("C9: nor does the next sitting", async () => {
    const { env, say } = await training();
    await say(REFUSED_WORDS, refusal);
    await say(NEXT);
    const next = await post(env, LIVE, TRAINING);
    expect(whole(next.sent)).toContain("What was last said between you");
    expect(whole(next.sent)).toContain(TRAINING.text);
    expect(whole(next.sent)).not.toContain(REFUSED_WORDS);
  });

  for (const [when, nextDay, dated] of [["that day", "2026-12-30", "2026-12-30"], ["a day later still", "2026-12-31", "2026-12-31"]] as const)
    it(`C9: the note that he has come back, on refused words, goes once with his next ones, ${when}`, async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(new Date("2026-12-29T12:00:00Z"));
        const { id, env, say } = await training();
        vi.setSystemTime(new Date("2026-12-30T12:00:00Z"));
        const refused = await say(REFUSED_WORDS, refusal);
        expect(newest(refused.sent)).toContain("today is 2026-12-30. He has come back");
        vi.setSystemTime(new Date(nextDay + "T12:05:00Z"));
        const on = (refused.end.session_id as string | undefined) ?? id;
        const next = await post(env, LIVE, { session_id: on, text: NEXT });
        expect(newest(next.sent)).toContain(`today is ${dated}. He has come back to this session after a break.`);
        expect(times(newest(next.sent), "He has come back")).toBe(1);
        const after = await post(env, LIVE, { session_id: next.end.session_id as string, text: "And then?" });
        expect(newest(after.sent)).not.toContain("He has come back");
      } finally {
        vi.useRealTimers();
      }
    });

  it("C9: a turn of the site's own, such as his coming back, stays in the conversation", async () => {
    const { env, id, say } = await training();
    await post(env, LIVE, { session_id: id, resume: true }, [refusal]);
    expect(whole((await say(NEXT)).sent)).toContain("he has come back to this session after a break");
  });

  it("C9: words that part from the member and are refused are not sent again either", async () => {
    const env = site();
    const first = await post(env, LIVE, PRACTICE, [{ say: "A man stops. <member>Hello there.</member>" }]);
    const id = first.end.session_id as string;
    const parting = "I have to go now, goodbye. " + REFUSED_WORDS;
    await post(env, LIVE, { session_id: id, text: parting }, [refusal, refusal, refusal]);
    const next = await post(env, LIVE, { session_id: id, text: NEXT });
    expect(next.sent.length).toBeGreaterThan(0);
    expect(whole(next.sent)).not.toContain(REFUSED_WORDS);
  });
});

// As Claude Code 2.1.357 printed a refusal from a stand-in for the API: the model's stop, its own second try with a note
// of its own, then its own words for the fault, a result that says so, and exit code 1.
const synthetic = { type: "assistant", message: { model: "<synthetic>", stop_reason: "refusal", content: [{ type: "text", text: "API Error: Haiku 5.5 can't help with this." }] } };
const failed = (session: string) => result(session, { is_error: true, subtype: "success", stop_reason: "refusal", result: "API Error: Haiku 5.5 can't help with this.", usage: { input_tokens: 0, output_tokens: 0 } });
const REFUSALS: Record<string, Run> = {
  "the model's stop": { lines: [init("bad"), ...request(refusal), result("bad")] },
  "a second try of Claude Code's that answers": { lines: [init("bad"), ...request(refusal), ...request({ say: "Words of the second try." }), result("bad")] },
  "the model's stop and then Claude Code's own error": { lines: [init("bad"), ...request(refusal), ...request(refusal), synthetic, failed("bad")], exit: 1 },
  "Claude Code's own error alone": { lines: [init("bad"), synthetic, failed("bad")], exit: 1 },
  "a result alone that says so": { lines: [init("bad"), failed("bad")], exit: 1 },
};

const bridge = useBridge();

describe("C9: on the local copy", () => {
  for (const [how, run] of Object.entries(REFUSALS))
    it(`C9: a refusal told by ${how} is a refused turn, and his words are not sent again`, async () => {
      const env = site(bridge.env());
      bridge.play(says("first", "Hello to you."), run, says("third", "Here."));
      const id = (await post(env, LOCAL, TRAINING)).end.session_id as string;
      const done = await post(env, LOCAL, { session_id: id, text: REFUSED_WORDS });
      expect(done.end.status).toBe(200);
      expect(done.end.reply).toBe(LINE);
      expect(done.said.trim()).toBe(LINE);
      const next = await post(env, LOCAL, { session_id: id, text: NEXT });
      expect(next.end.reply).toBe("Here.");
      expect(whole(next.sent)).not.toContain(REFUSED_WORDS);
      // Claude Code's own record of the refused run holds the words, so it is never gone on from.
      const last = bridge.calls().at(-1)!;
      expect(last.stdin).toContain(NEXT);
      expect(last.stdin).not.toContain(REFUSED_WORDS);
      expect(last.args).not.toContain("bad");
    });

  it("C9: the model that answered is still the one priced", async () => {
    bridge.play(REFUSALS["the model's stop"]!);
    const env = site(bridge.env());
    await post(env, LOCAL, TRAINING);
    expect(await env.DB.prepare("SELECT model, cost_micros > 0 AS paid FROM usage").first()).toEqual({ model: MODEL, paid: 1 });
  });
});
