import { describe, expect, it } from "vitest";
import { isHers } from "../src/ending-parts.mjs";
import { isTheirs } from "../rounds/practice-shape.mjs";

// The website's test of a line quoted as hers (src/ending-parts.mjs) is the practice rounds' own, so it never passes on
// a line that a round would fail. Release run 51136006893, atheism: "What would count as evidence against it?", where
// she said "What do you think would count as evidence against it?".
describe("a line quoted as hers", () => {
  it("is judged as the rounds judge it", () => {
    const said = ["What do you think would count as evidence against it?", "Thanks for talking, Sam."];
    const lines = said.map((s) => `Trainee: ${s}`);
    for (const q of ["What would count as evidence against it?", "What do you think would count as evidence against it?", "what do you think … against it", "Thanks for talking", ""])
      expect(isHers(q, lines), q).toBe(isTheirs(q, said));
  });
});
