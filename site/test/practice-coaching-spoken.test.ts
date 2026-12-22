import { describe, expect, it } from "vitest";
import { coachRequest, coachingToSay, spokenCoaching } from "../src/anthropic";

// Run 50951048960 (the release, Jehovah's Witnesses' second try): the coaching the end carried opened with the heading
// "Coaching." and the label "A line that worked:", and the website said both aloud. The grader failed it: no one in
// the scene would say a heading. The website leaves the heading and the labels of the coaching's parts out.
describe("the coaching the end carries, said as speech", () => {
  it("leaves out a heading and the labels of its parts", () => {
    expect(spokenCoaching("Coaching. A line that worked: \"Which verse do you mean?\" opened him up.")).toBe("\"Which verse do you mean?\" opened him up.");
    expect(spokenCoaching("Coaching:\nA line that worked: you asked which verse.\nHis strongest point: Michael is Jesus.\nBetter words to try: \"Who is the Alpha?\"\nNext practice: anointed, with an elder."))
      .toBe("you asked which verse. Michael is Jesus. \"Who is the Alpha?\" anointed, with an elder.");
    expect(spokenCoaching("You did well. Better words to try: \"Who is the Alpha?\"")).toBe("You did well. \"Who is the Alpha?\"");
  });

  it("leaves plain spoken coaching as it is", () => {
    const plain = "Coach here. You asked which verse he meant, and that opened him up. Next time, try saying: \"Who is the Alpha and Omega?\"";
    expect(spokenCoaching(plain)).toBe(plain);
    expect(coachingToSay({ coaching: plain })).toBe(plain);
  });

  it("asks for it with no heading and no labels", () => {
    const end = coachRequest("jehovahs-witnesses", "practice").tools.find((t) => t.name === "end_practice")!;
    const coaching = (end.input_schema as { properties: { coaching: { description: string } } }).properties.coaching.description;
    expect(coaching).toContain('with no heading and no labels (not "Coaching." or "A line that worked:")');
  });
});
