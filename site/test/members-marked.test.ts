import { describe, expect, it } from "vitest";
import { checkCard, freshCard, mergeCard } from "../src/card";
import { SAVED } from "../src/engine";

// The owner's local run of Dec 19: after two failed conversations with the second member, the coach ran the
// next ones against gentler people, saved the pass, left the second member not passed, and went back to him.

const start = (stage = "turn_to_christ") => mergeCard(freshCard("islam", "2026-12-14"), { stage, beginner: true, next: "Full conversations." });
const round = (n: number, passed: boolean, drill = "full_conversation") => ({
  last_round: {
    date: "2026-12-19", drill, round_in_drill: n, counts: [], knowledge: 8, wisdom: 8, character: 8, overall: 8, passed,
    done_well: "He offered to read Luke together.", to_change: null,
  },
});
// A save of a round whose start named the given member.
const merge = (card: Record<string, unknown>, patch: Record<string, unknown>, member: number | null) => mergeCard(card, patch, [], "goal met", member);
const passed = (card: Record<string, unknown>) => (card.personas as { passed: boolean }[]).map((p) => p.passed);

describe("the site marks the first three members passed", () => {
  it("marks the member in hand when a full conversation is passed, one pass each, in order", () => {
    let card = merge(start(), round(1, true), 1);
    expect(passed(card)).toEqual([true, false, false]);
    card = merge(card, round(2, false), 2);
    expect(passed(card)).toEqual([true, false, false]);
    card = merge(card, round(3, true), 2);
    expect(passed(card)).toEqual([true, true, false]);
    expect(checkCard(card)).toEqual([]);
  });

  it("lets no mark of the coach's stand: neither one he adds, nor one he takes away", () => {
    const one = merge(start(), round(1, true), 1);
    const all = [1, 2, 3].map((level) => ({ level, passed: true }));
    expect(passed(mergeCard(one, { personas: all }))).toEqual([true, false, false]);
    const none = [1, 2, 3].map((level) => ({ level, passed: false }));
    expect(passed(mergeCard(one, { personas: none }))).toEqual([true, false, false]);
  });

  it("marks no member for a round saved twice, a round of another drill, or a full conversation before the last stage", () => {
    let card = merge(start(), round(1, true), 1);
    card = merge(card, round(1, true), 2);
    card = merge(card, round(2, true, "bridge"), 2);
    expect(passed(card)).toEqual([true, false, false]);
    expect(passed(merge(start("method"), round(1, true), 1))).toEqual([false, false, false]);
  });

  it("records the day he is street ready when the third member is passed", () => {
    let card = start();
    for (let n = 1; n <= 3; n++) card = merge(card, round(n, true), n);
    expect(passed(card)).toEqual([true, true, true]);
    expect((card.milestones as { street_ready: string | null }).street_ready).toBe("2026-12-19");
    expect(SAVED("", card, false)).toContain("full conversations: all three members are passed, so he is street ready");
  });

  it("tells the coach which member is in hand, and to run every full conversation against that kind", () => {
    let card = merge(start(), round(1, true), 1);
    card = merge(card, round(2, false), 2);
    const note = SAVED("", card, false);
    expect(note).toContain("full conversations: 1 of the 3 members passed, one passing conversation each, in order.");
    expect(note).toContain("The member in hand is the second of his group's personas");
    expect(note).toContain("never against an easier or a different kind");
    expect(note).toContain("Name that member, 2, when you mark the round's start");
  });

  // What happened on Dec 19: the pass was against a gentler member than the one in hand.
  it("marks no member for a pass against any member but the one in hand, or against none named", () => {
    const one = merge(start(), round(1, true), 1);
    expect(passed(merge(one, round(2, true), 1))).toEqual([true, false, false]);
    expect(passed(merge(one, round(2, true), 3))).toEqual([true, false, false]);
    expect(passed(merge(one, round(2, true), null))).toEqual([true, false, false]);
    expect(passed(mergeCard(one, round(2, true)))).toEqual([true, false, false]);
  });

  it("says nothing of members after a round of another drill", () => {
    expect(SAVED("", mergeCard(start(), round(1, true, "bridge")), false)).not.toContain("full conversations:");
  });
});
