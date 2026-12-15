import { describe, expect, it } from "vitest";
import { TOOLS } from "../src/anthropic";

const endRound = TOOLS.find((t) => t.name === "end_round")!;
const how = (endRound.input_schema.properties as Record<string, { enum: string[]; description: string }>).how;

describe("7: the coach is told what each round ending means", () => {
  it("offers the ending for a round whose turns ran out", () => {
    expect(how.enum).toContain("turns ran out");
  });

  it("defines every ending it offers, so none falls to other by doubt", () => {
    for (const ending of how.enum) expect(how.description).toMatch(new RegExp(`"${ending}"\\s*(:|means|—)`));
  });

  it("says a round that reached its turns without its goal ran out of turns", () => {
    expect(how.description).toMatch(/"turns ran out"[^;]*turns/);
  });

  it("keeps other for an ending none of the others names", () => {
    expect(how.description).toMatch(/"other"[^;]*none of the (others|above)/);
  });
});
