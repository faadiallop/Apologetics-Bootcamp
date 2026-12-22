import { describe, expect, it } from "vitest";
import { CHECKED, coachRequest } from "../src/anthropic";

// Run 50933139308 (Islam, both tries): the coach gave as "the member's strongest point" the Christian answer to it
// ("The Qur'an cannot be the judge that sorts true from corrupted in the Gospel"), so the check and the coaching
// judged the wrong point. The check asks for a claim the member made for his side.
describe("the point the check asks for", () => {
  it("is a claim the member made for his side, not an answer to it", () => {
    const tool = coachRequest("islam", "practice").tools.find((t) => t.name === "check_point")!;
    const point = (tool.input_schema as { properties: { point: { description: string } } }).properties.point;
    expect(point.description).toContain("a claim he made for his side");
    expect(point.description).toContain("not an answer to it");
  });

  // Replays of Dec 22, 2026 (run 51109589359: Jewish 51082, atheism 51065, LDS 51090): the coach checked, as the
  // member's strongest point, a line where he gave ground ("he didn't know where that 'shouldn't' comes from"), and
  // the coaching then named it. A point he granted her is not one he holds.
  it("is one he held to, never something he granted her", () => {
    const tool = coachRequest("islam", "practice").tools.find((t) => t.name === "check_point")!;
    const point = (tool.input_schema as { properties: { point: { description: string } } }).properties.point;
    expect(point.description).toContain("and held to");
    expect(point.description).toContain("never something he granted her");
    expect(CHECKED.theirs).toContain("never something he granted her");
  });
});
