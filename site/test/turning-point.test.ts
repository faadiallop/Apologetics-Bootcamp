import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHECKED, coachRequest, coachWith } from "../src/anthropic";
import type { CoachResponse } from "../src/anthropic";
import { endingToSay } from "../src/ending";
import { END_REPLIES, backReply, judgeClaim, judgeEnd, newEnding, CLAIM_REPLIES } from "../src/ending-parts.mjs";
import { PRACTICE_TOPICS, bankClaims } from "../src/practice";
import type { GroupId } from "../src/card";
import { useFakeCoach } from "./fake-claude-code";
import { oneOf } from "./wordings";

// Blueprint #511, T6: the coaching names what moved the member and the one moment that stalled (D3, C15 to C17).

const { ending } = useFakeCoach();
const { talks } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "point-check-cases.json"), "utf8")) as { talks: Record<string, { lines: string[] }> };
const KARIM = talks.karim.lines;
const JONAH = "Jonah went into the fish alive and came out alive, so Jesus must have been alive in the tomb too.";
const base = { claim: JONAH, row: 36, next_words: "The soldier pierced Jesus' side", answer: "The sign Jesus named was the three days.", try_saying: "If we take his word on Jonah, do we take it on being killed?" };
const WORKED = "That's why I believe God raised him after he truly died.";
const THEN = "Because of what the Gospels show me about the body.";
const islamRows = () => new Map(bankClaims("islam"));
const begin = () => newEnding("Karim", "", [[36, islamRows().get(36)!]]);
const input = (extra: object = {}) => ({ ...base, row_says: islamRows().get(36)!, ...extra });

describe("C15: the pair of the trainee's line and the member's words straight after it", () => {
  it("is taken when the line is hers and the words are in his very next line, and is said line then words", () => {
    const state = begin();
    expect(judgeClaim(state, input({ moved: WORKED, moved_then: THEN }), KARIM)).toBe("taken");
    expect(state.claim).toMatchObject({ moved: WORKED, movedThen: THEN });
    state.answer = { reply: "" };
    expect(judgeEnd(state, { worked: "What makes you think he was only wounded and recovered", next_topic: "crucifixion", next_member: "Street apologist (dawah)" }, KARIM)).toBe("taken");
    const said = endingToSay("islam", { claim: state.claim as never, outcome: "unsure", end: state.end! });
    expect(said).toContain(`"${WORKED}"`);
    expect(said).toContain(`"${THEN}`);
    expect(said.indexOf(WORKED)).toBeLessThan(said.indexOf(THEN));
    expect(said).not.toContain("What makes you think he was only wounded");
  });

  it("goes back once when the line is not hers or his words are not in the line next to it, then is left out and the line that worked is named", () => {
    for (const bad of [{ moved: "I never said this line at all, Karim.", moved_then: THEN }, { moved: WORKED, moved_then: "Five hundred, yes, Paul says that." }, { moved: WORKED, moved_then: "" }]) {
      const state = begin();
      expect(judgeClaim(state, input(bad), KARIM), JSON.stringify(bad)).toBe("not theirs");
      expect(state.claim).toBeNull();
      expect(backReply(state, "not theirs", CHECKED, CLAIM_REPLIES)).toContain(CHECKED.notTheirs.split("[")[0]);
      expect(judgeClaim(state, input(bad), KARIM)).toBe("taken");
      expect(state.claim).toMatchObject({ moved: "", movedThen: "", quote: expect.stringContaining("Jonah went into the fish") });
      state.answer = { reply: "" };
      judgeEnd(state, { worked: "What makes you think he was only wounded and recovered", next_topic: "crucifixion", next_member: "Street apologist (dawah)" }, KARIM);
      const said = endingToSay("islam", { claim: state.claim as never, outcome: "unsure", end: state.end! });
      expect(said).toMatch(new RegExp(oneOf("worked", '"What makes you think he was only wounded and recovered, rather than raised?"')));
    }
  });

  it("names a line that worked, as today, when no line moved him", () => {
    const state = begin();
    expect(judgeClaim(state, input({ moved: "", moved_then: "" }), KARIM)).toBe("taken");
    expect(state.claim).toMatchObject({ moved: "", movedThen: "" });
  });

  it("goes back once for her next words that are not hers or not in her turn right after his claim, then leaves them out", () => {
    for (const next_words of ["The soldier stabbed him in his side, says John", "which Gospel actually says Jesus survived the cross"]) {
      const state = begin();
      expect(judgeClaim(state, input({ next_words }), KARIM), next_words).toBe("not theirs");
      expect(judgeClaim(state, input({ next_words }), KARIM)).toBe("taken");
      expect(state.claim).toMatchObject({ next: "", quote: expect.stringContaining("Jonah went") });
    }
  });

  it("is said through the bridge's tool calls: sent back once, then left out", async () => {
    const lines = KARIM.slice(0, 9);
    const history = lines.map((l) => {
      const [, who, text] = l.match(/^(Trainee|Member): ([\s\S]*)$/)!;
      return who === "Member" ? { role: "assistant" as const, content: `<member>${text}</member>` } : { role: "user" as const, content: text };
    });
    const bad = { tool: "check_point", input: { ...base, moved: "I never said this line at all, Karim.", moved_then: THEN } };
    const end = { tool: "end_practice", input: { worked: "What makes you think he was only wounded and recovered", next_topic: "crucifixion", next_member: "Street apologist (dawah)" } };
    const got = await ending([[[bad], [bad], [end]]], history, "none", "islam");
    expect(got.replies.map(([name]) => name)).toEqual(["check_point", "check_point", "end_practice"]);
    expect(got.replies[0][1]).toContain(CHECKED.notTheirs.split("[")[0]);
    expect(got.replies[1][1]).toBe(CHECKED.taken);
    expect(got.reply.text).not.toContain("I never said this line");
  }, 30000);
});

describe("C16: an answer given as the bank's comes from the row the coach names and copies from", () => {
  const groups = Object.keys(PRACTICE_TOPICS) as GroupId[];
  const talkFor = (group: GroupId) => {
    const rows = bankClaims(group);
    const [row, cell] = rows.find(([, c]) => c.split(/\s+/).length >= 6)!;
    const other = rows.find(([n]) => n !== row)![1];
    const lines = [`Member: ${cell}`, "Trainee: I see what you mean.", "Member: Let me say it another way.", "Trainee: What would convince you?"];
    return { rows, row, cell, other, lines };
  };

  it("goes back once for a row that is not there, or words not copied from it, and the second time leaves the answer out, for every group", () => {
    for (const group of groups) {
      const { rows, row, cell, other, lines } = talkFor(group);
      const claim = { claim: cell, answer: "The row's answer.", try_saying: "A line to try." };
      for (const [name, given, why] of [["no row", { row: 999999, row_says: cell }, "no row"], ["not copied", { row, row_says: other }, "not that row"]] as const) {
        const state = newEnding("", "", rows);
        expect(judgeClaim(state, { ...claim, next_words: "", ...given }, lines), `${group}: ${name}`).toBe(why);
        expect(state.claim).toBeNull();
        expect(judgeClaim(state, { ...claim, next_words: "", ...given }, lines), `${group}: ${name}`).toBe("taken");
        expect(state.claim, `${group}: ${name}`).toMatchObject({ answer: "", trySaying: "" });
        expect(state.claim && state.claim.quote).toContain(cell.split(/\s+/).slice(0, 4).join(" ").replace(/[^\w ]/g, "").split(" ")[0]);
      }
      const ok = newEnding("", "", rows);
      expect(judgeClaim(ok, { ...claim, next_words: "", row, row_says: cell }, lines), group).toBe("taken");
      expect(ok.claim, group).toMatchObject({ answer: "The row's answer." });
    }
  });

  it("says no answer of a row that was left out, and nothing of the trainee leaving it out", () => {
    const { rows, cell, lines } = talkFor("islam");
    const state = newEnding("", "", rows);
    const bad = { claim: cell, row: 999999, row_says: cell, next_words: "", answer: "An answer from nowhere.", try_saying: "Try this." };
    judgeClaim(state, bad, lines);
    judgeClaim(state, bad, lines);
    state.answer = { reply: "" };
    judgeEnd(state, { worked: "What would convince you?", next_topic: "crucifixion", next_member: "Street apologist (dawah)" }, lines);
    const said = endingToSay("islam", { claim: state.claim as never, outcome: "unsure", end: state.end! });
    expect(said).not.toContain("An answer from nowhere");
    expect(said).not.toMatch(/left out|have ready/);
  });

  it("is sent back through the bridge's tool calls, and the second time the answer is left out", async () => {
    const { cell, lines } = talkFor("islam");
    const history = lines.map((l) => {
      const [, who, text] = l.match(/^(Trainee|Member): ([\s\S]*)$/)!;
      return who === "Member" ? { role: "assistant" as const, content: `<member>${text}</member>` } : { role: "user" as const, content: text };
    });
    const bad = { tool: "check_point", input: { claim: cell, row: 999999, row_says: cell, next_words: "", answer: "An answer from nowhere.", try_saying: "Try this." } };
    const end = { tool: "end_practice", input: { worked: "What would convince you?", next_topic: "crucifixion", next_member: "Street apologist (dawah)" } };
    const got = await ending([[[bad], [bad], [end]]], history, "none", "islam");
    expect(got.replies[0][1]).toContain(CHECKED.noRow.split("[")[0]);
    expect(got.replies[1][1]).toBe(CHECKED.taken);
    expect(got.reply.text).not.toContain("An answer from nowhere");
  }, 30000);
});

describe("C17: she is told she left a row's answer out only after two turns and no line of hers that gives it", () => {
  const tools = new Set(coachRequest("islam", "practice").tools.map((t) => t.name));
  const row = islamRows().get(36)!;
  const use = (name: string, inp: object) => ({ type: "tool_use" as const, id: Math.random().toString(36), name, input: inp });
  const reply = (...content: object[]) => ({ model: "m", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "tool_use", content }) as unknown as CoachResponse;
  const history = (lines: string[]) => lines.map((l) => {
    const [, who, text] = l.match(/^(Trainee|Member): ([\s\S]*)$/)!;
    return who === "Member" ? { role: "assistant" as const, content: `<member>${text}</member>` } : { role: "user" as const, content: text };
  });
  const whole = async (lines: string[], found: string[][]) => {
    const claim = { claim: JONAH, row: 36, row_says: row, next_words: "", answer: "The sign Jesus named was the three days.", try_saying: "Do we take his word on Jonah?" };
    const plays = [use("answer_last_words", { reply: "I would need to think about that." }), use("check_point", claim), use("end_practice", { worked: "What would count as evidence for you?", next_topic: "crucifixion", next_member: "Street apologist (dawah)" })];
    let n = 0;
    const got = await coachWith(() => {}, tools, "islam", async () => reply(plays[n++]), async () => found).coach(history(lines), () => {});
    return got.text;
  };
  const left = new RegExp(oneOf("left").replace(/\)$/, "|Here's what you left out\\.)"));
  const ready = new RegExp(oneOf("ready"));

  const TWO = [`Member: ${JONAH}`, "Trainee: But the Gospels say he died.", "Member: Paul was not there at all, my friend.", "Trainee: What would count as evidence for you?"];
  const ONE = ["Member: Paul was not there at all, my friend.", "Trainee: But the Gospels say he died.", `Member: ${JONAH}`, "Trainee: What would count as evidence for you?"];
  const TIMED = ["Member: Paul was not there at all, my friend.", "Trainee: But the Gospels say he died.", `Member: ${JONAH}`, "Trainee: Time out. What could I ask here?", "Trainee: What would count as evidence for you?"];

  it("says she left it out when both searches find none and two of her turns came after the moment", async () => {
    const text = await whole(TWO, [[], []]);
    expect(text).toMatch(left);
    expect(text).not.toMatch(ready);
  });

  it("gives it as an answer to have ready when fewer than two of her turns came after, time-outs aside", async () => {
    for (const lines of [ONE, TIMED]) {
      const text = await whole(lines, [[], []]);
      expect(text).toMatch(ready);
      expect(text).not.toMatch(left);
    }
  });

  it("gives it as an answer to have ready when a search finds it in a line of hers", async () => {
    const text = await whole(TWO, [["But the Gospels say he died."], []]);
    expect(text).toMatch(ready);
    expect(text).not.toMatch(left);
  });
});

describe("the check_point tool", () => {
  it("asks for the pair of lines and says what a stalled moment is", () => {
    const tool = coachRequest("islam", "practice").tools.find((t) => t.name === "check_point")!;
    const props = Object.keys((tool.input_schema as { properties: object }).properties);
    expect(props).toEqual(expect.arrayContaining(["moved", "moved_then", "claim", "next_words", "row", "row_says"]));
    expect(tool.description).toMatch(/stalled/i);
  });
});

void END_REPLIES;
