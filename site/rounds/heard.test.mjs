import { describe, expect, it } from "vitest";
import { byVoice, heardLines, talkMs } from "./heard.mjs";

describe("byVoice", () => {
  it("parts the member's words from the coach's, in the order spoken", () => {
    expect(byVoice("Here's Bilal at his table.\n\n<member>Peace, my friend.</member>\n\nTime out. <MEMBER>Go on.</MEMBER>")).toEqual([
      { member: false, text: "Here's Bilal at his table." },
      { member: true, text: "Peace, my friend." },
      { member: false, text: "Time out." },
      { member: true, text: "Go on." },
    ]);
  });
  it("leaves a reply with no marks whole, in the coach's voice", () => {
    expect(byVoice("Good. Ask him why.")).toEqual([{ member: false, text: "Good. Ask him why." }]);
  });
});

describe("heardLines", () => {
  it("names the member's voice and leaves no mark", () => {
    expect(heardLines("SITE", "Ready? <member>Who sent you?</member>")).toBe("SITE: Ready?\n\nSITE, in the member's voice: Who sent you?");
  });
});

describe("talkMs", () => {
  it("counts the words that are heard and said, not the member's marks, at three a second and one second more", () => {
    expect(talkMs("<member>I should get going now.</member>", "Take care, Barry. Goodbye.")).toBeCloseTo(4000);
    expect(talkMs("", "Yes, I would.")).toBeCloseTo(2000);
  });
});
