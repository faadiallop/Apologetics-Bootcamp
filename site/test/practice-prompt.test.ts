import { describe, expect, it } from "vitest";
import { CHECKED, coachRequest } from "../src/anthropic";
import { DRILLS, GROUP_IDS } from "../src/card";
import { GROUPS } from "../src/materials";
import practiceInstructions from "../prompts/practice-on-the-site.md";
import sharedBank from "../../skills/apologetics-boot-camp/sops/20-response-bank.md";
import plans from "../../skills/apologetics-boot-camp/sops/21-training-plans.md";
import methodology from "../../skills/apologetics-boot-camp/sops/01-methodology-questioning-them-to-death.md";

// Blueprint 344, T2: a practice turn's prompt and tools.

const theirAnswers = (sop: string) => sop.slice(sop.indexOf("### B′. Their answers")).split(/^#{1,3} (?!B′)/m)[0].trim();

describe("C12: a practice turn's system prompt holds the practice materials, and not the training's", () => {
  it.each(GROUP_IDS)("for %s: the practice instructions, the persona rules, the group's bank and its SOP's answers section", (g) => {
    const system = coachRequest(g, "practice").system.map((b) => b.text).join("\n");
    expect(system).toContain(practiceInstructions.trim());
    expect(system).toContain(sharedBank.trim());
    expect(system).toContain(GROUPS[g].bank.trim());
    expect(theirAnswers(GROUPS[g].sop)).toMatch(/^### B′. Their answers\n/);
    expect(system).toContain(theirAnswers(GROUPS[g].sop));
  });

  it.each(GROUP_IDS)("for %s: no training plans and no methodology", (g) => {
    const system = coachRequest(g, "practice").system.map((b) => b.text).join("\n");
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

describe("C40: practice marks its conversation with its own start and end marks", () => {
  const tools = coachRequest("islam", "practice").tools;

  it("offers a start mark with no drill, the point check, and an end mark", () => {
    expect(tools.map((t) => t.name)).toEqual(["start_practice", "check_point", "end_practice"]);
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

// Practice rounds of Dec 21, 2026: two faults showed up twice each. A time-out gave two hints
// (atheism; Latter-day Saints), and the coaching named as unanswered a point the trainee had answered
// (Jehovah's Witnesses; Jewish people). The steps now say what one hint is, how to find a point left
// unanswered, and what to do when there is none.
describe("the practice hint is one question, and the unanswered point is one they never replied to", () => {
  const step = (n: number) => practiceInstructions.split("\n").find((l) => l.startsWith(`${n}. **`)) ?? "";

  it("makes the hint a single question they could ask next", () => {
    expect(step(5)).toContain("one hint: a single question they could ask him next");
  });

  // Practice rounds of Dec 21, 2026 (run 50874875467): the coaching still called an answered point unanswered in four
  // of six failed tries. The coach now chooses the point, and a small separate check reads their lines and answers yes or no.
  it("settles the member's strongest point with the check, and coaches by its answer", () => {
    expect(step(7)).toContain("call `check_point` with it in one sentence");
    expect(step(7)).toContain("If none did, name it as the point they left unanswered. If one did, say that they did answer it");
    expect(step(7)).toContain("Go by that answer, not by your own reading of their lines.");
    expect(step(9)).toContain("The one exception is `check_point`, which comes before any words");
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

  it("quotes their own line, never a hint's words, and quotes their reply to a point they did answer", () => {
    expect(step(7)).toContain("never in the words of a hint you gave");
    expect(step(7)).toContain("quoting a few words of their reply");
  });

  // Run 51051093906: the coach quoted a hint's words as hers, and claimed a second point answered.
  it("quotes their reply in the words of their line that the check gives, and claims no other point answered", () => {
    expect(step(7)).toContain("in the words of their line that the answer gives when it gives one");
    expect(step(7)).toContain("The answer is for that point alone: never say that another point of his was answered.");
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

  // Release run 51082645721 (Jewish people, first try): the coaching named the next practice's member as "a
  // Counter-missionary student who steamrolls", taking "may steamroll" from the persona into the name of a tactic.
  it("names the next practice's member by his kind alone, with nothing about how he argues", () => {
    expect(step(7)).toContain('by the kind\'s name alone, with nothing about how he argues ("a Counter-missionary student", not "one who steamrolls")');
  });

  // Release run 51090601260 (Latter-day Saints): told "say no other point of his was answered", the coaching said
  // those words aloud, though Grace had answered a second point; it also called another topic "the same topic", and
  // the coach owned up aloud to a name it had made up ("Please ignore 'Ryan.'").
  it("never tells the coach to say that no other point was answered", () => {
    expect(practiceInstructions).not.toContain("say no other point");
    expect(CHECKED.yes).toContain("never say that another point of his was answered");
    expect(CHECKED.yesWith("x")).toContain("never say that another point of his was answered");
    expect(CHECKED.yes).not.toContain("say no other point");
  });

  it("names the next topic as end_practice lists it, and never calls another topic the same one", () => {
    expect(step(7)).toContain("Name its topic by its name as `end_practice` lists it");
    expect(practiceInstructions).not.toContain("the same topic");
  });

  it("says nothing of a slip of the member's afterwards", () => {
    expect(step(3)).toContain("Should a name or another slip get into his words, say nothing of it afterwards");
  });

  it("keeps the member from making their case for them", () => {
    expect(step(4)).toContain("The member never makes their case for them");
  });
});
