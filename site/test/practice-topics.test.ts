import { describe, expect, it } from "vitest";
import { GROUP_IDS } from "../src/card";
import { GROUPS } from "../src/materials";
import { memberNote, newPracticeSession } from "../src/engine";
import { PRACTICE_TOPICS, bankClaims, bankRows, furtherRows, practiceMembers, practiceStart, saidBy, topicProblems } from "../src/practice";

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
    expect(start("islam", "crucifixion", "Layperson").topic.rows).toEqual([16, 52, 56, 62, 84, 85, 86, 88, 89, 90, 129, 137, 206, 212, 238, 239]);
    expect(start("jehovahs-witnesses", "john-6", "Elder").topic.rows).toEqual([3, 4, 5, 70, 94, 96, 98, 102, 103, 201]);
    const { topic, member } = start("islam", "crucifixion", "Layperson");
    expect(newPracticeSession("2026-12-25", topic, member).header).toContain("drawn from rows 16, 52, 56, 62, 84, 85, 86, 88, 89, 90, 129, 137, 206, 212, 238, 239 of");
  });

  // Release run 52344721108: an Ahmadi, who had said that Jesus was taken down from the cross alive, was given row 85 too
  // and went on to say that Allah made another man look like him. Row 85 is unmarked, since it is most members'.
  it("leaves out for the Ahmadi and the Quran-only the unmarked rows that don't fit them", () => {
    expect(start("islam", "crucifixion", "Layperson").topic.rows).toContain(85);
    expect(start("islam", "crucifixion", "Ahmadi").topic.rows).toEqual([35, 36, 37, 52, 87, 88, 89, 90, 129, 141, 142, 206, 212, 213, 239]);
    expect(start("islam", "jesus-muslim", "Ahmadi").topic.rows).not.toContain(78);
    expect(start("islam", "crucifixion", "Quran-only").topic.rows).toEqual([16, 52, 90, 129, 137, 138, 140, 206, 212, 213, 239]);
    expect(start("islam", "bible-changed", "Quran-only").topic.rows).not.toContain(26);
    expect(start("islam", "jesus-muslim", "Quran-only").topic.rows).not.toContain(78);
    const confirms = start("islam", "quran-confirms-gospel", "Quran-only").topic.rows;
    for (const row of [81, 82]) expect(confirms).not.toContain(row);
  });

  // Gathering more rows put two answers to one question into one mouth. A kind that keeps the one is not given the other,
  // whether it is one of the topic's rows or one that he may use in any talk, as he may any of the first file's that is his.
  // Not here: Islam's 70 and 227 (Paul made Jesus God, or never thought him so). Every kind may say 70, and 227 comes only
  // with its own topic; there he has only the word that he is to hold to what he has said (practiceSystem in materials.ts).
  it("gives no kind two rows in a talk that contradict each other", () => {
    const both: [(typeof GROUP_IDS)[number], string, number, number[]][] = [
      ["islam", "bible-changed", 127, [8, 20, 26, 79, 113, 114, 122, 211]], // the reading was twisted, or the words were changed
      ["islam", "quran-confirms-gospel", 127, [1, 236]], // the words stand, or the books were lost or spoiled
      ["islam", "paul", 178, [108]], // Paul would learn from no man, or passed on what he was told
      ["islam", "crucifixion", 36, [137]], // the sign of Jonah came true, or failed
      ["islam", "crucifixion", 142, [56]], // Jesus died in Kashmir, or never died
      ["islam", "crucifixion", 138, [56, 62]], // others put his body on the cross, or God would never let them
      ["islam", "crucifixion", 140, [56, 62]],
      ["jewish-people", "messiah", 165, [20, 36, 179]], // he broke the Sabbath and mocked the Law, or kept it and did good
      ["jewish-people", "isaiah-53", 17, [58]], // the chapter has no atonement, or Israel atones in it
      ["jewish-people", "shema", 76, [147]], // Abraham's visitors were angels who spoke for God, or he came himself
      ["jewish-people", "shema", 133, [48]], // a gentile may worship so, or breaks the first commandment by it
      ["atheism", "logic", 34, [4, 23, 42]], // logic was there before minds, or is their own
      ["atheism", "logic", 81, [4, 23, 42]],
      ["atheism", "morality", 117, [25, 32, 39, 41, 60, 61]], // right and wrong hold whatever anyone thinks, or don't
      ["atheism", "morality", 45, [39, 60, 61]], // harm measures it for all, or nothing does
      ["atheism", "morality", 118, [39]], // some things are always wrong, or none are
      ["atheism", "order-of-nature", 88, [87, 194]], // the order of nature must be assumed, or has been seen to hold
      ["atheism", "burden-of-proof", 131, [48, 94]], // nothing would change his mind, or good evidence would
      ["atheism", "burden-of-proof", 138, [195, 197]], // three childhoods
      ["atheism", "burden-of-proof", 195, [197]],
      ["atheism", "evil", 158, [79, 101, 190]], // he believes in one creator, or in nothing but loving people
      ["jehovahs-witnesses", "anointed", 33, [101]], // he never knew of 1935, or explains it
      ["jehovahs-witnesses", "jesus-michael", 35, [124]], // the whole Bible teaches it, or it never says so outright
      ["jehovahs-witnesses", "memorial", 24, [95, 99]], // a meal that no one eats makes no sense, or he is glad to look on
      ["jehovahs-witnesses", "organization", 130, [34, 129]], // his mind has moved, or nothing will move it
      ["icon-veneration", "wonder-icons", 52, [76, 114, 116]], // a wonder shows the Spirit's approval, or proves nothing
      ["icon-veneration", "incarnation", 50, [70]], // no one could draw God before he became man, or he had been seen
      ["latter-day-saints", "church-lost", 26, [43, 44]], // the gospel was gone from the earth, or stayed on it
      ["latter-day-saints", "church-lost", 55, [20]], // John lost the authority, or kept the keys
      ["latter-day-saints", "church-lost", 60, [143]], // the church was never lost, or was lost by its people's sins
      ["latter-day-saints", "church-lost", 103, [109]], // he will never make it, or isn't worried
      ["latter-day-saints", "church-lost", 110, [100, 154, 156]], // nothing is free, or grace is
      ["latter-day-saints", "many-churches", 89, [74]], // no church can be the only true one, or one can be found by its marks
      ["latter-day-saints", "many-churches", 93, [41, 78, 120, 137]], // he prayed and heard nothing, or he is sure
      ["latter-day-saints", "church-lost", 93, [173]], // he isn't sure of the church, or no one has Jesus without it
    ];
    for (const [group, topic, one, others] of both) {
      const has = practiceMembers(group).map((member) => {
        const { rows, more } = start(group, topic, member).topic, further = furtherRows(group);
        return { member, rows: [...bankRows(group).filter((n) => !further.includes(n)).filter(saidBy(group, member)), ...rows, ...more!.every, ...more!.here] };
      });
      for (const other of others) for (const { member, rows } of has) expect(rows.includes(one) && rows.includes(other), `${group}, ${member}: rows ${one} and ${other}`).toBe(false);
      for (const row of [one, ...others]) expect(has.some(({ rows }) => rows.includes(row)), `${group}, row ${row}: no kind says it in this talk`).toBe(true);
    }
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
    // Of the other groups, only the kinds that stand apart from the rest of their own: most of its bank is not theirs.
    const apart: Record<string, string> = {
      "Raised Orthodox, now atheist": "that he believes in God, prays or keeps the commandments",
      Agnostic: "that he is an atheist, or that he knows there is no God",
      "Spiritual but not religious": "that he is an atheist, that nothing is there beyond matter, or that death is the end",
      "Anglo-Catholic": "that anyone must venerate an image",
      "Ex-member, done with religion": "that his old church, or any other, is the true one, that Joseph Smith or any man since was God's prophet, or that Christ's church was lost and then restored",
    };
    const others = GROUP_IDS.filter((g) => g !== "islam").flatMap((group) => practiceMembers(group).map((kind) => ({ group, kind })));
    expect(others.map(({ kind }) => kind)).toEqual(expect.arrayContaining(Object.keys(apart)));
    for (const { group, kind } of others) expect(told(group, PRACTICE_TOPICS[group][0].id, kind), kind).toBe(apart[kind] ?? null);
  });

  // The fewest that any kind of member had on a topic was four, until the topics were filled out from the groups' own
  // sources (Dec 25, 2026). It is eight now, and seven for the Anglo-Catholic, who says neither church's own rows.
  it("gives no kind of member in any group a row marked with another's name, and each enough to say", () => {
    for (const g of GROUP_IDS) {
      const claims = new Map(bankClaims(g));
      for (const t of PRACTICE_TOPICS[g]) for (const member of practiceMembers(g)) {
        const { rows } = start(g, t.id, member).topic;
        expect(rows.length, `${g}, ${t.id}, ${member}`).toBeGreaterThanOrEqual(member === "Anglo-Catholic" ? 7 : 8);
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
