import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { coachRequest } from "../src/anthropic";
import { coachNamed } from "../src/coach-name.mjs";
import type { Coach } from "../src/coach-name.mjs";
import type { Mode } from "../src/sittings";
import { LOCAL, PRACTICE, TRAINING, site } from "./coach-turn";
import { post, says, useBridge } from "./stand-ins";

// Blueprint #391, T2, C34: what a coach is given of each group's bank, seen through the site's coach request and its
// turn endpoint.

const setting = vi.hoisted(() => ({}) as Record<"training" | "practice", { model: string; effort: string; thinking: boolean; helps: boolean }>);
vi.mock("../coach.json", () => ({ default: setting }));

const SONNET = coachNamed("sonnet:low"), HAIKU = coachNamed("haiku:low");
Object.assign(setting, { training: SONNET, practice: SONNET });

// The rows that pull request #552 added to each group's bank, by the first and the last of their numbers, and those of the
// Sikhs' that are of the same kind and that neither their lesson nor their training plan sends anyone to.
const ADDED: Record<string, [number, number]> = {
  islam: [79, 112],
  "jehovahs-witnesses": [67, 92],
  "jewish-people": [52, 82],
  atheism: [81, 104],
  "icon-veneration": [60, 79],
  "latter-day-saints": [21, 41],
  sikhism: [101, 111],
};

const bank = (group: string) =>
  readFileSync(`../skills/apologetics-boot-camp/sops/${group}/20-response-bank-${group}.md`, "utf8").trim();
const numberOf = (line: string) => Number(/^\|\s*(\d+)\s*\|/.exec(line)?.[1] ?? NaN);
const without = (group: string) => {
  const [first, last] = ADDED[group]!;
  return bank(group).split("\n").filter((l) => !(numberOf(l) >= first && numberOf(l) <= last)).join("\n");
};
/** The group's own bank as the coach is given it. */
const given = (system: unknown) =>
  (system as { text: string }[]).map((b) => b.text).join("").split('<file name="sops/group-response-bank.md">\n')[1]!.split("\n</file>")[0]!;

const inRequest = (group: string, mode: Mode, coach?: Coach) => given(coachRequest(group, mode, "coach", coach).system);

describe("C34: the rows gathered for practice", () => {
  for (const group of Object.keys(ADDED)) {
    it(`C34: ${group}: Haiku in training is given all the bank but them`, () => {
      const rows = (text: string) => text.split("\n").filter((l) => numberOf(l) > 0).length;
      expect(rows(bank(group)) - rows(without(group))).toBe(ADDED[group]![1] - ADDED[group]![0] + 1);
      expect(inRequest(group, "training", HAIKU)).toBe(without(group));
      setting.training = HAIKU;
      try {
        expect(inRequest(group, "training")).toBe(without(group));
      } finally {
        setting.training = SONNET;
      }
    });

    it(`C34: ${group}: Sonnet in training is given them all, and so is either in practice`, () => {
      expect(inRequest(group, "training", SONNET)).toBe(bank(group));
      expect(inRequest(group, "training")).toBe(bank(group));
      // Practice gives the coach the member's columns, row by row.
      const numbers = (text: string) => text.split("\n").map(numberOf).filter((n) => n > 0);
      for (const coach of [SONNET, HAIKU]) expect(numbers(inRequest(group, "practice", coach))).toEqual(numbers(bank(group).split(/\n(?=## )/)[0]!));
    });
  }
});

const bridge = useBridge();

describe("C34: a coach named for one run at a local address", () => {
  /** What the coach was given of the bank in a turn on the local copy. */
  async function turnWith(named: string, group: string, body: object = TRAINING) {
    bridge.play(says("s", "Go on."));
    const done = await post(site({ ...bridge.env(), COACH: named }), LOCAL, { ...body, group });
    return given((done.sent[0]!.system as string[]).map((text) => ({ text })));
  }

  for (const group of Object.keys(ADDED))
    it(`C34: ${group}: Haiku named for training is given all but them, and Sonnet all`, async () => {
      expect(await turnWith("haiku:low", group)).toBe(without(group));
      setting.training = HAIKU;
      try {
        expect(await turnWith("sonnet:low", group)).toBe(bank(group));
      } finally {
        setting.training = SONNET;
      }
    });

  it("C34: Haiku named for practice is given them", async () => {
    expect(await turnWith("haiku:low", "islam", PRACTICE)).toContain("\n| 112 |");
  });
});
