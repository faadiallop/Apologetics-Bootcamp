import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GROUP_IDS, GROUP_NAMES, TACTICS_FOR, TACTIC_IDS } from "../src/card";
import { GROUPS } from "../src/materials";
import { PRACTICE_TOPICS, personas } from "../src/practice";

// Idea 357: the Latter-day Saints join the site as a sixth group, trained from their SOP, The Promise Kept.

describe("the Latter-day Saints group", () => {
  it("is one of the site's groups, after the five before it", () => {
    expect(GROUP_IDS).toContain("latter-day-saints");
    expect(GROUP_IDS.indexOf("latter-day-saints")).toBe(GROUP_IDS.length - 1);
    expect(GROUP_NAMES["latter-day-saints"]).toBe("Latter-day Saints");
    expect(TACTICS_FOR["latter-day-saints"]).toEqual(TACTIC_IDS);
  });

  it("trains from its own SOP, response bank, training plan and fixed pieces", () => {
    const g = GROUPS["latter-day-saints"];
    expect(g.sop).toMatch(/^# Latter-day Saints/);
    expect(g.sop).toContain("The Promise Kept");
    expect(g.bank).toMatch(/^## The Promise Kept: Latter-day Saint responses/m);
    expect(g.plan).toMatch(/^## Training plan: The Promise Kept/m);
    expect(g.fixed).toMatch(/^# Latter-day Saints \(The Promise Kept\)/);
  });

  it("has practice topics and the personas the shared bank gives it", () => {
    expect(PRACTICE_TOPICS["latter-day-saints"].length).toBeGreaterThan(0);
    expect(personas("latter-day-saints").slice(0, 3)).toEqual(["Junior missionary", "Senior missionary", "Returned missionary"]);
  });

  it("is on the page's list of groups and names its members", () => {
    const page = readFileSync("public/index.html", "utf8");
    expect(page).toMatch(/\["latter-day-saints", "Latter-day Saints"\]/);
    expect(page).toMatch(/"latter-day-saints": "Latter-day Saints"/);
  });
});
