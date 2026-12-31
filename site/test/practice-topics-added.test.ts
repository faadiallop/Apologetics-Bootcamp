import { describe, expect, it } from "vitest";
import { PRACTICE_TOPICS } from "../src/practice";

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
