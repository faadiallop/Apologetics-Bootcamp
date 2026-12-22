import { describe, expect, it } from "vitest";
import { coachRequest } from "../src/anthropic";
import practice from "../prompts/practice-on-the-site.md";

// Run 50945358247: the icon veneration member called the trainee "Mark", a name no one had given, after step 3 told
// him to call them by their name; and in Islam's second try the practice closed with no goodbye from the member, the
// trainee's question to him left unanswered and the parting left empty.
describe("names, and the member's parting", () => {
  it("gives the trainee no name they have not told him", () => {
    const step = practice.split("\n").find((l: string) => l.startsWith("3. "))!;
    expect(step).toContain("If they have not told him their name, he calls them by none.");
  });

  // The website now says the parting itself, unless he has spoken in this turn (src/ending.ts), so the coach is no
  // longer asked to leave it empty.
  it("asks for the parting, answering a last question briefly", () => {
    const end = coachRequest("islam", "practice").tools.find((t) => t.name === "end_practice")!;
    const parting = (end.input_schema as { properties: { parting: { description: string } } }).properties.parting.description;
    expect(parting).not.toContain("Leave it empty");
    expect(parting).toContain("he answers it briefly as he leaves");
  });
});
