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
    expect(start("jehovahs-witnesses", "john-6", "Elder").topic.rows).toEqual([3, 4, 5, 70, 94, 96, 98, 102, 103, 201]);
    const { topic, member } = start("islam", "crucifixion", "Layperson");
    expect(newPracticeSession("2026-12-25", topic, member).header).toContain("drawn from rows 16, 52, 56, 62, 84, 85, 86, 88, 89, 90 of");
  });

  // Release run 52344721108: an Ahmadi, who had said that Jesus was taken down from the cross alive, was given row 85 too
  // and went on to say that Allah made another man look like him. Row 85 is unmarked, since it is most members'.
  it("leaves out for the Ahmadi and the Quran-only the unmarked rows that don't fit them", () => {
    expect(start("islam", "crucifixion", "Layperson").topic.rows).toContain(85);
    expect(start("islam", "crucifixion", "Ahmadi").topic.rows).toEqual([35, 36, 37, 52, 56, 87, 88, 89, 90]);
    expect(start("islam", "jesus-muslim", "Ahmadi").topic.rows).not.toContain(78);
    expect(start("islam", "crucifixion", "Quran-only").topic.rows).toEqual([16, 52, 56, 62, 90]);
    expect(start("islam", "bible-changed", "Quran-only").topic.rows).not.toContain(26);
    expect(start("islam", "jesus-muslim", "Quran-only").topic.rows).not.toContain(78);
    const confirms = start("islam", "quran-confirms-gospel", "Quran-only").topic.rows;
    for (const row of [81, 82]) expect(confirms).not.toContain(row);
  });

  // He sees the whole bank, so leaving a row off his list does not hide it from him.
  it("tells the member what his kind denies, at the start and at each line of his", () => {
    const told = (group: (typeof GROUP_IDS)[number], topicId: string, kind: string) => {
      const { topic, member } = start(group, topicId, kind);
      const session = newPracticeSession("2026-12-28", topic, member);
      const first = session.header;
      session.lines.push({ speaker: "coach", text: "You're on a porch. Here's Bilal. <member>He was taken down alive.</member>" });
      const says = (s: string) => s.match(/His kind of member denies (.+?), so he never says so as his own belief\./)?.[1] ?? null;
      expect(says(memberNote(session))).toBe(says(first));
      return says(first);
    };
    expect(told("islam", "crucifixion", "Ahmadi")).toBe("that another man was made to look like Jesus, that God took Jesus up to heaven alive, or that Jesus himself will come back");
    expect(told("islam", "crucifixion", "Quran-only")).toBe("that another man was made to look like Jesus, or that Jesus himself will come down again");
    for (const kind of practiceMembers("islam").filter((m) => m !== "Ahmadi" && m !== "Quran-only")) {
      expect(told("islam", "crucifixion", kind), kind).toBe("that Jesus was put on the cross and lived through it, or swooned there");
    }
    // A camp such as Israel United in Christ says that only Israel can repent; the Sabbath keeper and the independent, that
    // any nation may come in. The new seeker's rows say both (118 and 143), so he is told nothing.
    const nations = "that anyone of another nation can repent and be saved";
    expect(practiceMembers("hebrew-israelites").map((kind) => [kind, told("hebrew-israelites", "nations", kind)])).toEqual([
      ["New seeker", null],
      ["Camp member", nations],
      ["Camp teacher", nations],
      ["Sabbath keeper", "that only Israelites can be saved, or that the Gentiles in the Bible are scattered Israelites"],
      ["Independent Israelite", "that Christ came for Israel alone"],
    ]);
    for (const group of GROUP_IDS.filter((g) => g !== "islam" && g !== "hebrew-israelites")) for (const kind of practiceMembers(group)) expect(told(group, PRACTICE_TOPICS[group][0].id, kind), kind).toBeNull();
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
