import { describe, expect, it } from "vitest";
import { coachRequest } from "../src/anthropic";

// Run 50933139308 (Islam, both tries): the coach gave as "the member's strongest point" the Christian answer to it
// ("The Qur'an cannot be the judge that sorts true from corrupted in the Gospel"), so the check and the coaching
// judged the wrong point. The check asks for a claim the member made for his side.
describe("the point the check asks for", () => {
  it("is a claim the member made for his side, not an answer to it", () => {
    const tool = coachRequest("islam", "practice").tools.find((t) => t.name === "check_point")!;
    const claim = (tool.input_schema as { properties: { claim: { description: string } } }).properties.claim;
    expect(claim.description).toContain("a claim he made for his side");
    expect(claim.description).toContain("not an answer to it");
  });
});
