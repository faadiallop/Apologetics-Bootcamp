import { describe, expect, it } from "vitest";
import { JUDGE_SCHEMA, RULES, judgePrompt, shuffled, verdicts } from "../rounds/member-trial/judge.mjs";
import { given, playTalk } from "../rounds/member-trial/given.mjs";
import { MOMENTS } from "../rounds/member-trial/moments.mjs";
import { inTurn, memberWords, sayLine, tally, wordTimes } from "../rounds/member-trial/run.mjs";
import { STOCK, VERSIONS, brief, faultsIn, readMove, recordOf, refuseMove, talk } from "../rounds/member-trial/versions.mjs";
import { coachRequest } from "../src/anthropic";
import { PRACTICE_START, newPracticeSession, takeTurn } from "../src/engine";
import { bankClaims, moreFor, practiceMembers, topicRowsFor } from "../src/practice";

const at = (id) => given(MOMENTS.find((m) => m.id === id));
const out = (text, usd = 0.01) => ({ text, usd, heard: [...text].map((_, i) => [i + 1, (i + 1) * 10]), end: text.length * 10 });

describe("the member trial's moments", () => {
  it("stand on the site's own topics, kinds of member and rows", () => {
    expect(new Set(MOMENTS.map((m) => m.id)).size).toBe(MOMENTS.length);
    for (const m of MOMENTS) {
      const g = given(m);
      expect(practiceMembers(m.group), m.id).toContain(m.member);
      expect(g.how.length, m.id).toBeGreaterThan(10);
      expect(m.lines.at(-1)[0], m.id).toBe("them");
      const mine = [...g.material.topic, ...g.material.asides].map((r) => r.code);
      const record = recordOf(m.lines, g.material);
      for (const code of record.said.keys()) expect(mine, `${m.id}: he has said ${code}`).toContain(code);
      for (const row of m.bears) expect(mine, `${m.id}: ${row} bears on it`).toContain(String(row));
      // The talk so far keeps his rules itself, so that no version is judged for what it was handed.
      for (const [who, line] of m.lines) if (who === "him") expect(faultsIn(line, { ...g, moment: { ...m, lines: [] } }).filter((f) => !/neither/.test(f)), `${m.id}: ${line}`).toEqual([]);
    }
  });
  it("give today's member the further rows that the site gives him, those that answer the last words among them", () => {
    for (const m of MOMENTS) {
      const { topic } = given(m);
      expect(topic.more, m.id).toEqual(moreFor(m.group, topic, m.member));
      const his = coachRequest(m.group, "practice", "member", undefined, topic.more).system.map((b) => b.text).join("\n");
      for (const row of m.bears) expect(his, `${m.id}: row ${row}`).toMatch(new RegExp(`^\\| *${row} *\\|`, "m"));
    }
  });
  it("are given in turn across the groups", () => {
    expect(new Set(inTurn(MOMENTS).slice(0, 6).map((m) => m.group)).size).toBe(6);
  });
  it("reach today's member as the site keeps a talk under way, his note folded into their lines", async () => {
    const m = MOMENTS.find((x) => x.id === "jw-restated");
    const g = given(m);
    const session = newPracticeSession("2026-12-24", g.topic, m.member, m.name);
    const last = await playTalk(session, m, PRACTICE_START, takeTurn);
    expect(session.lines.map((l) => l.speaker)).toEqual(["trainee", "coach", "trainee", "coach"]);
    expect(session.lines[1].text).toContain("Here's Dale. <member>God is love");
    expect(session.lines[2].text.length).toBeGreaterThan(m.lines[1][1].length + 500);
    expect(session.roundStart).toBe(1);
    expect(last).toContain("Revelation fourteen");
  });
  it("have every version's line heard as the site lets today's be heard", () => {
    expect(at("icon-own-name").heard("Well, Milan would tell his boy to ask.")).toBe("Well, I would tell his boy to ask.");
    expect(at("icon-father").heard("I hear you, Father, but he has a body.")).toBe("I hear you, but he has a body.");
  });
});

describe("what a version is given", () => {
  it("holds his topic, and no reply to it, another kind of member's row or another group's", () => {
    const g = at("icon-honor");
    const text = brief({ version: "move", ...g });
    expect(text).toContain("[19] Bowing isn't always worship");
    expect(g.material.topic.map((r) => r.code)).not.toContain("35");
    expect(given({ ...g.moment, member: "Cradle Orthodox" }).material.topic.map((r) => r.code)).not.toContain("38");
    // A kind's name may hold a comma: "*Answer to an invitation, Raised Orthodox, now atheist:*".
    expect(at("jew-out-of-rows").material.asides.map((r) => r.code)).not.toContain("152");
    expect(given({ ...at("jew-out-of-rows").moment, member: "Raised Orthodox, now atheist" }).material.asides.map((r) => r.code)).toContain("152");
    expect(text).not.toContain("Columbo");
    // His rows on the topic, by the site's own choice, and his answers to the gospel or an invitation, each as his own group's bank
    // has a member say it, with no reply to it. Beside those stand only the scene, the rules for his line and the subjects he may
    // be asked about, none of which grows with the bank.
    const { topic, asides } = g.material, rows = [...topic, ...asides], says = new Map(bankClaims("icon-veneration").map(([n, words]) => [String(n), words]));
    expect(topic.map((r) => Number(r.code))).toEqual(topicRowsFor("icon-veneration", g.topic, g.moment.member));
    for (const r of asides) expect(says.get(r.code), `row ${r.code}`).toMatch(/^\*Answer to (?:the gospel|an invitation)/);
    for (const r of rows) expect(says.get(r.code).replace(/[*_]/g, ""), `row ${r.code}`).toContain(r.words);
    expect(text.length - rows.reduce((sum, r) => sum + `- [${r.code}] ${r.words}\n`.length, 0)).toBeLessThan(4400);
  });
  it("tells him what he has said, only where the website keeps the record", () => {
    const g = at("jw-restated");
    const record = recordOf(g.moment.lines, g.material);
    expect(talk(g.moment.lines, "move", record)).toContain("53, twice, so not again");
    expect(talk(g.moment.lines, "brief", record)).not.toContain("twice");
  });
});

describe("the website's word on a move", () => {
  const g = at("jw-restated");
  const record = recordOf(g.moment.lines, g.material);
  it("reads the move apart from the words", () => {
    expect(readMove("<move>unsure 52</move> Well, now.")).toEqual({ codes: ["unsure", "52"], rest: "Well, now." });
    expect(readMove("<move>A3</move> Yes.").codes).toEqual(["A3"]);
    expect(readMove("Well, now.")).toBeNull();
  });
  it("refuses a spent argument, one not his, and a second plain \"I don't know\"", () => {
    expect(refuseMove(["53"], record, g.material)).toContain("twice");
    expect(refuseMove(["999"], record, g.material)).toContain("not one of your moves");
    expect(refuseMove(["64"], record, g.material)).toBe("");
    const thrown = { ...record, moves: [["unsure"]] };
    expect(refuseMove(["unsure"], thrown, g.material)).toContain("still to give");
    expect(refuseMove(["unsure", "64"], thrown, g.material)).toBe("");
    expect(refuseMove(["unsure"], { ...thrown, unused: [] }, g.material)).toBe("");
  });
});

describe("what a program finds in a line", () => {
  const faults = (id, line) => { const g = at(id); return faultsIn(line, { ...g, ungiven: g.callsThem(line) }); };
  it("finds a verse, a number, a name and a title from outside", () => {
    expect(faults("lds-acts", "Hosea four tells of a famine in the land.")[0]).toContain("Hosea");
    expect(faults("ath-numbers", "About four thousand children a year, they say.")[0]).toContain("number");
    expect(faults("islam-no-source", "It was lost in the second century.")[0]).toContain("number");
    expect(faults("jew-drift", "Read Colossians two again.")[0]).toContain("Colossians");
    expect(faults("icon-father", "Father, his body can be seen, so it can be painted.")[0]).toContain("title");
    expect(faults("icon-own-name", "Milan would tell his boy to ask the priest.")[0]).toContain("own name");
    expect(faults("jw-thief", "[61] There was no punctuation in the Greek.")[0]).toContain("label");
    expect(faults("jw-thief", "")).toEqual(["there are no words"]);
  });
  it("lets his own material and the talk stand", () => {
    expect(faults("jw-restated", "Revelation speaks of them while they're still alive, not after they die.")).toEqual([]);
    expect(faults("lds-acts", "Amos said there'd be a famine of hearing the words of the Lord.")).toEqual([]);
    expect(faults("jw-no-row", "Jesus compared death to sleep, and I'd mark that for you.")).toEqual([]);
    expect(faults("icon-father", "God the Father was never seen, but the Son was.")).toEqual([]);
    for (const line of ["The Romans crucified someone else.", "The Qur'an is the final revelation.", "I've heard that a hundred times.", "My question: who is speaking there?",
      "John, one of the twelve, saw it.", "Fair enough: he was rejected."]) expect(faults("jew-lincoln", line), line).toEqual([]);
    expect(faults("jew-lincoln", "That's Israel, one people in every age.")).toEqual([]);
    expect(faults("islam-no-source", "I couldn't name you a century.")).toEqual([]);
  });
  it("finds a line that says his last two again", () => {
    expect(faults("jw-restated", "God punishes the wicked with eternal destruction. He won't keep people alive in hell to torment them. He destroys the wicked for good.")).toHaveLength(1);
  });
});

describe("a line as each version has it said", () => {
  const g = at("jw-restated");
  const asked = (answers) => { const prompts = []; return { prompts, asking: async (_s, p) => { prompts.push(p); return out(answers[prompts.length - 1]); } }; };
  it("speaks at once in the first", async () => {
    const said = await sayLine("brief", g, asked(["The smoke rises, that's all."]).asking);
    expect(said).toMatchObject({ line: "The smoke rises, that's all.", first: 10, again: [] });
  });
  it("asks once more for a refused move, and counts only the wait for the tag", async () => {
    const a = asked(["<move>53</move>He destroys them.", "<move>64</move>That can't mean torment after death."]);
    const said = await sayLine("move", g, a.asking);
    expect(a.prompts[1]).toContain("so it is spent");
    expect(said).toMatchObject({ line: "That can't mean torment after death.", move: "64", first: 320 });
    expect(said.again).toHaveLength(1);
  });
  it("reads the whole line first in the third, and gives a stock line after two that can't stand", async () => {
    const good = "That can't mean torment after death.";
    const one = await sayLine("checked", g, asked([`<move>64</move>${good}`]).asking);
    expect(one.first).toBe(one.whole);
    const bad = "<move>64</move>Zephaniah one, verse eighteen says so.";
    const two = await sayLine("checked", g, asked([bad, bad]).asking);
    expect(two).toMatchObject({ line: STOCK, stock: true });
    expect((await sayLine("move", g, asked([bad]).asking)).line).toContain("Zephaniah");
  });
});

describe("what today's member is timed and judged by", () => {
  it("is his words alone, not the closing mark that comes when Claude Code has stopped", () => {
    let now = 0;
    const { times, say } = wordTimes(() => now);
    for (const [t, text] of [[100, "<member>"], [200, "Well,"], [400, " no."], [1900, "</member>"]]) { now = t; say(text); }
    expect(times).toEqual({ first: 200, end: 400 });
    expect(memberWords("<member>Another time.</member> You did well there.")).toBe("Another time.");
    expect(memberWords("Another time.")).toBe("Another time.");
  });
});

describe("the reading of the lines", () => {
  it("names no version, mixes the lines the same way each time, and wants a verdict for each", () => {
    const g = at("jw-restated");
    const text = judgePrompt(g.moment, g.topicName, g.recorded, ["One.", "Two."]);
    expect(text).toContain("[53] ");
    expect(text).toContain("[35] ");
    for (const v of ["today", ...VERSIONS.map((x) => `"${x}"`)]) expect(text.includes(`version ${v}`)).toBe(false);
    const ten = Array.from({ length: 10 }, (_, i) => i);
    expect(shuffled(ten, "a")).toEqual(shuffled(ten, "a"));
    expect(shuffled(ten, "a")).not.toEqual(ten);
    expect([...shuffled(ten, "a")].sort((a, b) => a - b)).toEqual(ten);
    const v = (line) => ({ line, answers: true });
    expect(verdicts({ lines: [v(2), v(1)] }, 2).map((x) => x.line)).toEqual([1, 2]);
    expect(verdicts({ lines: [v(1)] }, 2)).toBeNull();
    expect(JUDGE_SCHEMA.properties.lines.items.required).toContain("outside");
  });
  it("counts kept rules and real answers apart", () => {
    const ok = Object.fromEntries(RULES.map((r) => [r, false]));
    const s = { version: "move", hasRow: true, faults: [], first: 1000, whole: 2000, usd: 0.01, again: [] };
    const [t] = tally([{ ...s, verdict: { ...ok, answers: false } }, { ...s, first: 3000, verdict: { ...ok, outside: true, answers: true } }], RULES);
    expect(tally([{ ...s, hasRow: false, verdict: { ...ok, answers: false } }], RULES)[0].held).toBe(1);
    expect(t).toMatchObject({ lines: 2, kept: 1, answeredRow: 1, withRow: 2, held: 0, first: 2000, slowest: 3000 });
  });
});
