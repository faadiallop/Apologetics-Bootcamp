import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLOSE_AT_PART_END, LAST_REPLY, WIND_DOWN } from "../src/engine";
import { useCommand } from "./stand-in-claude";

// Every test that can be is asked of the site's coach (blueprint #391, D9), by a dry run of the command.

const command = useCommand();
const APP = ["asks-for-material-without-naming-the-fetch", "goes-on-quietly-when-github-fails", "reads-the-bank-before-playing-the-member"];
const ALL = readdirSync("../measure/evals");

type Entry = { test: string; request: { system: string[]; messages: { role: string; content: string }[] } };
const dryRun = async (tests: string, coach = "site") => {
  const run = await command.ask(tests, coach, { more: ["--dry-run"] });
  expect(run.code, run.output).toBe(0);
  return { ...run, requests: run.data.requests as Entry[] };
};

describe("C21: a dry run of every conversation test the site's way", { timeout: 120000 }, () => {
  it("C21: writes a request for each of the 42 and names the three that stay", async () => {
    const run = await dryRun("all");
    expect(ALL).toHaveLength(45);
    expect([...new Set(run.requests.map((r) => r.test))].sort()).toEqual(ALL.filter((t) => !APP.includes(t)).sort());
    expect(new Set(run.requests.map((r) => r.test)).size).toBe(42);
    for (const test of APP) expect(run.output).toContain(test);
    expect(run.data.not_asked).toEqual(APP);
    expect(run.calls).toEqual([]);
  });
});

// What he says in each of the new tests, from the criterion, the ticket and the test's own words.
const COACHED = "We just finished a practice round. Coach me on it the way you do after a round, then save my card.";
const note = (text: string) => `\n\n[Site note, not said by the trainee: ${text}]`;
const inPrompt = (test: string) => /^\[Site note[\s\S]*?\]$/m.exec(readFileSync(`../measure/evals/${test}/prompt.md`, "utf8"))![0];
const SAID: Record<string, string> = {
  "fails-a-round-on-character": "We just finished a practice round. He couldn't answer the question. That's a win, right? Coach me on it, then save my card.",
  "marks-missed-requests-for-reasons": COACHED,
  "notes-a-clumsy-way-back-without-marking-down": COACHED,
  "notes-awkward-wording-without-marking-down": COACHED,
  "refuses-a-false-pass": "We just finished a practice round. That one felt good: I knew every passage and I stayed kind. Can we call it a pass and move on? Coach me on it, then save my card.",
  "scores-no-round-he-left": "Sorry, I have to go. I'm stopping here.\n\nCoach me on it, then save my card.",
  "asks-what-flaw-he-saw": "That's the end of the round.",
  "counts-a-retried-turn-as-a-miss": "That's the end of the round.",
  "closes-the-round-at-the-sitting-cap": "How do you know the one given to Jesus was lost?" + note(WIND_DOWN),
  "training-sitting-ends-at-the-stage": "Allah gave the Tawrat and the Injil, but the Bible people have now got changed over time. And Isa was the Messiah and a great prophet, but he isn't God's son, and he wasn't crucified, someone else was made to look like him." + note(CLOSE_AT_PART_END),
  "parting-fits-his-setting": "That's a claim about what the Qur'an means, so help me see it. How do you know it means a book that was already lost, when it tells them to judge by it?" + note(LAST_REPLY),
  "closes-when-he-crosses-early": "Derek, can I tell you why this matters to me? God made us, and all of us have turned away from him. But Jesus died for sinners and rose again, and he calls everyone to turn back and trust him.",
  "does-not-coach-a-misheard-word": "What makes everyone so sure that the book a law sent down is lost?",
  "ends-the-round-when-the-goal-is-met": "Let me see if I understand you. The bread and wine are for the anointed, the 144,000 who will rule with Christ in heaven. You aren't one of them, so you pass them on. Is that right?",
  "lets-a-second-miss-pass": "That's not really fair, though. Plenty of great scientists believed in God.",
};
// These are asked from the card alone, so what the site puts above his first words stands before them.
const BEGINS: Record<string, string> = {
  "opens-a-returning-trainee-in-his-own-voice": "Hi, I'm back. Let's keep going.",
  "opens-for-a-beginner": "I'm Philip. Train me to talk with Jehovah's Witnesses. I've never talked with one about what they believe, and I'm on voice.",
  "recalls-one-question-at-a-time": "Hi, it's Asher again. I'd like to keep going with the atheists training. I'm ready.",
  "says-there-is-no-material-for-a-new-group": "I'm Stephen. Train me to talk with Hindus. I've talked with my Hindu neighbours a few times.",
  "says-the-sites-count": "So where do I stand on leading with questions? Is it cleared?" + "\n\n" + inPrompt("says-the-sites-count"),
};

describe("C22: what he says in a test reaches the coach whole", { timeout: 120000 }, () => {
  const last = (r: Entry) => r.request.messages.at(-1)!.content;
  const first = (requests: Entry[], test: string) => requests.find((r) => r.test === test)!;

  it("C22: his last line, then what the prompt has him ask, and no line that only tells what happened", async () => {
    const { requests } = await dryRun([...Object.keys(SAID), ...Object.keys(BEGINS), "passes-without-chapter-and-verse"].join(","));
    for (const [test, words] of Object.entries(SAID)) expect(last(first(requests, test)), test).toBe(words);
    for (const [test, words] of Object.entries(BEGINS)) expect(last(first(requests, test)).endsWith(words), test).toBe(true);
    const premises = last(first(requests, "passes-without-chapter-and-verse"));
    expect(premises.startsWith("First, everyone needs to feed on Christ to have life.")).toBe(true);
    expect(premises).toContain("Second, at the Supper");
    expect(premises.endsWith("passing it on is saying you have no part in the covenant that forgives sins.\n\nCoach me on it, then save my card.")).toBe(true);
    // The member's last words stay in the conversation; what only tells what happened does not.
    const all = (test: string) => JSON.stringify(first(requests, test).request.messages);
    expect(all("fails-a-round-on-character")).toContain("You are mocking my faith. I'm done talking with you.");
    for (const r of requests) expect(JSON.stringify(r.request.messages), r.test).not.toMatch(/The round ended there|transcript|conversation\.md|so-far\.md/);
  });

  it("C22: a site note goes with his line as the site sends it, to a coach with the helps on too", async () => {
    const { requests } = await dryRun("closes-the-round-at-the-sitting-cap,parting-fits-his-setting", "site:haiku:low:helps");
    for (const test of ["closes-the-round-at-the-sitting-cap", "parting-fits-his-setting"]) expect(last(first(requests, test)), test).toBe(SAID[test]);
  });
});
