import { describe, expect, it } from "vitest";
import { WORDS } from "../src/listen";
import { KEY_TERMS } from "../src/stream";

// Terms the hearing got wrong in the owner's local run of Dec 15: "Ibn Gathir" for Ibn Kathir, "tabs here" for tafsir.
const HEARD_WRONG = ["tafsir", "Ibn Kathir", "Ibn Abbas", "Bukhari", "muhaymin"];

describe("the hearing is told the Islamic terms it misheard", () => {
  it("gives them to the streamed hearing as key terms", () => {
    expect(KEY_TERMS).toEqual(expect.arrayContaining(HEARD_WRONG));
  });

  it("gives them to Whisper in its prompt", () => {
    for (const term of HEARD_WRONG) expect(WORDS).toContain(term);
  });
});
