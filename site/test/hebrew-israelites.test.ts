import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GROUP_IDS, GROUP_NAMES, TACTICS_FOR, TACTIC_IDS } from "../src/card";
import { GROUPS, coachSystem } from "../src/materials";
import { GATHERED_FOR_PRACTICE, bankClaims, personas, practiceStart } from "../src/practice";

// The Hebrew Israelites join the site as a group of their own, trained from their SOP, The Curse Bearer.

const G = "hebrew-israelites";

describe("the Hebrew Israelites group", () => {
  it("is one of the site's groups, after the six before it", () => {
    expect(GROUP_IDS.indexOf(G)).toBe(6);
    expect(GROUP_NAMES[G]).toBe("Hebrew Israelites");
    expect(TACTICS_FOR[G]).toEqual(TACTIC_IDS);
  });

  it("trains from its own SOP, response bank, training plan and fixed pieces", () => {
    const g = GROUPS[G];
    expect(g.name).toBe("Hebrew Israelites");
    expect(g.sop).toMatch(/^# Hebrew Israelites/);
    expect(g.sop).toContain("The Curse Bearer");
    expect(g.bank).toMatch(/^## The Curse Bearer: Hebrew Israelite responses/m);
    expect(g.plan).toMatch(/^## Training plan: The Curse Bearer/m);
    expect(g.fixed).toMatch(/^# Hebrew Israelites \(The Curse Bearer\)/);
  });

  // That its practice topics are tied to real bank rows, practice-topics.test.ts checks for every group.
  it("has the personas the shared bank gives it, the three he must pass first", () => {
    expect(personas(G)).toEqual(["New seeker", "Camp member", "Camp teacher", "Sabbath keeper", "Independent Israelite"]);
  });

  it("is on the page's list of groups and names its members", () => {
    const page = readFileSync("public/index.html", "utf8");
    expect(page).toMatch(/\["hebrew-israelites", "Hebrew Israelites"\]/);
    expect(page).toMatch(/"hebrew-israelites": "Hebrew Israelites"/);
  });

  // Groups differ over the nations. The Israel of God, a Sabbath congregation, says that they may come in; a camp such as
  // Israel United in Christ, that only Israel can repent. So a Sabbath keeper is never given the camp's claim, nor a camp
  // member the congregation's.
  it("gives each kind of member what his own kind says of the nations", () => {
    const claims = new Map(bankClaims(G));
    const says = (member: string) => {
      const got = practiceStart(G, { topic: "nations", member }, () => 0);
      if ("error" in got) throw new Error(got.error);
      return got.topic.rows.map((r) => claims.get(r)!).join("\n");
    };
    const onlyIsrael = "there is only one nation that can repent, and they are the Israelites", welcome = "Salvation is open to ALL people";
    for (const camp of ["Camp member", "Camp teacher"]) {
      expect(says(camp)).toContain(onlyIsrael);
      expect(says(camp)).not.toContain(welcome);
    }
    expect(says("Sabbath keeper")).toContain(welcome);
    expect(says("Sabbath keeper")).not.toContain(onlyIsrael);
  });

  // Haiku's training is not given the rows gathered for practice (haiku-banks.test.ts), and no training is given the second
  // file, whose numbers run on from theirs. So nothing it is given may send the coach to one of them.
  it("sends a coach on Haiku to no row that he is not given", () => {
    const [first, last] = GATHERED_FOR_PRACTICE[G];
    const given = coachSystem(G, [first, last])[1] + GROUPS[G].fixed;
    const pointers = given.match(/\brows? \d+(?:(?: \([^)\d]*\))?(?:,? and |,? or |, | to |–)\d+)*/gi)!;
    expect(pointers.length).toBeGreaterThan(30);
    const numbers = pointers.flatMap((list) => [...list.matchAll(/(\d+)(?:(?: to |–)(\d+))?/g)])
      .flatMap(([, from, to = from]) => Array.from({ length: Number(to) - Number(from) + 1 }, (_, i) => Number(from) + i));
    expect(numbers.filter((n) => n >= first)).toEqual([]);
  });
});
