import { describe, expect, it } from "vitest";
import { unheardReply } from "../rounds/reply-marks.mjs";

// "Every reply was spoken" failed three times in runs 51051093906 and 51065757865 and named no reply. The round now
// names the first reply whose opening was not heard, so the next failure shows its cause.
describe("the reply a round did not hear", () => {
  it("is none when each reply's opening was heard, whatever the marks and spaces", () => {
    expect(unheardReply(["Here's Ronen. <member>Shalom.</member>", ""], ["Here's Ronen.", "Shalom."])).toBeNull();
  });

  it("is the first reply whose opening was not heard, with its turn", () => {
    expect(unheardReply(["One.", "Two words here.", "Three."], ["One.", "Three."])).toEqual({ turn: 2, reply: "Two words here." });
  });
});
