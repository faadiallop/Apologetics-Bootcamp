import { describe, expect, it } from "vitest";
import { nextPracticeToSay } from "../src/next-practice";
import { useFakeCoach } from "./fake-claude-code";

// Issue 465: the replay of 51082645721/islam-first-try.json (run 51109589359) ended "the same topic with a tougher
// kind of member", naming neither, while end_practice carried both and the coaching screen showed them. The website now
// names the next practice when the coaching did not. The endings that named it are from replays of Dec 22, 2026
// (runs 51116328191, 51117763067, 51117808431), and the website adds nothing to them.

const named: [string, string, string, string][] = [
  ["jewish-people", "messiah", "Counter-missionary student", "For your next practice, try the topic Is Jesus the Messiah, with a Counter-missionary student."],
  ["atheism", "morality", "Humanist chaplain", "For your next practice, try Right and wrong with a Humanist chaplain, who will grant that nothing is absolutely wrong."],
  ["jewish-people", "isaiah-53", "Orthodox outreach (Aish)", "For your next practice, try the topic of the servant of Isaiah 53, with an Orthodox outreach member."],
  ["atheism", "evil", "Ex-Christian", "For next time, try the Why does God allow evil topic again with an Ex-Christian, who will be more guarded."],
  ["islam", "quran-confirms-gospel", "Street apologist (dawah)", "For your next practice, try a street apologist on whether the Qur'an confirms the Gospel."],
  ["icon-veneration", "exodus-20", "Priest", "For next time, try the topic Exodus 20 and images, with a Priest."],
];

describe("the next practice the website says", () => {
  it("adds nothing when the coaching named the topic and the kind of member", () => {
    for (const [group, topic, member, said] of named)
      expect(nextPracticeToSay(group as never, { next_topic: topic, next_member: member }, ["Coach here. You did well.", said]), said).toBe("");
  });

  it("names both when the coaching named neither, as in the replay of run 51109589359", () => {
    expect(nextPracticeToSay("islam", { next_topic: "crucifixion", next_member: "Academic" },
      ["Coach here. Next, try the same topic with a tougher kind of member."]))
      .toBe('For your next practice, try "Was Jesus crucified?" with an Academic.');
  });

  it("names both when the coaching named only one", () => {
    expect(nextPracticeToSay("atheism", { next_topic: "evil", next_member: "Ex-Christian" },
      ["Next, try this topic again with a tougher member, an Ex-Christian."])).toBe('For your next practice, try "Why does God allow evil?" with an Ex-Christian.');
    expect(nextPracticeToSay("latter-day-saints", { next_topic: "restoring", next_member: "Returned missionary" },
      ["For next practice, try Did the church need restoring?"])).toBe('For your next practice, try "Did the church need restoring?" with a Returned missionary.');
  });

  it("counts only the coach's words, not the member's, and says nothing for a choice that is not the group's", () => {
    expect(nextPracticeToSay("islam", { next_topic: "crucifixion", next_member: "Academic" },
      ["<member>As an Academic, I ask: was Jesus crucified?</member> Coach here. Try a tougher one next."])).not.toBe("");
    expect(nextPracticeToSay("islam", { next_topic: "shema", next_member: "Academic" }, ["Coach here."])).toBe("");
  });
});

const { ending } = useFakeCoach();
const history = [
  { role: "user" as const, content: "Hi, I'm Grace." },
  { role: "assistant" as const, content: "You're in the break room. Here's Bilal. <member>Jesus was not crucified.</member>" },
  { role: "user" as const, content: "Goodbye, Bilal." },
];

describe("an ending whose coaching does not name the next practice", () => {
  it("is heard with the next practice that end_practice carries, after the coaching", async () => {
    const check = { tool: "check_point", input: { point: "'Jesus was not crucified.'" } };
    const coaching = "Coach here. Next, try the same topic with a tougher kind of member.";
    const end = { tool: "end_practice", input: { parting: "Go well.", coaching, worked: "x", try_saying: "x", next_topic: "crucifixion", next_member: "Academic" } };
    const { reply } = await ending([[[check], [{ say: "<member>Go well.</member> " + coaching }, end]]], history);
    expect(reply.roundEnded).toBe("practice");
    expect(reply.text.endsWith('For your next practice, try "Was Jesus crucified?" with an Academic.')).toBe(true);
  }, 20000);
});
