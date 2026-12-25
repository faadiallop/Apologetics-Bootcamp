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
    expect(start("islam", "crucifixion", "Layperson").topic.rows).toEqual([16, 52, 56, 62, 84, 85, 86, 88, 89, 90, 129, 135, 136, 137, 138, 206, 212, 213, 238, 239]);
    // Row 139 is the Shia's and row 140 the Quran-only's.
    expect(start("islam", "crucifixion", "Ahmadi").topic.rows).toEqual(PRACTICE_TOPICS.islam.find((t) => t.id === "crucifixion")!.rows.filter((r) => r !== 139 && r !== 140));
    expect(start("jehovahs-witnesses", "john-6", "Elder").topic.rows).toEqual([3, 4, 5, 70, 94, 96, 98, 102, 103, 201]);
    const { topic, member } = start("islam", "crucifixion", "Layperson");
    expect(newPracticeSession("2026-12-25", topic, member).header).toContain("drawn from rows 16, 52, 56, 62, 84, 85, 86, 88, 89, 90, 129, 135, 136, 137, 138, 206, 212, 213, 238, 239 of");
  });

  // The fewest that any kind of member had on a topic was four, until the topics were filled out from the groups' own
  // sources (Dec 25, 2026). It is eight now, and six for the Anglo-Catholic, who says neither church's own rows.
  it("gives no kind of member in any group a row marked with another's name, and each enough to say", () => {
    for (const g of GROUP_IDS) {
      const claims = new Map(bankClaims(g));
      for (const t of PRACTICE_TOPICS[g]) for (const member of practiceMembers(g)) {
        const { rows } = start(g, t.id, member).topic;
        expect(rows.length, `${g}, ${t.id}, ${member}`).toBeGreaterThanOrEqual(member === "Anglo-Catholic" ? 6 : 8);
        for (const other of practiceMembers(g).filter((m) => m !== member))
          for (const r of rows) expect(claims.get(r)!.startsWith(`*${other}:*`), `${g}, ${t.id}, ${member}: row ${r} is the ${other}'s`).toBe(false);
      }
    }
  });

  it("gives no cradle member a row marked with the other church, and a convert or a priest, who may be of either, both", () => {
    const claims = new Map(bankClaims("icon-veneration"));
    const churches = (member: string) => new Set(PRACTICE_TOPICS["icon-veneration"].flatMap((t) => start("icon-veneration", t.id, member).topic.rows)
      .flatMap((r) => claims.get(r)!.match(/^\*(?:[^*]*, )?(Orthodox|Catholic)\b[^*]*\*/)?.[1] ?? []));
    expect(churches("Cradle Orthodox")).toEqual(new Set(["Orthodox"]));
    for (const member of ["Cradle Catholic", "Eastern Catholic"]) expect(churches(member), member).toEqual(new Set(["Catholic"]));
    for (const member of ["Convert apologist", "Priest"]) expect(churches(member), member).toEqual(new Set(["Orthodox", "Catholic"]));
    expect(churches("Anglo-Catholic")).toEqual(new Set());
  });
});
