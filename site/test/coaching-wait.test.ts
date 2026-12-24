import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HE_LEAVES, coachRequest, coachWith, hintNote } from "../src/anthropic";
import type { CoachResponse } from "../src/anthropic";
import { hintedWords, takesLeave } from "../src/ending-parts.mjs";
import type { Prepared } from "../src/ending-parts.mjs";
import { bankClaims } from "../src/practice";
import { ownNameFilter } from "../src/member-name";
import { oneOf } from "./wordings";

// The coaching began 17 seconds after the trainee's goodbye in the practice of Dec 24, 2026 (run 51669047716), and from
// 9 to 26 in the nine endings recorded that day. rounds/ending-waits.json holds each one's steps and how long each
// took; here they run through the site's own code on a clock of their own, so that a wait is counted and not measured.

type Waits = { ending: string; his_words: number; her_words: number; not_parted?: boolean; fit_s: number; search_s: number; calls: { after_s: number; tools: string[] }[] };
const RECORDED = JSON.parse(readFileSync("rounds/ending-waits.json", "utf8")) as Waits[];

function newClock() {
  let now = 0;
  const due: { at: number; go: () => void }[] = [];
  return {
    now: () => now,
    wait: (s: number) => new Promise<void>((go) => due.push({ at: now + s, go })),
    async run<T>(work: Promise<T>): Promise<T> {
      let over = false;
      void work.finally(() => (over = true)).catch(() => {});
      for (;;) {
        await new Promise((r) => setImmediate(r));
        if (over) return work;
        due.sort((a, b) => a.at - b.at);
        const next = due.shift();
        if (!next) throw new Error("nothing is left to wait for");
        now = Math.max(now, next.at);
        next.go();
      }
    },
  };
}

const CLAIM = "Jonah went into the fish alive and came out alive, so Jesus must have been alive in the tomb too.";
const HINT = "Which Gospel says that he came through the cross alive?";
const WORKED = "The Gospels say the soldiers saw that he was dead.";
const member = (t: string) => ({ role: "assistant" as const, content: `<member>${t}</member>` });
const hers = (content: string) => ({ role: "user" as const, content });
const TALK = [
  hers("[Site note, not said by the trainee: the practice begins.]"), member(CLAIM), hers(WORKED), member("They could be wrong about that."), hers("Time out."),
  { role: "assistant" as const, content: `Time out. Coach here. Try asking him, "${HINT}" Back to Karim.` }, hers(HINT), member("None says it so."),
  hers("So what would you want to read to settle it?"), member("I would read Luke with you, perhaps."), hers("Would you read the last two chapters of it this week?"), member("I will, my friend. I should get going now."),
];
const PARTED = "Thank you for talking with me. Goodbye.", NOT_PARTED = "Of course, go and help with the chairs. It was good talking with you.";

const row = new Map(bankClaims("islam")).get(36)!;
const check = { claim: CLAIM, row: 36, row_says: row, next_words: "", moved: "", moved_then: "", answer: "The sign Jesus named was the three days.", try_saying: "Do we take his word when he says he will be killed?" };
const next = { next_topic: "crucifixion", next_member: "Academic" };
const TOOLS: Record<string, [string, object]> = {
  check: ["check_point", check],
  "check:pair": ["check_point", { ...check, moved: "I never said this line at all.", moved_then: "None says it so." }],
  "check:own": ["check_point", { ...check, row: 0, row_says: "", answer: "", own_answer: "He said that he would be killed and rise.", rests_on: "row 36" }],
  end: ["end_practice", { worked: WORKED, ...next }],
  "end:hint": ["end_practice", { worked: HINT, ...next }],
  answer: ["answer_last_words", { reply: "I hope to read it soon." }],
  "answer:thanks": ["answer_last_words", { reply: "Thank you, goodbye." }],
};
const reply = (tools: string[]) => ({ model: "m", usage: {}, stop_reason: "tool_use", content: tools.map((t, i) => ({ type: "tool_use", id: t + i, name: TOOLS[t][0], input: TOOLS[t][1] })) }) as unknown as CoachResponse;
const offered = new Set(coachRequest("islam", "practice").tools.map((t) => t.name));

function coachOf(r: Waits, clock: ReturnType<typeof newClock>, plays = r.calls) {
  const asked = { coach: 0, fit: 0, search: 0, last: [] as string[] };
  const models = coachWith(() => {}, offered, "islam", async (messages) => {
    const play = plays[Math.min(asked.coach++, plays.length - 1)];
    asked.last.push(JSON.stringify(messages.at(-1)!.content));
    await clock.wait(play.after_s);
    return reply(play.tools);
  }, async () => { asked.search++; await clock.wait(r.search_s); return [[WORKED], []]; }, false,
  async () => { asked.fit++; await clock.wait(r.fit_s); return [true, true]; });
  return { models, asked };
}

/** When the goodbye, the coaching's first words and his claim in it were heard, counted from her last words. */
async function heard(r: Waits, clock: ReturnType<typeof newClock>, models: ReturnType<typeof coachWith>, ready?: Parameters<typeof models.coach>[4]) {
  const from = clock.now(), when: { goodbye?: number; coaching?: number; claim?: number } = {};
  let words = "";
  const filter = ownNameFilter((t) => {
    words += t;
    const at = clock.now() - from;
    if (/<\/member>/.test(words)) when.goodbye ??= at;
    if (/Coach here\. \S[^.]*"/.test(words)) when.coaching ??= at;
    if (words.includes(CLAIM)) when.claim ??= at;
  }, "Karim");
  const got = await clock.run(models.coach([...TALK, hers(r.not_parted ? NOT_PARTED : PARTED)], (t) => filter.push(t), true, undefined, ready));
  filter.flush();
  expect(words.trim()).toBe(got.text);
  return { ...when, text: got.text };
}

describe.each(RECORDED.map((r) => [r.ending, r] as const))("the coaching after a goodbye: %s", (_name, r) => {
  const parts_s = r.calls.reduce((sum, c) => sum + c.after_s, 0) + r.fit_s;

  it("begins once its parts are taken, with the search still running, and says the same in the end", async () => {
    const clock = newClock();
    const { models } = coachOf(r, clock);
    const got = await heard(r, clock, models);
    expect(got.coaching!).toBeLessThanOrEqual(parts_s + 0.01);
    // The search began with the fit check, and not after it.
    const whole = got.claim!;
    expect(whole).toBeLessThanOrEqual(Math.max(parts_s, parts_s - r.fit_s - r.calls.at(-1)!.after_s + r.search_s) + 0.01);
    expect(got.text).toMatch(new RegExp(`</member> Coach here\\. ${oneOf("worked", `"${WORKED}"`)} ${oneOf("claim", `"${CLAIM}"`)} ${oneOf("ready")}`));
  });

  it("waits only for what was not yet made when he took his leave before it, and asks the coach nothing about it again", async () => {
    const clock = newClock();
    const plays = r.calls.map((c) => ({ ...c, tools: c.tools.filter((t) => !t.startsWith("answer")) })).filter((c) => c.tools.length);
    const before = coachOf(r, clock, plays);
    const made: { at: number; coaching: Prepared }[] = [];
    await clock.run(before.models.prepare!(TALK, (coaching) => made.push({ at: clock.now(), coaching: JSON.parse(JSON.stringify(coaching)) })));
    expect(made.map((m) => m.coaching.found === null)).toEqual([true, false]);
    expect(before.asked.last[0]).toContain(JSON.stringify(HE_LEAVES).slice(1, -1));

    // Three words a second and one second to hear that she is done: she is seldom quicker.
    const headStart = (r.his_words + r.her_words) / 3 + 1;
    const [parts, whole] = made.map((m) => Math.max(0, m.at - headStart));
    const after = newClock();
    const { models, asked } = coachOf(r, after, [{ after_s: 1.2, tools: ["answer"] }]);
    const got = await heard(r, after, models, async () => {
      await after.wait(parts - after.now());
      return { ...made[0].coaching, found: after.wait(whole - after.now()).then(() => made[1].coaching.found!) };
    });
    const answered = r.not_parted ? 1.2 : 0;
    expect(got.goodbye).toBe(answered);
    expect(got.coaching!).toBeLessThanOrEqual(Math.max(parts, answered) + 0.01);
    expect(got.claim!).toBeLessThanOrEqual(Math.max(whole, answered) + 0.01);
    expect([asked.coach, asked.fit, asked.search]).toEqual([r.not_parted ? 1 : 0, 0, 0]);

    const now = newClock();
    const usual = await heard(r, now, coachOf(r, now).models);
    expect(got.text).toBe(usual.text);
  });
});

describe("a coaching made before her last words", () => {
  const plain: Waits = { ending: "", his_words: 0, her_words: 0, fit_s: 1, search_s: 1, calls: [] };
  const lines = 10;
  const claim = { at: 0, quote: CLAIM, row: 36, next: "", answer: check.answer, trySaying: check.try_saying };
  const made = (found: Prepared["found"]) => async () => ({ claim, end: { worked: WORKED, ...next }, lines, found: Promise.resolve(found!) });
  const said = async (last: string, found: Prepared["found"], finds: string[][]) => {
    const looked: string[][] = [];
    const models = coachWith(() => {}, offered, "islam", async () => reply(["answer"]), async (_a, l) => { looked.push(l); return finds; });
    return { text: (await models.coach([...TALK, hers(last)], () => {}, true, undefined, made(found))).text, looked };
  };
  const left = new RegExp(oneOf("left")), ready = new RegExp(oneOf("ready"));

  it("tells her that she left the answer out when no line of hers before gave it and she only says goodbye", async () => {
    const got = await said(PARTED, [[], []], [["x"], ["x"]]);
    expect(got.text).toMatch(left);
    expect(got.looked).toEqual([]);
  });

  it("looks for the answer in last words that are more than a goodbye, before it tells her so", async () => {
    const last = "He named the three days as the sign, so think on that. Goodbye.";
    const gave = await said(last, [[], []], [["He named the three days as the sign"], []]);
    expect(gave.looked).toEqual([[`Trainee: ${last}`]]);
    expect(gave.text).toMatch(ready);
    expect(gave.text).not.toMatch(left);
    expect((await said(last, [[], []], [[], []])).text).toMatch(left);
    expect((await said(last, [[WORKED], []], [[], []])).looked).toEqual([]);
  });

  it("is left alone when the talk goes on: the member answers her", async () => {
    let asked = 0;
    const models = coachWith(() => {}, offered, "islam", async (_m, onText) => { onText("<member>Because Luke is short.</member>"); return { ...reply([]), stop_reason: "end_turn", content: [{ type: "text", text: "x" }] } as unknown as CoachResponse; });
    const got = await models.coach([...TALK, hers("Why Luke?")], () => {}, true, undefined, async () => { asked++; return null; });
    expect(got.text).toBe("<member>Because Luke is short.</member>");
    expect(asked).toBe(0);
  });

  it("is made then, as ever, when nothing came of it", async () => {
    const clock = newClock();
    const { models, asked } = coachOf({ ...plain, calls: [{ after_s: 1, tools: ["check", "end"] }] }, clock);
    const got = await heard(plain, clock, models, async () => null);
    expect(got.text).toContain(check.answer);
    expect(asked.coach).toBe(1);
  });
});

describe("the words of hers that were his hint", () => {
  it("are told to the coach with her goodbye and at his leave, so that he does not name one as the line that worked", async () => {
    const asked: string[] = [];
    const models = coachWith(() => {}, offered, "islam", async (messages) => { asked.push(String(messages.at(-1)!.content)); return reply(["check", "end"]); });
    await models.coach([...TALK, hers(PARTED)], () => {}, true);
    await models.prepare!(TALK, () => {});
    expect(asked).toHaveLength(2);
    for (const a of asked) expect(a).toContain(`none of them is the line that worked: "${HINT}"`);
  });

  it("are only the sentences the hint gave her, and none without a time-out", () => {
    expect(hintedWords(["Member: x.", "Trainee: Time out.", `Trainee: I see. ${HINT}`], [`Try asking him, "${HINT}"`])).toEqual([HINT]);
    expect(hintNote(hintedWords(["Member: x.", `Trainee: ${HINT}`], []))).toBe("");
  });
});

describe("his leave", () => {
  const after = (line: string, turns = 4) => takesLeave([...Array.from({ length: turns }, () => ["Member: It is so.", "Trainee: Why is it so?"]).flat(), `Member: ${line}`]);
  // The last lines of recorded practices.
  it.each([
    "I'll leave it there for today, though. I should get going.",
    "Anyway, I'm going to grab some food before it's gone.",
    "Another time, perhaps. I should go and help put the chairs away.",
    "I have given you what I have, and I must go home now.",
    "I think we've covered enough for today.",
    "It’s late, and I’ve said what I came to say.",
    "I'll leave you with that, and with peace.",
    "I'd be glad to come back another time, if you'd like.",
    "I'd be open to that, I think. Thanks for listening to me, and Merry Christmas.",
    "My partner is waving me over, so I should go. Could I come back another time?",
  ])("is seen in: %s", (line) => expect(after(line)).toBe(true));

  it.each([
    "Why can't it just be real and leave it there, with nobody behind it?",
    "Do you have to go to meetings to be saved?",
    "I'd have to go to my rabbi for that one.",
    "He sends the prophets to take care of the poor.",
    "God bless you, but that is not what the verse says.",
    "I'd have to look at it more closely.",
  ])("is not seen in: %s", (line) => expect(after(line)).toBe(false));

  it("is not looked for before four of her turns, nor in her own words", () => {
    expect(after("I should get going.", 3)).toBe(false);
    expect(takesLeave([...TALK.map(() => "Trainee: I should go."), "Trainee: I should go."])).toBe(false);
  });
});
