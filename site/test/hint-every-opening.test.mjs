import { describe, expect, it } from "vitest";
import { asksOneThing, hintOf } from "../rounds/practice-shape.mjs";
import { withOneAsk } from "../src/hint";

// Release run 52637490529 (Islam): the hint reached her whole, since the site knew no ask that opens "To whom". The
// round's check knew it, and the release stopped.
const reply = (ask) => `Time out. Coach here. He says Jesus prayed. Try asking him, "${ask}" Back to Karim.`;

describe("a second ask is cut off however the first opens", () => {
  it("cuts the hint that stopped the release", () => {
    expect(withOneAsk(reply("To whom did he pray, and how does he speak of himself in that prayer?"))).toBe(reply("To whom did he pray?"));
  });

  it.each([
    "To whom did he pray", "In what verse does he say so", "By whose word was it made", "Or did he mean it", "Might he mean more",
    "Didn't he say so", "Shall we read it", "Must a prophet die so", "For whom did he die", "Who is speaking",
  ])("%s", (first) => {
    const said = withOneAsk(reply(`${first}, and what does that tell you?`));
    expect(said).toBe(reply(`${first}?`));
    expect(asksOneThing(hintOf(said))).toBe(true);
  });

  it.each([
    "To whom did he pray in that garden?", "In that chapter he prays and gives thanks. To whom does he pray?",
    "I agree that he prayed, and what did he ask for?", "To him who overcomes he gives a crown, and what is that crown?",
  ])("leaves one ask as it was: %s", (one) => {
    expect(withOneAsk(reply(one))).toBe(reply(one));
  });
});
