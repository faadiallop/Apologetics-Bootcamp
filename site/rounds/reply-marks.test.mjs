import { describe, expect, it } from "vitest";
import { saysEnd, withoutSentenceMarks } from "./reply-marks.mjs";

describe("withoutSentenceMarks (C1)", () => {
  it("makes a reply equal to the pieces the page spoke when they differ only in sentence marks and spaces", () => {
    const spoken = ["He left in 607 B.", "C.", "E.", "for good."].join(" ");
    expect(withoutSentenceMarks(spoken)).toBe(withoutSentenceMarks("He left in 607 B.C.E. for good."));
  });
  it("makes a reply equal to one that differs from it in sentence marks", () => {
    expect(withoutSentenceMarks("He left in 607 BCE for good")).toBe(withoutSentenceMarks("He left in 607 B.C.E. for good."));
  });
  it("keeps replies apart that differ in their words", () => {
    expect(withoutSentenceMarks("He left in 608 B.C.E. for good.")).not.toBe(withoutSentenceMarks("He left in 607 B.C.E. for good."));
  });
});

describe("saysEnd (C2)", () => {
  it.each(["[END]", "**[END]**", "[END].", ""])("is true for %j", (reply) => {
    expect(saysEnd(reply)).toBe(true);
  });
  it("is false for an ordinary reply", () => {
    expect(saysEnd("Why do you trust the Watchtower's date?")).toBe(false);
  });
});
