import { describe, expect, it } from "vitest";
import { GROUP_IDS } from "../src/card";
import { GROUPS } from "../src/materials";
import { memberNote, newPracticeSession } from "../src/engine";
import { PRACTICE_TOPICS, bankClaims, practiceMembers, practiceStart, topicProblems } from "../src/practice";

// Blueprint 344, T2, C15: each group's practice topics are kept in one list, each tied to the
// response bank rows it draws on, and a check fails a topic whose rows do not exist.

describe("C15: the practice topics, each tied to its response bank rows", () => {
  it("keeps every group's topics in the one list, each with a name and the rows it draws on", () => {
    expect(Object.keys(PRACTICE_TOPICS).sort()).toEqual([...GROUP_IDS].sort());
    for (const g of GROUP_IDS) {
      expect(PRACTICE_TOPICS[g].length).toBeGreaterThan(0);
      for (const t of PRACTICE_TOPICS[g]) {
        expect(t.name.trim()).not.toBe("");
        expect(t.rows.length).toBeGreaterThan(0);
      }
    }
  });

  it("finds every topic's rows in its group's response bank", () => {
    expect(topicProblems(PRACTICE_TOPICS)).toEqual([]);
  });

  it("fails a topic whose rows do not exist in its group's response bank", () => {
    expect(GROUPS.islam.bank).not.toMatch(/^\| *9999 *\|/m);
    const made = { ...PRACTICE_TOPICS, islam: [...PRACTICE_TOPICS.islam, { id: "made-up", name: "A made-up topic", rows: [1, 9999] }] };
    expect(topicProblems(made)).toEqual(['islam, "A made-up topic": row 9999 is not in its response bank']);
  });
});

// Release run 51723506915 (Islam, first try): a Sunni layperson said that another man was made to look like Jesus and was
// crucified, and later that Jesus himself swooned on the cross. The site had given him the topic's rows, and four of the
// fourteen are the Ahmadi's.
describe("a practice's topic, for the kind of member it is played with", () => {
  const start = (group: (typeof GROUP_IDS)[number], topic: string, member: string) => {
    const got = practiceStart(group, { topic, member }, () => 0);
    if ("error" in got) throw new Error(got.error);
    return got;
  };

  it("leaves out the rows marked for another kind, and keeps his own and the unmarked", () => {
    expect(start("islam", "crucifixion", "Layperson").topic.rows).toEqual([16, 52, 56, 62, 84, 85, 86, 88, 89, 90]);
    expect(start("jehovahs-witnesses", "john-6", "Elder").topic.rows).toEqual([3, 4, 5, 70]);
    const { topic, member } = start("islam", "crucifixion", "Layperson");
    expect(newPracticeSession("2026-12-25", topic, member).header).toContain("drawn from rows 16, 52, 56, 62, 84, 85, 86, 88, 89, 90 of");
  });

  // Release run 52344721108 (Islam, both tries): an Ahmadi who had said that Jesus was taken down from the cross alive said
  // later that another man was made to look like him and was killed. No row of the Sunnis' was marked as not his.
  it("leaves out for the Ahmadi and the Quran-only the unmarked rows that say what they deny", () => {
    expect(start("islam", "crucifixion", "Ahmadi").topic.rows).toEqual([35, 36, 37, 52, 56, 87, 88, 89, 90]);
    expect(start("islam", "jesus-muslim", "Ahmadi").topic.rows).not.toContain(78);
    expect(start("islam", "bible-changed", "Quran-only").topic.rows).not.toContain(26);
    const confirms = start("islam", "quran-confirms-gospel", "Quran-only").topic.rows;
    for (const row of [81, 82]) expect(confirms).not.toContain(row);
    expect(start("islam", "crucifixion", "Quran-only").topic.rows).not.toContain(86);
  });

  // He sees the whole bank, so leaving a row off his list does not hide it from him.
  it("tells the member which of the topic's rows are not his, at the start and at each line of his", () => {
    const told = "Rows 16, 62, 84, 85, 86 are for other kinds of member: he never says what they say, since he may hold the opposite.";
    const { topic, member } = start("islam", "crucifixion", "Ahmadi");
    const session = newPracticeSession("2026-12-28", topic, member);
    expect(session.header).toContain(told);
    session.lines.push({ speaker: "coach", text: "You're on a porch. Here's Bilal. <member>He was taken down alive.</member>" });
    expect(memberNote(session)).toContain(told);
    expect(newPracticeSession("2026-12-28", start("islam", "crucifixion", "Layperson").topic, "Layperson").header).toContain("Rows 35, 36, 37, 87 are for other kinds of member:");
    expect(newPracticeSession("2026-12-28", start("islam", "jesus-god", "Layperson").topic, "Layperson").header).not.toContain("for other kinds of member");
  });

  it("gives no kind of member in any group a row marked with another's name, and each enough to say", () => {
    for (const g of GROUP_IDS) {
      const claims = new Map(bankClaims(g));
      for (const t of PRACTICE_TOPICS[g]) for (const member of practiceMembers(g)) {
        const { rows } = start(g, t.id, member).topic;
        expect(rows.length, `${g}, ${t.id}, ${member}`).toBeGreaterThanOrEqual(4);
        for (const other of practiceMembers(g).filter((m) => m !== member))
          for (const r of rows) expect(claims.get(r)!.startsWith(`*${other}:*`), `${g}, ${t.id}, ${member}: row ${r} is the ${other}'s`).toBe(false);
      }
    }
  });
});
