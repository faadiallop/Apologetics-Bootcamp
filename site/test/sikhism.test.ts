import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GROUP_IDS, GROUP_NAMES, TACTICS_FOR, TACTIC_IDS } from "../src/card";
import { GROUPS } from "../src/materials";
import { GATHERED_FOR_PRACTICE, bankClaims, personas, topicRowsFor } from "../src/practice";
import { KEY_TERMS } from "../src/stream";

// Sikhs join the site as a seventh group, trained from their SOP, The Torn Account.

describe("the Sikh group", () => {
  it("is one of the site's groups, after the six before it", () => {
    expect(GROUP_IDS).toContain("sikhism");
    expect(GROUP_IDS.indexOf("sikhism")).toBe(6);
    expect(GROUP_NAMES.sikhism).toBe("Sikhism");
    expect(TACTICS_FOR.sikhism).toEqual(TACTIC_IDS);
  });

  it("trains from its own SOP, response bank, training plan and fixed pieces", () => {
    const g = GROUPS.sikhism;
    expect(g.name).toBe("Sikhs");
    expect(g.sop).toMatch(/^# Sikhs/);
    expect(g.sop).toContain("The Torn Account");
    expect(g.bank).toMatch(/^## The Torn Account: Sikh responses/m);
    expect(g.plan).toMatch(/^## Training plan: The Torn Account/m);
    expect(g.fixed).toMatch(/^# Sikhs \(The Torn Account\)/);
  });

  // That it has practice topics, each tied to real bank rows, practice-topics.test.ts checks for every group.
  it("has the personas the shared bank gives it, the easiest three first", () => {
    expect(personas("sikhism").slice(0, 3)).toEqual(["Cultural Sikh", "Student speaker", "Initiated Sikh"]);
  });

  // A row marked for one kind of member goes to that kind alone. A mark that names no kind would give it to all eight,
  // and a cultural Sikh would say that he had taken a vow with amrit.
  it("marks a row only with one of those personas, or with a kind of answer", () => {
    const marks = bankClaims("sikhism").flatMap(([, said]) => said.match(/^\*([^*]+):\*/)?.[1] ?? []);
    const kinds = [...personas("sikhism"), "Answer to the gospel", "Side issue", "Leaving line", "Steamroll", "Opening"];
    expect(marks.length).toBeGreaterThan(10);
    expect(marks.flatMap((mark) => mark.split(", ")).filter((mark) => !kinds.includes(mark))).toEqual([]);
    const vow = bankClaims("sikhism").filter(([, said]) => said.includes("I took that vow with amrit")).map(([row]) => row);
    expect(vow).toHaveLength(1);
    const topic = { id: "vow", name: "The vow", rows: vow };
    expect(topicRowsFor("sikhism", topic, "Initiated Sikh")).toEqual(vow);
    expect(topicRowsFor("sikhism", topic, "Cultural Sikh")).toEqual([]);
  });

  // "If he says that patience is enough, see row 120": a coach not given that row would have to make the answer up.
  it("leaves out of Haiku's training no row that the lesson or the training plan sends the coach to", () => {
    const [first, last] = GATHERED_FOR_PRACTICE.sikhism;
    const sentTo = [...`${GROUPS.sikhism.sop}\n${GROUPS.sikhism.plan}`.replace(/ \([^()]*\)(?=, \d)/g, "").matchAll(/\brows? (\d+(?:(?:, and |, | and )\d+)*)/gi)].flatMap((m) => m[1]!.match(/\d+/g)!.map(Number));
    expect(sentTo).toEqual(expect.arrayContaining([1, 23, 96, 100, 112, 113, 120]));
    expect(sentTo.filter((row) => row >= first && row <= last)).toEqual([]);
  });

  // The coach has him say "Guru Granth Sahib", never only "the Granth", so the site's hearing listens for it.
  it("has the site's hearing listen for the name of its scripture and of its house of worship", () => {
    expect(KEY_TERMS).toEqual(expect.arrayContaining(["Guru Granth Sahib", "gurdwara"]));
  });

  it("is on the page's list of groups and names its members", () => {
    const page = readFileSync("public/index.html", "utf8");
    expect(page).toMatch(/\["sikhism", "Sikhism"\]/);
    expect(page).toMatch(/sikhism: "Sikhs"/);
    expect(JSON.parse(readFileSync("public/manifest.webmanifest", "utf8")).description).toContain("Sikhs");
  });
});
