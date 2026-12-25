import { describe, expect, it } from "vitest";
import { coachCalls, coachStepsReport, stepLine } from "./coach-steps.mjs";

const step = (run, at, kind, fields = {}) => ({ run, at, kind, ...fields });

describe("the record of the coach's steps in a round's report", () => {
  it("groups the steps by each time the site asked him, in order", () => {
    const calls = coachCalls([step("a", 0, "start"), step("a", 5, "text"), step("b", 10, "start"), step("a", 6, "end")]);
    expect(calls.map((c) => c.run)).toEqual(["a", "b"]);
    expect(calls[0].steps.map((s) => s.kind)).toEqual(["start", "text", "end"]);
  });

  it("says whether an end of the practice was refused or taken, and what the tool answered", () => {
    expect(stepLine(step("a", 2500, "tool", { name: "end_practice", refused: true }), 0)).toBe("+2.5s he called end_practice, and the site refused it as too early");
    expect(stepLine(step("a", 1000, "tool", { name: "end_practice", refused: false, last: true }), 0))
      .toBe("+1.0s he called end_practice, and the site took it; the site ends his turn after this message");
    expect(stepLine(step("a", 0, "tool", { name: "end_practice", worked: "Who sent you?" }), 0)).toBe('+0.0s he called end_practice with "Who sent you?" as the line that worked');
    expect(stepLine(step("a", 0, "reply", { name: "end_practice", text: "Coach him first." }), 0)).toBe('+0.0s the tool end_practice answered: "Coach him first."');
    expect(stepLine(step("a", 0, "check", { answer: "left" }), 0)).toBe("+0.0s the answer check on the claim gave left");
    expect(stepLine(step("a", 0, "fit", { claim: "He slept.", said: "no | yes" }), 0)).toBe('+0.0s the fit check, asked whether his answer is one to "He slept.", said no | yes');
  });

  it("says when the model began, and how much of what it was given came from the cache", () => {
    expect(stepLine(step("a", 700, "began", { with: "thinking", cached: 21000, wrote: 300, fresh: 4 }), 0))
      .toBe("+0.7s the model began, with thinking (21000 tokens read from the cache, 300 written to it, 4 neither)");
  });

  it("marks words that were only the member's", () => {
    expect(stepLine(step("a", 0, "text", { coach: false, said: "<member>Peace.</member>" }), 0)).toBe(`+0.0s he said (the member's words only): "<member>Peace.</member>"`);
    expect(stepLine(step("a", 0, "text", { coach: true, said: "Well done." }), 0)).toBe(`+0.0s he said: "Well done."`);
  });

  it("shows the last few times in full and counts the rest", () => {
    const steps = Array.from({ length: 8 }, (_, i) => step(`r${i}`, i * 1000, "start", { messages: i + 1, last: "hi" }));
    const lines = coachStepsReport(steps, 3);
    expect(lines[0]).toBe("The site asked the coach 8 times; the last 3 follow.");
    expect(lines.filter((l) => /^\d+\.$/.test(l))).toEqual(["6.", "7.", "8."]);
  });

  it("says so when the bridge gave no record", () => {
    expect(coachStepsReport(null)).toEqual(["The coach bridge gave no record of his steps."]);
    expect(coachStepsReport([])).toEqual(["The coach bridge recorded no steps."]);
  });
});
