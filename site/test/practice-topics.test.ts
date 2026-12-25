import { describe, expect, it } from "vitest";
import { GROUP_IDS } from "../src/card";
import { GROUPS } from "../src/materials";
import { newPracticeSession } from "../src/engine";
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
    expect(start("islam", "crucifixion", "Ahmadi").topic.rows).toEqual(PRACTICE_TOPICS.islam.find((t) => t.id === "crucifixion")!.rows);
    expect(start("jehovahs-witnesses", "john-6", "Elder").topic.rows).toEqual([3, 4, 5, 70]);
    const { topic, member } = start("islam", "crucifixion", "Layperson");
    expect(newPracticeSession("2026-12-25", topic, member).header).toContain("drawn from rows 16, 52, 56, 62, 84, 85, 86, 88, 89, 90 of");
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

  // Hebrew Israelite groups differ, and two or three kinds of member may share a claim that the others deny, so their bank
  // marks a row for each kind that says it: "*Camp member, camp teacher:*".
  it("gives a row marked for several kinds to each of them, and to no one else", () => {
    const g = "hebrew-israelites", kinds = practiceMembers(g), claims = new Map(bankClaims(g));
    const theirs = (row: number) => {
      const mark = (claims.get(row)!.match(/^\*([^*]+):\*/)?.[1] ?? "").toLowerCase().split(", ");
      return kinds.filter((kind) => mark.includes(kind.toLowerCase()));
    };
    expect(PRACTICE_TOPICS[g].flatMap((t) => t.rows).some((r) => theirs(r).length > 1)).toBe(true);
    for (const t of PRACTICE_TOPICS[g]) for (const member of kinds)
      expect(start(g, t.id, member).topic.rows, `${t.id}, ${member}`).toEqual(t.rows.filter((r) => !theirs(r).length || theirs(r).includes(member)));
  });
});
