import { describe, expect, it } from "vitest";
import { ENDING_SCHEMA, MAX_ASKED, MAX_HEARD, endingMessage, readEnding } from "../src/ending";

describe("readEnding", () => {
  it("reads a whole verdict", () => {
    expect(readEnding("end_turn", '{"finished": true}')).toBe(true);
    expect(readEnding("end_turn", '{"finished": false}')).toBe(false);
  });

  it("gives no verdict for an answer cut off or refused", () => {
    expect(readEnding("max_tokens", '{"finished": tr')).toBeNull();
    expect(readEnding("max_tokens", '{"finished": true}')).toBeNull();
    expect(readEnding("refusal", "")).toBeNull();
  });

  it("gives no verdict for an answer it cannot read", () => {
    expect(readEnding("end_turn", "")).toBeNull();
    expect(readEnding("end_turn", "finished")).toBeNull();
    expect(readEnding("end_turn", '{"finished": "yes"}')).toBeNull();
    expect(readEnding("end_turn", "{}")).toBeNull();
    expect(readEnding("end_turn", "null")).toBeNull();
  });

  it("asks for one field and nothing else", () => {
    expect(ENDING_SCHEMA.required).toEqual(["finished"]);
    expect(Object.keys(ENDING_SCHEMA.properties)).toEqual(["finished"]);
    expect(ENDING_SCHEMA.additionalProperties).toBe(false);
  });
});

describe("endingMessage", () => {
  it("gives what was asked, then his words", () => {
    const m = endingMessage("  because the Quran says ", "Why do you believe that?");
    expect(m).toBe("What was last said to him:\nWhy do you believe that?\n\nHis words so far:\nbecause the Quran says");
  });

  it("says when nothing was said to him", () => {
    expect(endingMessage("hello", null)).toContain("(nothing: he speaks first)");
    expect(endingMessage("hello", "  ")).toContain("(nothing: he speaks first)");
  });

  it("keeps the end of words too long to send whole, since the end decides", () => {
    const heard = "a ".repeat(MAX_HEARD) + "and then";
    const asked = "b ".repeat(MAX_ASKED) + "what do you mean?";
    const m = endingMessage(heard, asked);
    expect(m.endsWith("and then")).toBe(true);
    expect(m).toContain("…" + asked.slice(-MAX_ASKED));
    expect(m.length).toBeLessThan(MAX_HEARD + MAX_ASKED + 100);
  });
});
