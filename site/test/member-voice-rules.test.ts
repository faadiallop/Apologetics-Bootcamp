import { describe, expect, it } from "vitest";
import practice from "../prompts/practice-on-the-site.md";

// Practice rounds of Dec 21-22, 2026: the member spoke of himself by his own name ("Andriy's wife is waiting with the
// car", "Orest says") and called the trainee by his (runs 50939845821, 50926777320), and took his leave in a way the
// scene ruled out ("the sun is going down" after Friday prayer, run 50939845821).
const step = (n: number) => practice.split("\n").find((l: string) => l.startsWith(`${n}. `))!;

describe("the member's voice and his leaving", () => {
  it("speaks of himself as I and calls them by their name", () => {
    expect(step(3)).toContain('He speaks of himself as "I", never by his own name, and calls them by their name, never by his.');
  });

  it("takes his leave as the scene allows, where he is and when", () => {
    expect(step(7)).toContain("a goodbye that fits who he is and the scene you set, where he is and the time of day, raising nothing new");
  });
});
