import { describe, expect, it } from "vitest";
import { checkCard, freshCard, mergeCard } from "../src/card";
import { SAVED, newSession } from "../src/engine";
import { WORDS } from "../src/listen";
import { KEY_TERMS } from "../src/stream";

// From the owner's local run of Dec 19.

const start = () => mergeCard(freshCard("islam", "2026-12-14"), { stage: "turn_to_christ", beginner: true, next: "Crossing rounds." });
const round = (n: number, passed: boolean, drill = "bridge") => ({
  last_round: {
    date: "2026-12-19", drill, round_in_drill: n, counts: [], knowledge: 8, wisdom: 8, character: 8, overall: 8, passed,
    done_well: "He asked leave before he told the gospel.", to_change: null,
  },
});
const bridgeOf = (card: Record<string, unknown>) => card.bridge as { crossing_hits_last5: number; crossing_results?: boolean[] };

describe("the site counts his crossings from his crossing rounds", () => {
  it("adds each crossing round's result, whatever count the coach sends", () => {
    let card = start();
    for (let n = 1; n <= 4; n++) card = mergeCard(card, { ...round(n, true), bridge: { gospel_in_row: 2, crossing_hits_last5: 0, full_passes: 0 } });
    expect(bridgeOf(card).crossing_hits_last5).toBe(4);
    expect(bridgeOf(card).crossing_results).toEqual([true, true, true, true]);
    expect(checkCard(card)).toEqual([]);
  });

  it("counts only his last five crossing rounds", () => {
    let card = start();
    [false, false, true, true, true, true].forEach((passed, i) => { card = mergeCard(card, round(i + 1, passed)); });
    expect(bridgeOf(card).crossing_hits_last5).toBe(4);
  });

  it("leaves the count alone for a round of another drill, and for a round saved twice", () => {
    let card = mergeCard(start(), round(1, true));
    card = mergeCard(card, round(1, true));
    card = mergeCard(card, round(1, true, "full_conversation"));
    expect(bridgeOf(card).crossing_results).toEqual([true]);
  });

  it("takes the count of a card saved before the rounds were kept as that many passes", () => {
    const old = { ...start(), bridge: { gospel_in_row: 2, crossing_hits_last5: 3, full_passes: 0 } };
    expect(bridgeOf(mergeCard(old, round(4, true))).crossing_hits_last5).toBe(4);
  });

  it("tells the coach, after the fourth crossing in four rounds, that no more are needed", () => {
    let card = start();
    for (let n = 1; n <= 4; n++) card = mergeCard(card, round(n, true));
    const note = SAVED("", card, false);
    expect(note).toContain("crossing to Christ: 4 of his last 4 crossing rounds, where 4 of the last 5 are needed, so the crossing is done and no more crossing rounds are needed");
  });

  it("tells the coach the count without calling it done after three", () => {
    let card = start();
    for (let n = 1; n <= 3; n++) card = mergeCard(card, round(n, true));
    const note = SAVED("", card, false);
    expect(note).toContain("crossing to Christ: 3 of his last 3 crossing rounds, where 4 of the last 5 are needed.");
    expect(note).not.toContain("is done");
  });
});

describe("the note that opens a session", () => {
  it("does not say he has no card when the site holds his card's fields", () => {
    const header = newSession(null, "2026-12-19", start()).header;
    expect(header).not.toContain("He has no card for this group yet");
    expect(header).toContain("Its fields, as the website holds them:");
  });

  it("still says so when he has none", () => {
    expect(newSession(null, "2026-12-19").header).toContain("He has no card for this group yet.");
  });
});

describe("the hearing is told the terms it misheard", () => {
  // "voodoo" for wudu, "dean" for deen, "encodasognaticus" for Codex Sinaiticus, "people of the boat" for People of the Book.
  const HEARD_WRONG = ["wudu", "deen", "Codex Sinaiticus", "People of the Book"];

  it("gives them to the streamed hearing and to Whisper", () => {
    expect(KEY_TERMS).toEqual(expect.arrayContaining(HEARD_WRONG));
    for (const term of HEARD_WRONG) expect(WORDS).toContain(term);
  });
});
