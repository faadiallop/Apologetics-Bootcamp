import { describe, expect, it } from "vitest";
import { coachSystem } from "../src/materials";

// Blueprint 322, D1: the site counts passing sets for finding the flaws alone;
// Experts and facts is counted by passes in a row, so the coach's prompt must not
// name it among the tactics the site counts in sets.
describe("Blueprint 322, D1: the coach's prompt names finding the flaws alone as counted in sets", () => {
  it("names finding the flaws, and not experts and facts, where it speaks of passing sets", () => {
    const [shared] = coachSystem("islam");
    const preamble = shared.slice(0, shared.indexOf('<file name="SKILL.md">'));
    const sets = preamble.split("\n").filter((line) => /passing sets/i.test(line));
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatch(/finding the flaws/i);
    expect(sets[0]).not.toMatch(/experts and facts/i);
  });
});
