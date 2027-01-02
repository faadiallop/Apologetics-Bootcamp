import { describe, expect, it } from "vitest";
import { practiceSystem } from "../src/materials";
import { PRACTICE_TOPICS, nextPractice, practiceMembers, practiceStart } from "../src/practice";

// The practice topics added on Dec. 21, 2026, one list for each group they were added to. Each is
// offered by name after the topics the group had before, and draws on at least four response bank
// rows, so the member has enough real lines to stay on it. (practice-topics.test.ts checks that the
// rows exist.) These were five files, one a group, with the same two checks; they are one table now.

type Group = keyof typeof PRACTICE_TOPICS;

const ADDED: Partial<Record<Group, [string, string][]>> = {
  islam: [
    ["bear-sins", "Can Jesus pay for my sins?"],
    ["jesus-god", "Is Jesus God, the Son of God?"],
    ["paul", "Did Paul change Jesus' message?"],
    ["jesus-muslim", "Was Jesus a Muslim?"],
    ["ibn-masud", "Did Ibn Mas'ud recite a different Qur'an?"],
  ],
  "jehovahs-witnesses": [
    ["jesus-michael", "Is Jesus Almighty God, or Michael?"],
    ["organization", "Trust the organization or the Bible?"],
    ["soul-hell", "Is there a soul and a hell?"],
  ],
  "jewish-people": [
    ["jewish-believer", "Can a Jew believe in Jesus?"],
    ["shema", "Does the Trinity break the Shema?"],
    ["rabbis-forbid", "My rabbi says not to read it"],
  ],
  atheism: [
    ["burden-of-proof", "Lack of belief and the burden of proof"],
    ["cross-immoral", "Is the cross immoral? Sacrifice and hell"],
    ["evil", "Why does God allow evil?"],
  ],
  "icon-veneration": [
    ["crosses-relics", "You have crosses and relics too"],
    ["incarnation", "Does God becoming man allow images of Christ?"],
    ["wonder-icons", "Do weeping and wonder-working icons prove God approves?"],
    ["books-unlearned", "Are images books for the unlearned?"],
  ],
};

describe.each(Object.entries(ADDED) as [Group, [string, string][]][])("%s: the added practice topics", (group, added) => {
  it("offers each added topic by its name, after the topics the group had before", () => {
    const list = PRACTICE_TOPICS[group];
    expect(list.slice(-added.length).map((t) => [t.id, t.name])).toEqual(added);
  });

  it("draws each added topic on at least four rows of the response bank", () => {
    for (const [id] of added) {
      const topic = PRACTICE_TOPICS[group].find((t) => t.id === id);
      expect(topic?.rows.length ?? 0).toBeGreaterThanOrEqual(4);
    }
  });
});

describe("the Ibn Mas'ud topic", () => {
  const SUNNI = ["Street apologist (dawah)", "Academic", "Mosque elder"];
  const begin = (topic: string, member?: string, pick = (_n: number) => 0) => {
    const got = practiceStart("islam", { topic, member }, pick);
    if ("error" in got) throw new Error(got.error);
    return got;
  };
  const PAGE = "# The First Reciter";

  it("gives its page to the coach alone, and to no other topic's coach", () => {
    for (const { id } of PRACTICE_TOPICS.islam) for (const member of practiceMembers("islam")) {
      const { more } = begin(id, member).topic, where = `${id}, ${member}`;
      expect(practiceSystem("islam", "member", more).join("\n").includes(PAGE), where).toBe(false);
      expect(practiceSystem("islam", "coach", more).join("\n").includes(PAGE), where).toBe(id === "ibn-masud");
    }
  });

  it("is played by the Sunnis who know the question, at random and as the next practice", () => {
    const picked = practiceMembers("islam").map((_, i) => begin("ibn-masud", undefined, (n) => Math.min(i, n - 1)).member);
    expect([...new Set(picked)]).toEqual(SUNNI);
    for (const member of practiceMembers("islam")) expect(SUNNI).toContain(nextPractice("islam", "ibn-masud", member)!.member);
  });

  it("is the only topic that names its kinds of member", () => {
    expect(Object.values(PRACTICE_TOPICS).flat().filter((t) => t.members).map((t) => t.id)).toEqual(["ibn-masud"]);
  });
});
