import { describe, expect, it } from "vitest";
import practice from "../prompts/practice-on-the-site.md";

// Run 50937120742 (Jewish people) and run 50933139308 (Islam, both tries): the hint joined a second ask to the first
// with "and". The rule names that very shape as the one to avoid.
describe("the time-out hint", () => {
  it("names a second ask joined by 'and' as what not to give", () => {
    const step = practice.split("\n").find((l: string) => l.startsWith("5. "))!;
    expect(step).toContain('(not "How many times does the chapter name the LORD, and where is each?")');
  });
});
