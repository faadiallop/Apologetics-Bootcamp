import { describe, expect, it } from "vitest";
import sharedBank from "../../skills/apologetics-boot-camp/sops/20-response-bank.md";
import { GROUP_IDS } from "../src/card";
import { bankClaims, personas, topicRowsFor } from "../src/practice";

// The role-player begins a talk, answers the gospel and an invitation, raises side issues, interrupts and leaves only
// from the rows marked for that moment, "varied across rounds" (20-response-bank.md, "Rules for the role-player").
// Until Dec 25, 2026 every group had fewer than two rows for at least two of these moments, and mostly none, so he said
// the same line in each round or had to make one up.
const MOMENTS = ["Opening", "Answer to the gospel", "Answer to an invitation", "Side issue", "Steamroll", "Leaving line"];
const mark = (says: string) => says.match(/^\*([^*]+)\*/)?.[1] ?? "";

describe("the moments of a talk that the role-player plays from the bank", () => {
  it.each(MOMENTS)('names the marker "%s" in his rules', (moment) => {
    expect(sharedBank.split("**Rules for the role-player**")[1]).toContain(`"${moment}`);
  });

  it.each(GROUP_IDS.flatMap((g) => MOMENTS.map((m) => [g, m] as const)))("%s: at least two rows marked %s, so that rounds can differ", (group, moment) => {
    expect(bankClaims(group).filter(([, says]) => mark(says).startsWith(moment)).length).toBeGreaterThanOrEqual(2);
  });
});

describe("the rows marked for one kind of member", () => {
  // Every row the bank gives this kind and not another: what topicRowsFor keeps for him alone.
  const own = (group: (typeof GROUP_IDS)[number], kind: string) => {
    const every = { id: "all", name: "all", rows: bankClaims(group).map(([n]) => n) };
    const others = topicRowsFor(group, every, personas(group).find((k) => k !== kind)!);
    return topicRowsFor(group, every, kind).filter((n) => !others.includes(n));
  };
  const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim();

  it("are kept from the other kinds, wherever the marker names him", () => {
    for (const g of GROUP_IDS) for (const kind of personas(g)) {
      const his = own(g, kind);
      for (const [n, says] of bankClaims(g))
        if (` ${flat(mark(says))} `.includes(` ${flat(kind)} `)) expect(his, `${g}, row ${n}: ${mark(says)}`).toContain(n);
    }
  });

  it("number three or fewer where the table calls him thin, for a thin member's round ends once they are used", () => {
    for (const g of GROUP_IDS) for (const kind of personas(g)) {
      const how = sharedBank.split("\n").map((l) => l.split(" | ")).find((c) => c[1] === kind)![2];
      if (how.startsWith("Thin")) expect(own(g, kind).length, `${g}, ${kind}`).toBeLessThanOrEqual(3);
    }
  });
});
