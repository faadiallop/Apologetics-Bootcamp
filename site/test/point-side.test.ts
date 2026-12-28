import { describe, expect, it } from "vitest";
import { CHECKED, coachRequest } from "../src/anthropic";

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

  // Release run 51334558064 (Jewish people): the coach took "Those were angels, messengers sent by God" and gave row 46,
  // which answers another point of his, "God is not a man" (Numbers 23:19); no row of the bank answers the claim it took.
  it("is answered by a row whose member makes that same claim", () => {
    const tool = coachRequest("islam", "practice").tools.find((t) => t.name === "check_point")!;
    const row = (tool.input_schema as { properties: { row: { description: string } } }).properties.row;
    expect(row.description).toContain("a row whose member's words make that same claim, never a row on another point of his");
    expect(JSON.stringify(coachRequest("islam", "practice").system)).toContain("A row on another point of his, even a near one, is not its answer. Where no row answers the moment you chose, coach it all the same");
  });

  // Release run 52361970019 (atheism): the coach gave row 35's answer, "Agree an assertion isn't an argument; give the
  // argument", as what she had left out. It holds no argument, so her own argument, two lines on, was not found to be it.
  it("is not answered by a row that only tells them to give an argument", () => {
    const { system, tools } = coachRequest("atheism", "practice", "coach");
    const words = system.map((b) => b.text).join("\n");
    const row = (tools.find((t) => t.name === "check_point")!.input_schema as { properties: { row: { description: string } } }).properties.row;
    expect(row.description).toContain("nor one whose answer tells them to give an argument without giving it");
    expect(words).toContain("answers no moment: treat it as no row, and give the argument in your own answer");
    expect(CHECKED.anotherClaims).toContain("and its answer does not just tell them to give an argument, give that row");
    expect(words).toContain("Agree an assertion isn't an argument; give the argument (SOP C)");
  });
});
