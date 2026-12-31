import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HE_LEAVES, coachRequest, coachWith, hintNote } from "../src/anthropic";
import type { CoachResponse } from "../src/anthropic";
import { hintedWords, takesLeave } from "../src/ending-parts.mjs";
import type { Prepared, Ready } from "../src/ending-parts.mjs";
import type { Session } from "../src/engine";
import { LONGEST_MS, takePrepared } from "../src/prepared";
import { bankClaims } from "../src/practice";
import { ownNameFilter } from "../src/member-name";
import { conversationLines } from "../src/point-check";
import { oneOf } from "./wordings";

// The coaching began 17 seconds after the trainee's goodbye in the practice of Dec 24, 2026 (run 51669047716), and from
// 8 to 26 in the nine endings recorded that day. rounds/ending-waits.json holds each one's steps and how long each
// took; here they run through the site's own code on a clock of their own, so that a wait is counted and not measured.
// before_s is when the coaching began by the same count in the code before the coaching was made ready at his leave
// (commit 91e40c7); ready_s and not_ready_s are when it begins now, with one made at his leave and with none. The member
// now hands over his answer to her last words in a call of his own: where a recorded call held more beside it, answer_s is
// how long that call takes with the answer alone, as in the one recorded so (Jewish people, second try).

type Waits = { ending: string; before_s: number; ready_s: number; not_ready_s: number; his_words: number; her_words: number; not_parted?: boolean; fit_s: number; search_s: number; calls: { after_s: number; tools: string[]; answer_s?: number }[] };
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

const isAnswer = (tool: string) => tool.startsWith("answer");
const playsOf = (r: Waits) => ({
  member: r.calls.filter((c) => c.tools.some(isAnswer)).map((c) => ({ after_s: c.answer_s ?? c.after_s, tools: c.tools.filter(isAnswer) })),
  coach: r.calls.map((c) => ({ ...c, tools: c.tools.filter((t) => !isAnswer(t)) })).filter((c) => c.tools.length),
});

function coachOf(r: Waits, clock: ReturnType<typeof newClock>) {
  const asked = { coach: 0, fit: 0, search: 0, last: [] as string[] };
  const plays = playsOf(r), played = { member: 0, coach: 0 };
  const models = coachWith(() => {}, offered, "islam", async (messages, _say, _replies, { part }) => {
    asked.coach++;
    const his = plays[part!], play = his[Math.min(played[part!]++, his.length - 1)];
    asked.last.push(JSON.stringify(messages.at(-1)!.content));
    await clock.wait(play.after_s);
    return reply(play.tools);
  }, async () => { asked.search++; await clock.wait(r.search_s); return [[WORKED], []]; }, false,
  async () => { asked.fit++; await clock.wait(r.fit_s); return [true, true]; });
  return { models, asked };
}

/** When the goodbye, the coaching's first words and his claim in it were heard, counted from her last words. */
async function heard(r: Waits, clock: ReturnType<typeof newClock>, models: ReturnType<typeof coachWith>, ready?: Ready) {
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
  return { goodbye: when.goodbye!, coaching: when.coaching!, claim: when.claim!, text: got.text };
}

/** The coaching as the coach makes it at his leave, and when, counted from there. */
async function madeAtHisLeave(r: Waits) {
  const clock = newClock();
  const { models, asked } = coachOf(r, clock);
  const made: { at: number; coaching: Prepared }[] = [];
  await clock.run(models.prepare!(TALK, (coaching) => made.push({ at: clock.now(), coaching: JSON.parse(JSON.stringify(coaching)) })));
  return { made, asked };
}

/** It as the turn of her last words finds it in the saved session, `headStart` seconds after his leave: what was not
 *  made within the time Cloudflare gives is never there. */
function readyFrom(made: { at: number; coaching: Prepared }[], headStart: number, clock: ReturnType<typeof newClock>): Ready {
  const since = () => headStart + clock.now();
  const db = { prepare: () => ({ bind: () => ({ first: async () => {
    const there = made.filter((m) => m.at <= Math.min(since(), LONGEST_MS / 1000)).at(-1);
    return { prepared: there ? JSON.stringify(there.coaching) : null };
  } }) }) } as unknown as D1Database;
  return takePrepared(db, "s", { preparing: 0 } as Session, () => since() * 1000, (ms) => clock.wait(ms / 1000))!;
}
/** The time between two looks at the saved session. */
const LOOK_S = 0.21;
// Three words a second and one second to hear that she is done: she is seldom quicker.
const headStartOf = (r: Waits) => (r.his_words + r.her_words) / 3 + 1;

describe.each(RECORDED.map((r) => [r.ending, r] as const))("the coaching after a goodbye: %s", (_name, r) => {
  it("begins once its parts are taken, with the search still running, when none was made ready", async () => {
    const clock = newClock();
    const got = await heard(r, clock, coachOf(r, clock).models);
    expect(Math.abs(got.coaching - r.not_ready_s)).toBeLessThan(0.06);
    expect(got.coaching).toBeLessThanOrEqual(r.before_s);
    // His claim comes no later than it did, or while she still hears what is said before it, at three words a second.
    const before = got.text.slice(0, got.text.indexOf(CLAIM)).split(/\s+/).length;
    expect(got.claim).toBeLessThanOrEqual(Math.max(r.before_s, got.goodbye + before / 3) + 0.01);
    expect(got.text).toMatch(new RegExp(`</member> Coach here\\. ${oneOf("worked", `"${WORKED}"`)} ${oneOf("claim", `"${CLAIM}"`)} ${oneOf("ready")}`));
  });

  it("waits only for what was not yet made when he took his leave before it, and says the same", async () => {
    const { made, asked: before } = await madeAtHisLeave(r);
    expect(made.map((m) => m.coaching.found === null)).toEqual([true, false]);
    expect(before.last[0]).toContain(JSON.stringify(HE_LEAVES).slice(1, -1));

    const after = newClock(), late = (at: number) => Math.max(0, at - headStartOf(r));
    const { models, asked } = coachOf(r, after);
    const got = await heard(r, after, models, readyFrom(made, headStartOf(r), after));
    const now = newClock();
    const usual = await heard(r, now, coachOf(r, now).models);
    expect(got.goodbye).toBe(usual.goodbye);
    expect(got.coaching - r.ready_s).toBeLessThan(LOOK_S + 0.05);
    expect(got.coaching).toBeLessThanOrEqual(Math.max(late(made[0].at) + LOOK_S, got.goodbye));
    expect(got.claim).toBeLessThanOrEqual(Math.max(late(made[1].at) + LOOK_S, got.goodbye));
    expect(got.text).toBe(usual.text);
    if (!r.not_parted && !late(made[0].at)) expect(asked.coach).toBe(0);
  });

  it("never begins later than it did before, however slow the steps and however soon her goodbye", async () => {
    for (const slower of [1, 1.5, 2, 3]) {
      const slow: Waits = { ...r, fit_s: r.fit_s * slower, search_s: r.search_s * slower, calls: r.calls.map((c) => ({ ...c, after_s: c.after_s * slower, ...(c.answer_s ? { answer_s: c.answer_s * slower } : {}) })) };
      const { made } = await madeAtHisLeave(slow);
      for (const headStart of [0, 1, 5, 10, 15, 20, 25, 29, 31]) {
        const clock = newClock();
        const got = await heard(slow, clock, coachOf(slow, clock).models, readyFrom(made, headStart, clock));
        const why = `steps ${slower} times as long, her goodbye ${headStart} s after his leave`;
        expect(got.coaching, why).toBeLessThanOrEqual(r.not_ready_s * slower + 0.16);
        expect(got.coaching, why).toBeLessThanOrEqual(r.before_s * slower + 0.16);
        // One cut off with its parts made and its search not done is searched for again. That ends sooner than before, too,
        // when she has heard his leave out.
        if (headStart > r.his_words / 3) expect(got.claim, why).toBeLessThanOrEqual(r.before_s * slower + 0.16);
      }
    }
  });
});

describe("a coaching made before her last words", () => {
  const plain: Waits = { ending: "", before_s: 0, ready_s: 0, not_ready_s: 0, his_words: 0, her_words: 0, fit_s: 1, search_s: 1, calls: [] };
  const claim = { at: 1, quote: CLAIM, row: 36, next: "", answer: check.answer, trySaying: check.try_saying };
  const made = (found: Prepared["found"], more = {}): Ready => async () => ({ claim: { ...claim, ...more }, end: { worked: WORKED, ...next }, found });
  const said = async (last: string, ready: Ready, finds: string[][] = [[], []], plays = [reply(["answer"])]) => {
    const looked: string[][] = [];
    let asked = 0;
    const models = coachWith(() => {}, offered, "islam", async () => plays[Math.min(asked++, plays.length - 1)], async (_a, l) => { looked.push(l); return finds; });
    const got = await models.coach([...TALK, hers(last)], () => {}, true, () => true, ready);
    return { text: got.text, again: got.practiceEnd?.again, looked, asked };
  };
  const left = new RegExp(oneOf("left")), ready = new RegExp(oneOf("ready"));
  const POINT = "He named the three days as the sign, so think on that. Goodbye.";

  it("tells her that she left the answer out when no line of hers before gave it and she only says goodbye", async () => {
    const got = await said(PARTED, made([[], []]));
    expect(got.text).toMatch(left);
    expect(got.looked).toEqual([]);
  });

  it("looks for the answer in the whole talk again after last words that are more than a goodbye, before it tells her so", async () => {
    const gave = await said(POINT, made([[], []]), [["He named the three days as the sign"], []]);
    expect(gave.looked).toHaveLength(1);
    expect(gave.looked[0]).toContain(`Trainee: ${WORKED}`);
    expect(gave.looked[0].at(-1)).toBe(`Trainee: ${POINT}`);
    expect(gave.text).toMatch(ready);
    expect(gave.text).not.toMatch(left);
    expect((await said(POINT, made([[], []]))).text).toMatch(left);
    expect((await said(POINT, made([[WORKED], []]))).looked).toEqual([]);
  });

  it("looks itself when the search was not done at his leave, and goes by the first that finds", async () => {
    const got = await said(PARTED, async (enough) => (enough({ claim, end: { worked: WORKED, ...next }, found: null }) ? { claim, end: { worked: WORKED, ...next }, found: null } : new Promise(() => {})));
    expect(got.looked).toHaveLength(1);
    expect(got.text).toMatch(left);
    expect((await said(PARTED, made(null, { answer: "" }))).looked).toEqual([]);
  });

  it("offers her words to try only while she has not said them", async () => {
    const offers = await said(PARTED, made([[], []]));
    expect(offers.again?.line).toBe(check.try_saying);
    const says = await said(`${check.try_saying} Goodbye.`, made([[], []]));
    expect(says.again).toBeUndefined();
    expect(says.text).toMatch(left);
    expect(says.text).not.toContain(check.try_saying);
  });

  it("counts her last words among her turns after his claim", async () => {
    // One turn of hers followed it at his leave, and two must before she is told that she left the answer out.
    const late = conversationLines(TALK).indexOf("Member: I would read Luke with you, perhaps.");
    expect((await said(PARTED, made([[], []], { at: late, turnsAfter: 1 }))).text).toMatch(left);
  });

  it("is said with the member's goodbye when the coach hands over parts of the ending and then stops", async () => {
    const stops = { ...reply([]), stop_reason: "end_turn", content: [] } as unknown as CoachResponse;
    const got = await said(POINT, made([[WORKED], []]), [[], []], [reply(["end"]), stops]);
    expect(got.text).toMatch(/^<member>/);
    expect(got.text).toContain(check.answer);
    expect(got.asked).toBe(2);
  });

  it("is said though the coach refuses or fails after her goodbye", async () => {
    const answers: (() => Promise<CoachResponse>)[] = [async () => ({ ...reply([]), stop_reason: "refusal", content: [] }) as unknown as CoachResponse, async () => { throw new Error("the coach is down"); }];
    for (const answer of answers) {
      let there = () => {};
      const later = new Promise<void>((go) => (there = go));
      const models = coachWith(() => {}, offered, "islam", async () => { setTimeout(there, 20); return answer(); }, async () => [[], []]);
      let looks = 0;
      const got = await models.coach([...TALK, hers(PARTED)], () => {}, true, undefined, async (enough) => { if (!looks++) return null; await later; return made([[], []])(enough); });
      expect(got.text).toContain(check.answer);
    }
  });

  it("ends what he is saying and doing beside it once it is taken", async () => {
    let there = () => {}, asked = 0;
    const later = new Promise<void>((go) => (there = go));
    const models = coachWith(() => {}, offered, "islam", async (_m, onText) => {
      if (asked++ === 0) return reply(["answer"]);
      there();
      await new Promise((r) => setTimeout(r, 20));
      onText("<member>One more thing.</member>");
      return reply(["check"]);
    }, async () => [[], []]);
    let heard = "", looks = 0;
    const got = await models.coach([...TALK, hers(POINT)], (t) => (heard += t), true, undefined, async (enough) => { if (!looks++) return null; await later; return made([[WORKED], []])(enough); });
    await models.settled!();
    expect(heard.trim()).toBe(got.text);
    expect(got.text).not.toContain("One more thing");
    expect(asked).toBe(2);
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
    "I'd have to look at it more closely. I need to get moving, though.",
    "I can do that. I'll read John six again this week, and we can talk next time.",
    // As the website says a leave the scene rules out (practice-parting-in-scene.test.ts).
    "I'm afraid I have to stop here now.",
    "I'll stop here now.",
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
