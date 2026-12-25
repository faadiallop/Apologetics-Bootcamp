import { describe, expect, it } from "vitest";
import { coachRequest } from "../src/anthropic";
import { GROUP_IDS } from "../src/card";
import practiceInstructions from "../prompts/practice-on-the-site.md";
import skill from "../../skills/apologetics-boot-camp/SKILL.md";

// Blueprint 511, T2, C4: the practice coach is given the skill's own member rules (which arguments he may use, what
// he does when no row fits, how often he restates a point), taken from the skill itself, with no second copy in the
// practice instructions; on the topic, the practice instructions still win.
const memberRules = skill.split("\n").find((l) => l.startsWith("    - only the arguments recorded in the group's material")) ?? "";

describe("C4: practice takes the member rules from the skill", () => {
  it("finds the skill's rule on arguments, unmatched claims and restating", () => {
    expect(memberRules).toContain("If no row fits what he just said");
    expect(memberRules).toContain("never unchanged twice in a row");
    expect(memberRules).toContain("He may mention a true verse or a well-known fact in passing, as a real member would, but he rests no argument on it: his arguments are the recorded ones, and no stronger.");
    expect(memberRules).toContain("Any other verse, source, person, date or fact the group's material doesn't give, he leaves unsaid; he makes none up, and misquotes none.");
  });

  it.each(GROUP_IDS)("for %s: the system prompt holds the skill's rule word for word", (g) => {
    const system = coachRequest(g, "practice").system.map((b) => b.text).join("\n");
    expect(system).toContain(memberRules.replace(/^\s*- /, ""));
  });

  it("the practice instructions keep no copy of their own, and say they win on the topic", () => {
    expect(practiceInstructions).not.toContain("never stronger arguments than the group really makes");
    expect(practiceInstructions).toContain("On the topic, these instructions win");
  });
});
