import { describe, expect, it } from "vitest";
import practice from "../prompts/practice-on-the-site.md";
import { practiceSystem } from "../src/materials";

// Release run 52637490529 (Islam): stopped at his own table, the member said "I must be on my way now". The training's
// rule on this never reached a practice, which said only that he may leave.
describe("a member who ends the talk himself ends it from the scene", () => {
  it("is told so at the step on the end, in the part the member is given", () => {
    const step = practice.split("\n").find((l: string) => l.startsWith("6. "))!;
    expect(step).toContain("one in his own place (his table, his door, his church) stays there");
    expect(practiceSystem("islam", "member").join("\n")).toContain(step);
  });
});
