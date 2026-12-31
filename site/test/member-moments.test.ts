import { describe, expect, it } from "vitest";
import sharedBank from "../../skills/apologetics-boot-camp/sops/20-response-bank.md";
import { GROUP_IDS } from "../src/card";
import { GROUPS } from "../src/materials";
import { bankClaims, personas, topicRowsFor } from "../src/practice";

// The role-player begins a talk, answers the gospel and an invitation, raises side issues, interrupts and leaves only
// from the rows marked for that moment, "varied across rounds" (20-response-bank.md, "Rules for the role-player").
// Until Dec 25, 2026 every group had fewer than two rows for at least two of these moments, and mostly none, so he said
// the same line in each round or had to make one up. The rows that mend it stand in each group's further responses.
const MOMENTS = ["Opening", "Answer to the gospel", "Answer to an invitation", "Side issue", "Steamroll", "Leaving line"];
const mark = (says: string) => says.match(/^\*([^*]+)\*/)?.[1] ?? "";
/** What a group's further responses say before their rows. */
const heading = (group: (typeof GROUP_IDS)[number]) => GROUPS[group].more!.split("\n| # |")[0];

describe("the moments of a talk that the role-player plays from the bank", () => {
  // The rules that every group shares name all but the opening, which only the further responses have, and they name it.
  it.each(MOMENTS)('names the marker "%s" in his rules', (moment) => {
    for (const g of GROUP_IDS) expect(sharedBank.split("**Rules for the role-player**")[1] + heading(g), g).toContain(`"${moment}`);
  });

  it.each(GROUP_IDS.flatMap((g) => MOMENTS.map((m) => [g, m] as const)))("%s: at least two rows marked %s, so that rounds can differ", (group, moment) => {
    expect(bankClaims(group).filter(([, says]) => mark(says).startsWith(moment)).length).toBeGreaterThanOrEqual(2);
  });
});

describe("the rows marked for one kind of member", () => {
  // For each row, the kinds whose lists topicRowsFor keeps it on.
  const keptFor = (group: (typeof GROUP_IDS)[number]) => {
    const every = { id: "all", name: "all", rows: bankClaims(group).map(([n]) => n) };
    const lists = personas(group).map((kind) => ({ kind, rows: new Set(topicRowsFor(group, every, kind)) }));
    return (row: number) => lists.filter(({ rows }) => rows.has(row)).map(({ kind }) => kind);
  };
  const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim();
  // The rows whose marker names this kind: his recorded lines. A row can also be left to one kind because every other has
  // given it up (NOT_HELD), as Islam's 106 is to the mosque elder; that makes it no line of his own.
  const names = (says: string, kind: string) => ` ${flat(mark(says))} `.includes(` ${flat(kind)} `);
  const named = (group: (typeof GROUP_IDS)[number], kind: string) => bankClaims(group).filter(([, says]) => names(says, kind));

  // A marker may name more than one kind, as many of the Hebrew Israelites' do ("*Camp member, camp teacher:*").
  it("are given to each kind that the marker names, and kept from the others", () => {
    for (const g of GROUP_IDS) {
      const kept = keptFor(g);
      for (const [n, says] of bankClaims(g)) {
        const theirs = personas(g).filter((kind) => names(says, kind));
        if (theirs.length) expect(kept(n), `${g}, row ${n}: ${mark(says)}`).toEqual(theirs);
      }
    }
  });

  it("number three or fewer where he is called thin, for a thin member's round ends once they are used", () => {
    const filledOut: string[] = [];
    for (const g of GROUP_IDS) for (const kind of personas(g)) {
      const how = sharedBank.split("\n").map((l) => l.split(" | ")).find((c) => c[1] === kind)![2];
      if (!how.startsWith("Thin")) continue;
      // The table every group shares was written from the first responses. The further ones say whom they fill out.
      if (heading(g).includes(kind)) filledOut.push(kind);
      expect(named(g, kind).length > 3, `${g}, ${kind}`).toBe(heading(g).includes(kind));
    }
    expect(filledOut).toEqual(["Quran-only", "Fading Witness", "Raised Orthodox, now atheist", "Agnostic", "Spiritual but not religious", "Fading member", "Ex-member, done with religion"]);
  });
});
