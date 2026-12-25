import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GROUP_IDS, GROUP_NAMES, TACTICS_FOR, TACTIC_IDS } from "../src/card";
import { GROUPS } from "../src/materials";
import { bankClaims, personas } from "../src/practice";
import { KEY_TERMS } from "../src/stream";

// The Hindus join the site as a seventh group, trained from their SOP, The Debt Paid (the owner, Dec 25, 2026).

describe("the Hinduism group", () => {
  it("is one of the site's groups, after the six before it", () => {
    expect(GROUP_IDS.indexOf("hinduism")).toBe(6);
    expect(GROUP_NAMES.hinduism).toBe("Hinduism");
    expect(TACTICS_FOR.hinduism).toEqual(TACTIC_IDS);
  });

  it("trains from its own SOP, response bank, training plan and fixed pieces", () => {
    const g = GROUPS.hinduism;
    expect(g.sop).toMatch(/^# Hinduism/);
    expect(g.sop).toContain("The Debt Paid");
    expect(g.bank).toMatch(/^## The Debt Paid: Hindu responses/m);
    expect(g.plan).toMatch(/^## Training plan: The Debt Paid/m);
    expect(g.fixed).toMatch(/^# Hindus \(The Debt Paid\)/);
  });

  // That it has practice topics, each tied to real bank rows, practice-topics.test.ts checks for every group.
  it("has the personas the shared bank gives it, easiest first", () => {
    expect(personas("hinduism")).toEqual(["Everyday Hindu", "Devotee", "Vedanta student", "Hare Krishna", "Critic of conversion", "Worried student"]);
  });

  // The site gives a row marked for one kind of member to that kind alone. A mark that names no kind would give the row
  // to all six, and the critic, who says that God forgives no one, would be told to say that Krishna does.
  it("marks a row only with one of those personas, or with a kind of answer", () => {
    const known = [...personas("hinduism"), "Answer to the gospel", "Steamroll", "Leaving line"];
    const marks = bankClaims("hinduism").flatMap(([, said]) => said.match(/^\*([^*]+):\*/)?.[1] ?? []);
    expect(marks.length).toBeGreaterThan(20);
    expect(marks.filter((mark) => !known.includes(mark))).toEqual([]);
  });

  // The site mishears a group's own terms most, and the trainee must say these aloud in the plan's first stage.
  it("has the site's hearing listen for its terms", () => {
    expect(KEY_TERMS).toEqual(expect.arrayContaining(["Gita", "moksha", "Advaita"]));
  });

  it("is named in the installed app's description", () => {
    expect(JSON.parse(readFileSync("public/manifest.webmanifest", "utf8")).description).toContain("Hindus");
  });

  it("is on the page's list of groups and names its members", () => {
    const page = readFileSync("public/index.html", "utf8");
    expect(page).toMatch(/\["hinduism", "Hinduism"\]/);
    expect(page).toMatch(/hinduism: "Hindus"/);
  });
});
