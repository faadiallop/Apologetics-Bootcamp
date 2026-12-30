import { describe, expect, it } from "vitest";
import practice from "../prompts/practice-on-the-site.md";
import { practiceSystem } from "../src/materials";

// Release run 52637490529 (Islam): stopped at his own table, the member said "I must be on my way now". The training's
// rule on this never reached a practice, which said only that he may leave.
describe("a member who wants to break off does it from the scene", () => {
  it("is told so where his lines are ruled, in the part the member is given", () => {
    const step = practice.split("\n").find((l: string) => l.startsWith("4. "))!;
    expect(step).toContain("one at his own table, door or church has nowhere to go");
    expect(practiceSystem("islam", "member").join("\n")).toContain(step);
  });
});
