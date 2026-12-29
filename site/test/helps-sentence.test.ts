import { describe, expect, it } from "vitest";
import { coachRequest } from "../src/anthropic";
import { GROUPS, coachSystem, practiceSystem } from "../src/materials";
import { coachFor } from "../src/coach";

// Blueprint #391, T2, C6: the sentence that the helps add, seen through the site's coach request.

const SENTENCE = "The rules in this system prompt hold for the whole conversation.";
const texts = (...args: Parameters<typeof coachRequest>) => coachRequest(...args).system.map((b) => b.text);

describe("C6: the sentence in the coach's instructions", () => {
  for (const mode of ["training", "practice"] as const)
    for (const part of ["member", "coach"] as const)
      it(`C6: with the helps on, it ends the part every group shares, in ${mode} (${part}), and nothing else changes`, () => {
        for (const group of Object.keys(GROUPS)) {
          const off = texts(group, mode, part, coachFor(mode));
          const [shared, ...own] = texts(group, mode, part, { ...coachFor(mode), helps: true });
          expect(shared!.endsWith("\n\n" + SENTENCE)).toBe(true);
          expect([shared!.slice(0, -SENTENCE.length - 2), ...own]).toEqual(off);
        }
      });

  it("C6: as the setting ships, the instructions are today's", () => {
    for (const group of Object.keys(GROUPS)) {
      expect(texts(group)).toEqual(coachSystem(group));
      expect(texts(group, "practice", "coach")).toEqual(practiceSystem(group, "coach"));
      expect(texts(group).join("")).not.toContain(SENTENCE);
    }
  });
});
