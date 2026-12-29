import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { coachWith, makeBridgeModels, makeModels } from "../src/anthropic";
import { GROUP_IDS } from "../src/card";
import type { GroupId } from "../src/card";
import { LAST_REPLY, START_MARKED, TIME_OUT_HINT, newPracticeSession, note, takeTurn } from "../src/engine";
import type { Session } from "../src/engine";
import { GROUPS } from "../src/materials";
import type { More } from "../src/materials";
import { PRACTICE_TOPICS, practiceMembers, practiceStart } from "../src/practice";
import skill from "../../skills/apologetics-boot-camp/SKILL.md";
import sharedBank from "../../skills/apologetics-boot-camp/sops/20-response-bank.md";
import rules from "../fetched/thought-and-word-rules.md";
import instructions from "../prompts/practice-on-the-site.md";

// Release run 51723506915 (atheists, both tries): the member said, before the trainee had, "a man who refuses mercy all his
// life isn't the one being unforgiving" and "letting a child's killer go", which stand only in the bank's replies to rows 99
// and 98. A rule told him not to, and the replies were in his sight at every line. So a call for a line of his holds none of
// them. Every call here is the request the site itself sends, turn by turn.

const cells = (line: string) => (line.startsWith("|") ? line.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim()) : []);

/** A group's material parted here from the files themselves: what its member says, and all that is the trainee's or the
 *  coach's. Of the further responses a practice has some (more), and the replies to the rest are for neither of its two. */
function parted(group: GroupId, more: More) {
  const { bank, sop } = GROUPS[group];
  const [first, ...later] = bank.trim().split(/\n(?=## )/);
  const further = GROUPS[group].more!.trim();
  const rowsIn = (text: string) => text.split("\n").map(cells).filter((c) => /^\d+$/.test(c[0] ?? ""));
  const has = new Set([...more.every, ...more.here]);
  const rows = [...rowsIn(first), ...rowsIn(further).filter((c) => has.has(Number(c[0])))];
  const named = (source: string) => source.replace(/\s*\(\[[\w-]+(?:\.[\w-]+)+\]\([^)]*\)\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1"); // a source as he is given it, without its web address
  const section = sop.slice(sop.indexOf("### B′. Their answers")).split(/\n(?=#{1,3} )/)[0];
  const answers = section.split("\n").map(cells).filter((c) => c.length > 1 && !/^(?:They say|-+)$/.test(c[0]));
  const headings = [first, further].map((text) => text.split("\n").filter((l) => !/^\| *\d+ *\|/.test(l)).join("\n"));
  return {
    his: [...headings, ...rows.flatMap((c) => [c[0], c[1], named(c[2])]), ...answers.map((c) => c[0])],
    replies: rows.map((c) => c[3]),
    notHis: [...rows.map((c) => c[3]), ...later, ...answers.flatMap((c) => c.slice(1))],
    left: rowsIn(further).filter((c) => !has.has(Number(c[0]))).map((c) => c[3]),
  };
}

const RUN = 6;
const runs = (text: string) => {
  const w = text.toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}']+/gu) ?? [];
  return new Set(w.slice(0, Math.max(0, w.length - RUN + 1)).map((_, i) => w.slice(i, i + RUN).join(" ")));
};

type Sent = { system: { text: string; cache_control?: object }[]; tools: object[]; cache_control?: object; messages: { role: string; content: unknown }[] };
type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: object };
const says = (text: string): Block[] => [{ type: "text", text }];
const use = (name: string, input: object): Block => ({ type: "tool_use", id: "t" + Math.random().toString(36).slice(2), name, input });

function answered(blocks: Block[]) {
  const events: [string, object][] = [["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }]];
  blocks.forEach((b, index) => {
    if (b.type === "text") events.push(["content_block_start", { index, content_block: { type: "text", text: "" } }], ["content_block_delta", { index, delta: { type: "text_delta", text: b.text } }]);
    else events.push(["content_block_start", { index, content_block: { ...b, input: {} } }], ["content_block_delta", { index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } }]);
    events.push(["content_block_stop", { index }]);
  });
  events.push(["message_delta", { delta: { stop_reason: blocks.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } }], ["message_stop", {}]);
  return new Response(events.map(([type, body]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
}

let plays: Block[][] = [];
let sent: Sent[] = [];
beforeEach(() => {
  plays = [];
  sent = [];
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => { sent.push(JSON.parse(init.body)); return answered(plays.shift() ?? says("<member>Go on.</member>")); });
});
afterEach(() => vi.unstubAllGlobals());

const HINT = "Who pays when a debt is let go?";
const LINES = ["Why do you say so?", "What would show you?", "Who told you that?"];
const LEAVE = "I should get going now.";
const CHECK = { claim: "It is so, as I said to you before.", row: 1, row_says: "", next_words: "", moved: "", moved_then: "", answer: "An answer.", own_answer: "", rests_on: "", try_saying: "A line." };
const ENDING = [use("check_point", CHECK), use("end_practice", { worked: LINES[0], next_topic: "x", next_member: "y" })];

/** A practice through the site's own turns: each call it sends, by what it is for, and the further rows it was given. */
async function practice(group: GroupId) {
  const start = practiceStart(group, { topic: PRACTICE_TOPICS[group][0].id, member: practiceMembers(group)[0] }, () => 0);
  if ("error" in start) throw new Error(start.error);
  const { topic, member } = start;
  const models = makeModels("a-key", group, () => {}, "practice", undefined, undefined, undefined, undefined, topic.more);
  const session: Session = newPracticeSession("2026-12-25", topic, member, "Omar");
  const turn = async (text: string, ...answers: Block[][]) => {
    plays = answers;
    const from = sent.length;
    await takeTurn(session, text, models);
    return sent.slice(from);
  };
  const [opening] = await turn("[Site note, not said by the trainee: begin.]", [...says("You are at a stall. Here's Omar. <member>It is so, as I said to you before.</member>"), use("start_practice", {})]);
  const [line] = await turn(LINES[0], says("<member>Because it is.</member>"));
  const [timeOut] = await turn("Time out.", says(`Time out. Coach here. Try asking him, "${HINT}" Back to Omar.`));
  const [after] = await turn(LINES[1], says("<member>I'd have to think.</member>"));
  const [last] = await turn(LINES[2], says(`<member>My father did. ${LEAVE}</member>`));
  plays = [ENDING];
  const from = sent.length;
  await models.prepare!([...session.lines.map((l) => ({ role: l.speaker === "trainee" ? ("user" as const) : ("assistant" as const), content: l.text }))], () => {});
  const [atHisLeave] = sent.slice(from);
  const saved = structuredClone(session);
  const [atGoodbye] = await turn("Thank you for talking with me. Goodbye.", ENDING);
  Object.assign(session, saved);
  const [hisAnswer, coaching] = await turn("Read it again, where it says he paid.", [use("answer_last_words", { reply: "I may read it." })], ENDING);
  return { his: { opening, line, after, last, hisAnswer }, coachs: { timeOut, atHisLeave, atGoodbye, coaching }, more: topic.more! };
}

const all = (s: Sent) => JSON.stringify([s.system.map((b) => b.text), s.messages, s.tools]).replace(/\\n/g, "\n").replace(/\\"/g, '"');

describe.each(GROUP_IDS)("a practice on %s, as the site asks for it", (group) => {
  it("gives a call for a line of his no word that is the trainee's or the coach's, and each call of the coach's all of them", async () => {
    const { his, coachs, more } = await practice(group);
    const material = parted(group, more);
    expect(material.replies.length).toBeGreaterThan(20);
    expect(material.left.length).toBeGreaterThan(20);
    // Verses and phrases that his own column has as well, and what the instructions to both say.
    const may = runs([...material.his, instructions, skill, rules, sharedBank].join("\n"));
    const notHis = (texts: string[]) => [...new Set(texts.flatMap((text) => [...runs(text)]))].filter((run) => !may.has(run));
    const never = notHis([...material.notHis, ...material.left]), hisCoachs = notHis(material.notHis);
    expect(hisCoachs.length).toBeGreaterThan(500);
    for (const [name, call] of Object.entries(his)) {
      const holds = runs(all(call));
      expect(never.filter((run) => holds.has(run)), name).toEqual([]);
    }
    for (const [name, call] of Object.entries(coachs)) {
      const text = call.system.map((b) => b.text).join("\n");
      const holds = runs(text);
      for (const reply of [...material.replies, ...material.his.slice(2)]) expect(text.includes(reply), `${name}: ${reply}`).toBe(true);
      expect(hisCoachs.filter((run) => !holds.has(run)).length, name).toBeLessThan(hisCoachs.length * 0.02);
    }
  });
});

describe("a time-out", () => {
  // The coach's call reads the whole talk afresh, so its hint is not also held until its last word: in a practice it was.
  it("has its hint heard as it comes, and the sitting's last reply held as before", async () => {
    const heard = async (message: string) => {
      const out: string[] = [];
      const coach = coachWith(() => {}, new Set(), "islam", async (_messages, onText) => {
        for (const piece of ["Time out. Coach here. ", "Try asking him, ", `"${HINT}" `, "Back to Omar."]) { onText(piece); out.push("|"); }
        return { model: "m", usage: {}, stop_reason: "end_turn", content: [{ type: "text", text: "" }] } as never;
      });
      await coach.coach([{ role: "user", content: message }], (text: string) => out.push(text));
      return out.join("");
    };
    expect((await heard("Time out." + note(TIME_OUT_HINT))).split("|")[0]).toContain("Time out. Coach here.");
    expect((await heard("Time out." + note(LAST_REPLY) + note(TIME_OUT_HINT))).split("|")[0]).toBe("");
    expect((await heard("Why?")).split("|")[0]).toBe("");
  });

  it("that ends the practice says none of the coach's own words, as before", async () => {
    const models = makeModels("a-key", "islam", () => {}, "practice");
    const session: Session = newPracticeSession("2026-12-25", PRACTICE_TOPICS.islam[0], practiceMembers("islam")[0], "Omar");
    const turn = async (text: string, ...answers: Block[][]) => { plays = answers; const out: string[] = []; await takeTurn(session, text, models, (t) => out.push(t)); return out.join(""); };
    await turn("[Site note, not said by the trainee: begin.]", [...says("You are at a stall. Here's Omar. <member>It is so, as I said to you before.</member>"), use("start_practice", {})]);
    for (const line of LINES) await turn(line, says("<member>It is so, as I said to you before.</member>"));
    const heard = await turn("Time out. I want to stop here.", [...says("Okay, let's stop. "), ENDING[0]], [...says("You did well. "), ENDING[1]]);
    expect(heard).not.toMatch(/Okay, let's stop|You did well/);
  });

  it("called before her first words to him, leaves the note that the start is marked for those words", async () => {
    const models = makeModels("a-key", "islam", () => {}, "practice");
    const session: Session = newPracticeSession("2026-12-25", PRACTICE_TOPICS.islam[0], practiceMembers("islam")[0], "Omar");
    const turn = async (text: string, ...answers: Block[][]) => { plays = answers; await takeTurn(session, text, models); return JSON.stringify(sent.at(-1)!.messages); };
    await turn("[Site note, not said by the trainee: begin.]", [...says("You are at a stall. Here's Omar. <member>It is so.</member>"), use("start_practice", {})]);
    await turn("Time out.", says(`Time out. Coach here. Try asking him, "${HINT}" Back to Omar.`));
    expect(await turn(LINES[0], says("<member>Because it is.</member>"))).toContain(START_MARKED);
    const next = await turn(LINES[1], says("<member>I'd have to think.</member>"));
    expect(next.split(START_MARKED).length - 1).toBe(1);
  });

  it("leaves nothing of itself in the member's next call, which goes on from the line before it", async () => {
    const { his, coachs } = await practice("atheism");
    expect(JSON.stringify(coachs.timeOut.messages)).toContain("they called time out");
    const next = JSON.stringify(his.after.messages);
    for (const gone of ["Time out", "Coach here", HINT, TIME_OUT_HINT.slice(0, 30)]) expect(next).not.toContain(gone);
    // His talk so far is the start of his next call word for word, so the API reads it from its cache.
    expect(his.after.messages.slice(0, his.line.messages.length)).toEqual(his.line.messages);
    expect(his.after.messages.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "user"]);
    // The coach is told of the hint he gave, and of which of her words were his.
    expect(JSON.stringify(coachs.coaching.messages)).toContain(HINT);
  });

  it("the site did not hear is answered by a hint without the replies, and leaves the member's talk too", async () => {
    const session = newPracticeSession("2026-12-25", PRACTICE_TOPICS.islam[0], "Layperson", "Omar");
    const models = makeModels("a-key", "islam", () => {}, "practice");
    plays = [says("You are at a stall. Here's Omar. <member>Your book was changed.</member>"), says(`Time out. Coach here. Try asking him, "${HINT}" Back to Omar.`)];
    await takeTurn(session, "[Site note, not said by the trainee: begin.]", models);
    expect((await takeTurn(session, "Coach, what could I ask him here?", models)).reply).toContain(HINT);
    await takeTurn(session, "Changed when?", models);
    expect(sent).toHaveLength(3);
    for (const call of sent) expect(call.system).toHaveLength(2);
    expect(JSON.stringify(sent[2].messages)).not.toMatch(/Coach here|what could I ask/);
  });
});

describe("the cache", () => {
  it("is one for the member and the coach: the coach's blocks begin with the member's, and come to no more than the API's four", async () => {
    const { his, coachs } = await practice("islam");
    for (const call of Object.values(his)) expect([call.system, call.tools]).toEqual([his.opening.system, his.opening.tools]);
    for (const call of Object.values(coachs)) {
      expect(call.system).toEqual(coachs.timeOut.system);
      // All but the rows for this conversation, which stand last for each, and for the coach with their replies.
      expect(call.system.slice(0, 2).map((b) => b.text)).toEqual(his.line.system.slice(0, 2).map((b) => b.text));
      expect(call.tools).toEqual(his.line.tools);
      expect(call.system.map((b) => b.cache_control)).toEqual([undefined, ...Array(3).fill({ type: "ephemeral", ttl: "1h" })]);
      expect(call.cache_control).toEqual({ type: "ephemeral" });
    }
  });

  it("does not hold the talk for the coach, so the talk he is given is without the rules at each line of the member's", async () => {
    const { his, coachs } = await practice("islam");
    expect(JSON.stringify(his.last.messages)).toContain("for the member's next line");
    for (const call of Object.values(coachs)) expect(JSON.stringify(call.messages)).not.toContain("for the member's next line");
    for (const line of LINES) expect(JSON.stringify(coachs.coaching.messages)).toContain(line);
    expect(JSON.stringify(coachs.coaching.messages.at(-1))).toContain("the website has said his answer to their last words, ");
  });
});

describe("the local bridge", () => {
  it("is asked for the member's line and for the coach's part apart, each with its own material and talk", async () => {
    const asked: { part?: string; aside: boolean; answer: string | null; system: string[]; messages: { content: string }[] }[] = [];
    const replies = [
      { text: "You are at a stall. Here's Omar. <member>Your book was changed.</member>" }, { text: `Time out. Coach here. Try asking him, "${HINT}" Back to Omar.` },
      { text: "<member>I don't know.</member>" }, { answered: "I may read it." }, { text: "" },
    ];
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      asked.push(JSON.parse(init.body));
      const said = replies[asked.length - 1];
      const content = "answered" in said ? [use("answer_last_words", { reply: said.answered })] : [{ type: "text", text: said.text }];
      return new Response([said, { done: { model: "m", usage: {}, stop_reason: "answered" in said ? "tool_use" : "end_turn", content } }].map((l) => JSON.stringify(l) + "\n").join(""));
    });
    const session = newPracticeSession("2026-12-25", PRACTICE_TOPICS.islam[0], "Layperson", "Omar");
    const models = makeBridgeModels("http://bridge.test", "s", "islam", () => {}, "practice");
    for (const text of ["[Site note, not said by the trainee: begin.]", "Time out.", "Changed when?", "Read it again, please."]) await takeTurn(session, text, models);
    expect(asked.map((a) => [a.part, a.answer])).toEqual([["member", null], ["coach", null], ["member", null], ["member", null], ["coach", "I may read it."]]);
    for (const a of asked) expect(a.system.join("\n").includes("group-replies-for-the-coach.md")).toBe(a.part === "coach");
    // Two messages more than his last: so the bridge goes on in the session it holds for him.
    expect(asked[2].messages).toHaveLength(asked[0].messages.length + 2);
    expect(JSON.stringify(asked[2].messages)).not.toMatch(/Coach here|Time out/);
  });
});
