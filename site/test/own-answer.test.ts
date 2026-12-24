import { describe, expect, it } from "vitest";
import { CHECKED, coachRequest, coachWith } from "../src/anthropic";
import type { CoachResponse } from "../src/anthropic";
import { judgeClaim, newEnding } from "../src/ending-parts.mjs";
import { PRACTICE_TOPICS, bankClaims, ownMaterial } from "../src/practice";
import type { GroupId } from "../src/card";
import { useFakeCoach } from "./fake-claude-code";
import { oneOf } from "./wordings";

// Blueprint #511, T7: where no bank row answers the stalled moment, the coach gives an answer of his own from the nearest
// rows, Scripture and "Their answers" (D4, C18 and C19). The website speaks each verse from the list of the Berean
// Standard Bible's text (site/verses/bsb.json), so the coach hands over only a reference.

const { ending } = useFakeCoach();
const groups = Object.keys(PRACTICE_TOPICS) as GroupId[];
const MOMENT = "Jesus got tired and fell asleep in the boat, so how can he be God?";
const LINES = [`Member: ${MOMENT}`, "Trainee: That is a fair question.", "Member: Then answer it, please.", "Trainee: What would count as an answer for you?"];
const none = { claim: MOMENT, row: 0, row_says: "", next_words: "", answer: "", try_saying: "Ask him what he means by tired.", moved: "", moved_then: "" };
const own = (rests_on: string[], extra: object = {}) => ({ ...none, own_answer: "He took on a human body, so he could be tired and still be the one who stills the storm.", rests_on: rests_on.join("\n"), ...extra });
/** A verse of the group's list, and a bank row of its bank, and the words of one of its "Their answers" rows. */
const firstVerse = (group: GroupId) => Object.keys(ownMaterial(group).verses)[0];
const begin = (group: GroupId) => newEnding("", "", bankClaims(group), [], ownMaterial(group));

describe("C18: an answer of the coach's own names what it rests on", () => {
  it("has a list of verses and a table of their answers for every group", () => {
    for (const group of groups) {
      const { verses, theirs } = ownMaterial(group);
      expect(Object.keys(verses).length, group).toBeGreaterThan(50);
      expect(theirs.length, group).toBeGreaterThan(3);
    }
  });

  it("is taken when it names a verse of the list, a bank row or a row of their answers, for every group", () => {
    for (const group of groups) {
      const { theirs } = ownMaterial(group);
      const row = bankClaims(group)[0][0];
      const cell = theirs[0].replace(/[*"“”]/g, "");
      for (const basis of [[firstVerse(group)], [`row ${row}`], [`their answers: ${cell}`]]) {
        const state = begin(group);
        expect(judgeClaim(state, own(basis), LINES), `${group} ${basis}`).toBe("taken");
        expect(state.claim, `${group} ${basis}`).toMatchObject({ row: 0, own: true, answer: expect.stringContaining("human body") });
      }
    }
  });

  it("goes back once when it names nothing or names what is not there, then the coaching goes on with no answer, for every group", () => {
    for (const group of groups) {
      for (const basis of [[], ["row 999999"], ["their answers: nothing of the kind is said in any row"]]) {
        const state = begin(group);
        expect(judgeClaim(state, own(basis), LINES), `${group} ${basis}`).toBe("no basis");
        expect(state.claim).toBeNull();
        expect(judgeClaim(state, own(basis), LINES), `${group} ${basis}`).toBe("taken");
        expect(state.claim, `${group} ${basis}`).toMatchObject({ answer: "", row: 0 });
        expect(state.claim).not.toHaveProperty("own", true);
      }
    }
  });

  it("lets him take another moment that a bank row answers when it goes back", () => {
    const state = begin("islam");
    expect(judgeClaim(state, own([]), LINES)).toBe("no basis");
    const cell = new Map(bankClaims("islam")).get(36)!;
    const lines = [...LINES, `Member: ${cell}`, "Trainee: Let me think."];
    expect(judgeClaim(state, { claim: cell, row: 36, row_says: cell, next_words: "", answer: "The row's answer.", try_saying: "A line.", moved: "", moved_then: "" }, lines)).toBe("taken");
    expect(state.claim).toMatchObject({ row: 36, answer: "The row's answer." });
  });

  it("is sent back through the bridge's tool calls, and the second time goes on with no answer", async () => {
    const history = LINES.map((l) => {
      const [, who, text] = l.match(/^(Trainee|Member): ([\s\S]*)$/)!;
      return who === "Member" ? { role: "assistant" as const, content: `<member>${text}</member>` } : { role: "user" as const, content: text };
    });
    const bad = { tool: "check_point", input: own([]) };
    const end = { tool: "end_practice", input: { worked: "What would count as an answer for you?", next_topic: "jesus-god", next_member: "Academic" } };
    const got = await ending([[[bad], [bad], [end]]], history, "none", "islam");
    expect(got.replies[0][1]).toContain(CHECKED.noBasis.split("[")[0]);
    expect(got.replies[1][1]).toBe(CHECKED.taken);
    expect(got.reply.text).not.toContain("human body");
    const good = { tool: "check_point", input: own(["John 1:14"]) };
    const spoken = await ending([[[good], [end]]], history, "none", "islam");
    expect(spoken.replies[0][1]).toBe(CHECKED.taken);
    expect(spoken.reply.text).toContain("human body");
    expect(spoken.reply.text).toContain("John 1:14");
    expect(spoken.reply.text).toContain("The Word became flesh");
  }, 30000);
});

describe("C19: the website says the verse's words from the list", () => {
  const tools = new Set(coachRequest("islam", "practice").tools.map((t) => t.name));
  const use = (name: string, inp: object) => ({ type: "tool_use" as const, id: Math.random().toString(36), name, input: inp });
  const reply = (...content: object[]) => ({ model: "m", usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: "tool_use", content }) as unknown as CoachResponse;
  const history = LINES.map((l) => {
    const [, who, text] = l.match(/^(Trainee|Member): ([\s\S]*)$/)!;
    return who === "Member" ? { role: "assistant" as const, content: `<member>${text}</member>` } : { role: "user" as const, content: text };
  });
  const endCall = use("end_practice", { worked: "What would count as an answer for you?", next_topic: "jesus-god", next_member: "Academic" });
  /** The whole ending as the website says it, and what the site sent back to each check_point. */
  async function whole(...claims: object[]) {
    const plays = [use("answer_last_words", { reply: "" }), ...claims.map((c) => use("check_point", c)), endCall];
    let n = 0;
    const sent: string[] = [];
    const got = await coachWith(() => {}, tools, "islam", async (messages) => {
      const last = messages.at(-1)?.content;
      if (Array.isArray(last)) sent.push(...last.map((b) => String((b as { content?: unknown }).content ?? "")));
      return reply(plays[n++]);
    }, async () => []).coach(history, () => {});
    return { text: got.text, sent };
  }
  const WORDS = "But He was pierced for our transgressions";
  const FULL = '"But He was pierced for our transgressions, He was crushed for our iniquities; the punishment that brought us peace was upon Him, and by His stripes we are healed."';
  const sayOf = (verse: string, quoted: string) => new RegExp(oneOf("verse", verse, quoted));

  it("says a verse that is in the list, in the Berean Standard Bible's words, after the answer to have ready", async () => {
    const { text } = await whole(own(["Isaiah 53:5"]));
    expect(text).toContain("human body");
    expect(text).toMatch(sayOf("Isaiah 53:5", FULL));
    expect(text).toContain(WORDS);
    expect(text.indexOf(WORDS)).toBeGreaterThan(text.indexOf("human body"));
    expect(text).toMatch(new RegExp(oneOf("ready")));
    expect(text).not.toMatch(/left out/);
  });

  it("sends back a real verse that is not in the list, and one that does not exist, once, and then says no answer", async () => {
    for (const verse of ["Zephaniah 3:17", "Isaiah 53:99", "Hezekiah 1:1"]) {
      const { text, sent } = await whole(own([verse]), own([verse]));
      expect(sent.join("\n"), verse).toContain(CHECKED.noVerse.split("[")[0]);
      expect(text, verse).not.toContain("human body");
      expect(text, verse).not.toMatch(/Zephaniah|Hezekiah|Isaiah 53:99/);
    }
  });

  it("sends back an answer that holds quotation marks or a chapter and verse it was not handed, once", async () => {
    for (const bad of ['He said "I am thirsty" and so was human.', "John 3:16 says it plainly.", "As Philippians 2:7 says, he was made in human likeness."]) {
      const { sent } = await whole(own(["Isaiah 53:5"], { own_answer: bad }), own(["Isaiah 53:5"]));
      expect(sent.join("\n"), bad).toContain(CHECKED.ownWords.split("[")[0]);
    }
    // A chapter and verse that it hands over is said by the website, so the answer may name it.
    const named = await whole(own(["John 1:14"], { own_answer: "John 1:14 says the Word became flesh and lived among us." }));
    expect(named.sent.join("\n")).not.toContain(CHECKED.ownWords.split("[")[0]);
    expect(named.text).toContain("The Word became flesh and made His dwelling");
  });

  it("C19: a place in Scripture said in words, another book's, or a quotation in any marks goes back in the answer and in the line to say alike", () => {
    const rests = ["John 1:14"];
    for (const bad of [
      "As Mark sixteen, verse sixteen says, whoever believes is saved.", "Read John chapter 8 verse 7.", "Read John 8.7 with him.", "Look at verse twenty-one.",
      "Read Psalm one hundred and nineteen.", "See First Corinthians fifteen.", "As Romans 1:14 says, he came.", "As Romans one, verse fourteen says, he came.",
      "Jesus said, \u2018Let him without sin cast the first stone.\u2019", "Jesus said, 'Let him go.'", "Jesus said \u00abLet him go\u00bb.",
    ]) {
      expect(judgeClaim(begin("islam"), own(rests, { own_answer: bad }), LINES), bad).toBe("own words");
      expect(judgeClaim(begin("islam"), own(rests, { try_saying: bad }), LINES), bad).toBe("own words");
    }
  });

  it("C19: a place he handed over may be named, in figures or in words, and an apostrophe, a name or a count is no reference", () => {
    for (const fine of [
      "In John one, verse fourteen, the Word became flesh.", "John chapter one says that the Word became flesh.", "He's God's Son, and the disciples' boat was real.",
      "He was three days and three nights in the tomb.", "John was the one who saw him.", "He is one God in three persons.",
    ]) expect(judgeClaim(begin("islam"), own(["John 1:14"], { own_answer: fine }), LINES), fine).toBe("taken");
    expect(judgeClaim(begin("islam"), own(["Isaiah 53:4-6"], { own_answer: "In Isaiah fifty-three, verse five, he is pierced." }), LINES)).toBe("taken");
  });

  it("C19 and C21: holds the line to say to the same rule as the answer when the answer is his own: an invented verse or quotation marks in it goes back once, then the coaching goes on with no answer and no second try", async () => {
    for (const bad of ["Ask him what John 3:16 says about the Word.", 'Ask him, "What does tired mean?"', "Try Philippians 2:7 with him."]) {
      const { text, sent } = await whole(own(["Isaiah 53:5"], { try_saying: bad }), own(["Isaiah 53:5"], { try_saying: bad }));
      expect(sent.join("\n"), bad).toContain(CHECKED.ownWords.split("[")[0]);
      expect(text, bad).not.toContain("human body");
      expect(text, bad).not.toMatch(/John 3:16|Philippians 2:7|What does tired mean/);
      expect(text, bad).not.toMatch(/once more|try that moment/i);
    }
    // Once sent back, a line of his that is clean is taken with the answer, and the second try is offered.
    const mended = await whole(own(["Isaiah 53:5"], { try_saying: "Ask him John 3:16." }), own(["Isaiah 53:5"], { try_saying: "Ask him what tired means." }));
    expect(mended.text).toContain("human body");
    // A line that names only a verse he handed over is not sent back.
    const handed = await whole(own(["John 1:14"], { try_saying: "Ask him what John 1:14 means by flesh." }));
    expect(handed.sent.join("\n")).not.toContain(CHECKED.ownWords.split("[")[0]);
  });

  it("asks for each reference in full, as the list writes it", () => {
    const tool = coachRequest("islam", "practice").tools.find((t) => t.name === "check_point")!;
    const schema = tool.input_schema as { properties: Record<string, { description?: string }>; required: string[] };
    expect(schema.required).toEqual(expect.arrayContaining(["own_answer", "rests_on"]));
    expect(schema.properties.rests_on.description).toMatch(/Berean|list/i);
    expect(schema.properties.own_answer.description).toMatch(/quotation marks/i);
  });
});
