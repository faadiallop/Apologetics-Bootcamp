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
    // Release run 51577871752: a priest called the trainee "Father" back, four times.
    expect(step).toContain("He gives them no title either");
  });

  // The owner, Dec 22, 2026: the website says his goodbye itself (src/ending.ts), so the coach gives only his answer
  // to their last words.
  it("asks for his answer to their last words alone, in one sentence, with no goodbye", () => {
    const end = coachRequest("islam", "practice").tools.find((t) => t.name === "answer_last_words")!;
    const reply = (end.input_schema as { properties: { reply: { description: string } } }).properties.reply.description;
    expect(reply).toContain("in one sentence, whether or not it was a question");
    expect(reply).toContain("give no thanks, no goodbye and no reason for leaving, and name nothing in the scene");
    const step = practice.split("\n").find((l: string) => l.startsWith("7. "))!;
    expect(step).toContain("First call `answer_last_words` with his answer to the point they made in their last words, in one sentence, a question or not");
    expect(step).toContain("so give no thanks, no goodbye and no reason for leaving, and name nothing in the scene");
  });
});
