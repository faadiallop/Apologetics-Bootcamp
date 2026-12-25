import { describe, expect, it } from "vitest";
import { CHECKED, coachRequest } from "../src/anthropic";
import { DRILLS, GROUP_IDS } from "../src/card";
import { GROUPS, memberRules, practiceMaterials } from "../src/materials";
import practiceInstructions from "../prompts/practice-on-the-site.md";
import sharedBank from "../../skills/apologetics-boot-camp/sops/20-response-bank.md";
import plans from "../../skills/apologetics-boot-camp/sops/21-training-plans.md";
import methodology from "../../skills/apologetics-boot-camp/sops/01-methodology-questioning-them-to-death.md";

// Blueprint 344, T2: a practice turn's prompt and tools.

const theirAnswers = (sop: string) => sop.slice(sop.indexOf("### B′. Their answers")).split(/^#{1,3} (?!B′)/m)[0].trim();

describe("C12: a practice turn's system prompt holds the practice materials, and not the training's", () => {
  it.each(GROUP_IDS)("for %s: the coach's holds the practice instructions, the persona rules, the group's bank and its SOP's answers section", (g) => {
    const system = coachRequest(g, "practice", "coach").system.map((b) => b.text).join("\n");
    expect(system).toContain(practiceInstructions.trim());
    expect(system).toContain(sharedBank.trim());
    const { his, replies } = practiceMaterials(GROUPS[g].bank, theirAnswers(GROUPS[g].sop));
    expect(system).toContain(his);
    expect(system).toContain(replies);
    expect(system).not.toContain(GROUPS[g].bank.trim());
    expect(theirAnswers(GROUPS[g].sop)).toMatch(/^### B′. Their answers\n/);
    expect(system).toContain(theirAnswers(GROUPS[g].sop));
  });

  it.each(GROUP_IDS)("for %s: no training plans and no methodology", (g) => {
    const system = coachRequest(g, "practice", "coach").system.map((b) => b.text).join("\n");
    expect(system).not.toContain(plans.trim());
    expect(system).not.toContain(GROUPS[g].plan.trim());
    expect(system).not.toContain(methodology.trim());
  });

  it("keeps the training's prompt as it was", () => {
    const system = coachRequest("islam").system.map((b) => b.text).join("\n");
    expect(system).toContain(plans.trim());
    expect(system).toContain(methodology.trim());
    expect(system).not.toContain(practiceInstructions.trim());
  });
});

// Practice run 51657052729 (Jewish people, first try): "Hm, I don't know about the Yom Kippur part," though nobody had
// said it. It stood in row 4's reply, in the same line of the table as his claim.
describe("the member's lines stand apart from the trainee's replies", () => {
  const rowsOf = (text: string) => text.split("\n").filter((l) => /^\| *\d+ *\|/.test(l)).map((l) => l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim()));

  it.each(GROUP_IDS)("for %s: each row's claim is in his part and its reply in the coach's, by its number, and nothing is lost", (g) => {
    const { his, replies } = practiceMaterials(GROUPS[g].bank, theirAnswers(GROUPS[g].sop));
    const [first, ...rest] = GROUPS[g].bank.trim().split(/\n(?=## )/);
    const rows = rowsOf(first);
    expect(rows.length).toBeGreaterThan(20);
    expect(rows.filter((r) => r.length !== 4)).toEqual([]);
    // A source keeps its name and leaves out its web address, which the member never says and every line of his would pay for.
    const named = (source: string) => source.replace(/\s*\(\[[\w-]+(?:\.[\w-]+)+\]\([^)]*\)\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
    expect(rowsOf(his)).toEqual(rows.map(([n, says, seen]) => [n, says, named(seen)]));
    expect(his).not.toMatch(/https?:/);
    expect(rowsOf(replies).slice(0, rows.length)).toEqual(rows.map((r) => [r[0], r[3]]));
    for (const line of first.split("\n").filter((l) => l.trim() && !l.startsWith("|"))) expect(his).toContain(line);
    for (const part of rest) expect(replies).toContain(part.trim());
    expect(replies).toContain(theirAnswers(GROUPS[g].sop));
    const claims = theirAnswers(GROUPS[g].sop).split("\n").filter((l) => /^\| (?!They say|---)/.test(l)).map((l) => l.split("|")[1].trim());
    expect(claims.length).toBeGreaterThan(3);
    expect(his.split("### What else his people say (the SOP's Section B′)\n\n")[1].split("\n")).toEqual(claims.map((c) => `- ${c}`));
  });

  it("gives the member a source by its name, without the site's address", () => {
    const line = `| 1 | God is one. | *Awake!*, May 1984 ([jw.org](https://www.jw.org/en/)); [Prima Qur'an](https://primaquran.com/a). Common | Ask what he means. |`;
    expect(practiceMaterials(`# A bank\n\n| # | They say | Where seen | Reply and tactic |\n| --- | --- | --- | --- |\n${line}`, "").his).toContain("| 1 | God is one. | *Awake!*, May 1984; Prima Qur'an. Common |");
  });

  it("tells the coach that the member has heard none of the replies, and that they are not his to answer", () => {
    const { replies } = practiceMaterials(GROUPS["jewish-people"].bank, theirAnswers(GROUPS["jewish-people"].sop));
    expect(replies).toMatch(/^For you as the coach, .*The member has heard none of this: he answers only what the trainee has said aloud\./);
    expect(memberRules()).toContain("its reply is the trainee's, never his, and he answers nothing in it before the trainee says it");
  });
});

describe("C40: practice marks its conversation with its own start and end marks", () => {
  const tools = coachRequest("islam", "practice").tools;

  it("offers a start mark with no drill, the point check, and an end mark", () => {
    expect(tools.map((t) => t.name)).toEqual(["start_practice", "answer_last_words", "check_point", "end_practice"]);
    const start = tools[0].input_schema as { properties?: Record<string, unknown> };
    expect(Object.keys(start.properties ?? {})).not.toContain("drill");
    expect(JSON.stringify(start)).not.toContain("full_conversation");
  });

  it("leaves the card's list of drills as it was", () => {
    expect([...DRILLS]).toEqual([
      "gather", "burden_of_proof", "rescues", "staying_on_topic", "steamroller", "questions_that_make_the_point",
      "turnabout", "finding_the_flaws", "experts_and_facts", "full_conversation", "bridge",
    ]);
  });
});

// Practice rounds of Dec 21, 2026 (run 50825807024): in two of seven, the coach spoke the instruction's own
// word as a label, "Hint: ...". The time-out now names the words that open it, the training's own
// "Time out. Coach here.", and how long the hint runs.
describe("the practice time-out opens with spoken words, not a label", () => {
  const step = practiceInstructions.split("\n").find((l) => l.startsWith("5. **Time out.**")) ?? "";

  it("names the opening words the coach says, as the training does", () => {
    expect(step).toContain('say "Time out. Coach here."');
  });

  it("gives the hint a measured length: one spoken sentence", () => {
    expect(step).toContain("said in one spoken sentence");
  });
});

// Practice rounds of Dec 21, 2026: two faults showed up twice each. A time-out gave two hints (atheism; Latter-day
// Saints), and the coaching named as unanswered a point the trainee had answered (Jehovah's Witnesses; Jewish people).
describe("the practice hint is one question, and the coaching is one claim whose answer the website looks for itself", () => {
  const step = (n: number) => practiceInstructions.split("\n").find((l) => l.startsWith(`${n}. **`)) ?? "";

  it("makes the hint a single question they could ask next", () => {
    expect(step(5)).toContain("one hint: a single question they could ask him next");
  });

  // The owner, Dec 22, 2026: the coach hands over checked parts and the website says the ending (src/ending.ts); and
  // then "I like them to be told what exactly the issue was", and "Build both" to this wording.
  it("hands over one claim of his, from the whole conversation, with the bank's answer, and never says whether they gave it", () => {
    expect(step(7)).toContain("Look back over how the whole conversation went. Find the one moment that stalled.");
    expect(step(7)).toContain("a row whose member's words make that same claim");
    expect(step(7)).toContain("If a line of theirs moved him");
    expect(step(7)).toContain("First call `check_point` with that moment, copied word for word from the line of his where it stalled, at least six words in a row; the number of the bank row that answers it, and what its member says there, copied word for word from the row, so that you see the row makes his claim;");
    expect(step(7)).toContain("that row's answer in one or two plain sentences, adding nothing to it");
    expect(step(7)).toContain("Do not say whether they gave the answer: the website looks for it in their lines.");
    for (const gone of ["strongest point", "whether they answered it", "unanswered"]) expect(practiceInstructions).not.toContain(gone);
  });

  // Issue #522, the paid checks of blueprint #511.
  it("takes the moment his case stands on, and holds an answer of the coach's own to the point he made and to what its verses say", () => {
    expect(step(7)).toContain("the claim the rest of his case stands on, which is seldom an early one that the talk then left behind");
    expect(step(7)).toContain("An answer of your own meets the very point he made, not one beside it, and rests on a verse only when that passage, read where it stands, bears on that point");
    expect(step(7)).toContain("one from Matthew, Mark, Luke or John is from the Gospel, and one that Paul wrote is Paul's");
  });

  it("gives the member no reading of his own where no row speaks to what they press him on", () => {
    expect(step(1)).toContain("When they press him on a verse or a question that no row of the bank speaks to, he has no reading of it to give");
    expect(step(1)).toContain("What you know of his faith beyond the rows stays unsaid, apart from a true verse or a well-known fact in passing");
  });

  it("says nothing in the ending turn", () => {
    expect(step(6)).toContain("In that turn you say nothing yourself");
    expect(step(9)).toContain("there you say nothing, and only call `answer_last_words`, then `check_point`, then `end_practice`");
  });

  it("asks for the claim's parts with check_point, and no answer or better words with end_practice", () => {
    const tools = coachRequest("islam", "practice").tools;
    const required = (name: string) => (tools.find((t) => t.name === name)!.input_schema as { required: string[] }).required;
    expect(required("check_point")).toEqual(["moved", "moved_then", "claim", "row", "row_says", "next_words", "answer", "own_answer", "rests_on", "try_saying"]);
    expect(required("end_practice")).toEqual(["worked", "next_topic", "next_member"]);
  });
});

// Practice rounds of Dec 21, 2026 (run 50855167272): in five of eight failed tries the hint still held more than
// one question, most often a second step after the first ("Then ask what God called their bowing"; "Then listen to
// what he says before..."). The hint is now one sentence that ends with its question, and the hand-back follows it.
describe("the practice hint ends with its one question, and the hand-back follows straight away", () => {
  const step = practiceInstructions.split("\n").find((l) => l.startsWith("5. **Time out.**")) ?? "";

  it("shows the hint's shape: a few words leading in, then the question", () => {
    expect(step).toContain('ends with the question, as in: Try asking him, "What makes you sure of that?"');
  });

  it("hands back straight after the question, and keeps anything more for the coaching", () => {
    expect(step).toContain('Then say "Back to" and the member\'s name straight away');
    expect(step).toContain("keep any further question or advice for the coaching");
  });

  it("no longer allows a second sentence", () => {
    expect(step).not.toContain("one or two spoken sentences");
  });
});

// Practice rounds of Dec 21, 2026 (run 50868082587): the hint joined two of the material's questions with "and";
// the coaching quoted a hint's words as the trainee's line and called answered points unanswered; and a member made
// the trainee's case for her. The site also gives the hint's shape as a site note when time out is called (engine).
describe("the practice steps name the faults the Dec 21 rounds showed", () => {
  const step = (n: number) => practiceInstructions.split("\n").find((l) => l.startsWith(`${n}. **`)) ?? "";

  it("gives only the first of the material's questions, asking one thing", () => {
    expect(step(5)).toContain('The question asks one thing, with no second question joined to it by "and"');
    expect(step(5)).toContain("give only the first");
  });

  it("copies the line of theirs that worked exactly, never a hint's words", () => {
    expect(step(7)).toContain("one line of theirs that worked, copied exactly as they said it, never the words of a hint you gave");
  });

  // Release run 51065757865 (Jewish people, first try): the member left his rabbi to ask, of his own accord, why the
  // Gospels have Jesus breaking the Sabbath, and called it "a side road" himself.
  it("keeps the member from raising another subject of his own, even as a side road", () => {
    expect(step(1)).toContain("Keep him on that topic as a real member would");
    expect(step(1)).toContain("He brings up no other subject of his own, not even as a side road or a question back to them");
  });

  // Release run 51076284982: a Coptic member on the councils topic held only the first three councils, then argued
  // from the councils. The owner, Dec 22, 2026: "Eastern Orthodox and Catholic ... adding Oriental or Coptic can wait".
  it("keeps the icon member Eastern Orthodox or Catholic, never Oriental Orthodox", () => {
    expect(step(1)).toContain("In icon veneration, he is Eastern Orthodox or Catholic, never Oriental Orthodox (Coptic, Ethiopian and the like), and the scene is never one of their churches.");
    expect(step(1)).not.toContain("holds only the first three councils");
  });

  // Release run 51090601260 (Latter-day Saints): told "say no other point of his was answered", the coaching said
  // those words aloud, though Grace had answered a second point; it also called another topic "the same topic", and
  // the coach owned up aloud to a name it had made up ("Please ignore 'Ryan.'").
  it("never tells the coach to say that no other point was answered", () => {
    expect(practiceInstructions).not.toContain("say no other point");
    for (const answer of Object.values(CHECKED)) expect(answer).not.toContain("say no other point");
  });

  it("never calls another topic the same one", () => {
    expect(practiceInstructions).not.toContain("the same topic");
  });

  it("says nothing of a slip of the member's afterwards", () => {
    expect(step(3)).toContain("Should a name or another slip get into his words, say nothing of it afterwards");
  });

  it("keeps the member from making their case for them", () => {
    expect(step(4)).toContain("The member never makes their case for them");
  });
});
