import { describe, expect, it } from "vitest";
import practice from "../prompts/practice-on-the-site.md";
import { practiceSystem } from "../src/materials";

// Release run 52637490529 (Islam): stopped at his own table, the member said "I must be on my way now". The training's
// rule on this never reached a practice, which said only that he may leave.
describe("a member who wants to break off does it from the scene", () => {
  it("is told so where his lines are ruled, in the part the member is given", () => {
    const step = practice.split("\n").find((l: string) => l.startsWith("4. "))!;
    expect(step).toContain("When he wants to break off, his line fits where he is: one passing through goes on his way, but one in his own "
      + "place (his door, table, stall, mosque or church) stays, and turns to his work or to someone else, or wishes them well.");
    expect(practiceSystem("islam", "member").join("\n")).toContain(step);
  });

  it("ends the practice when he would break off, though he stays where he is", () => {
    const step = practice.split("\n").find((l: string) => l.startsWith("6. "))!;
    expect(step).toContain("sooner if the member would break off or the person says goodbye, end it");
  });
});

// Release run 52730696639 (Latter-day Saints): the scene said he had just finished raking leaves, and he left the talk
// with "I've got to get back to these leaves now", which failed the round.
describe("a member who breaks off does not go back to a job the scene says is finished", () => {
  it("is told so where his lines are ruled, in the part the member is given", () => {
    const step = practice.split("\n").find((l: string) => l.startsWith("4. "))!;
    expect(step).toContain("The scene's words hold: a job it says he has finished is not one he goes back to.");
    expect(practiceSystem("latter-day-saints", "member").join("\n")).toContain(step);
  });
});
