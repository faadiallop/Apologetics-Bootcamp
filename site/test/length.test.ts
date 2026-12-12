import { describe, expect, it } from "vitest";
import { lengthOf } from "../src/length";

describe("lengthOf", () => {
  it("counts words and sentences ended by a full stop, question mark or exclamation mark", () => {
    expect(lengthOf("Time out. Ask for his reasons! Why does he think so?")).toEqual({ words: 11, sentences: 3 });
  });

  it("counts a short opener as a sentence of its own", () => {
    expect(lengthOf("Whoa, I never said that. Go on.")).toEqual({ words: 7, sentences: 2 });
  });

  it("counts a run of marks once, with a closing quote kept in its sentence", () => {
    expect(lengthOf('You could say, "How do you know?" Try that... Back to Hamza!?')).toEqual({ words: 12, sentences: 3 });
  });

  it("counts words after the last mark as a sentence", () => {
    expect(lengthOf("That's a pass. Next, the same drill again")).toEqual({ words: 8, sentences: 2 });
  });

  it("ends nothing at a full stop inside a number or at a pause", () => {
    expect(lengthOf("He scored 3.5 on that… then 8.")).toEqual({ words: 7, sentences: 1 });
  });

  it("leaves the member's marks out, and ends a sentence before one", () => {
    expect(lengthOf("Here's Maria. <member>Hello. Can I help you?</member>")).toEqual({ words: 7, sentences: 3 });
    expect(lengthOf("<member>I should go.</member> Time out. Coach here.")).toEqual({ words: 7, sentences: 3 });
  });

  it("counts nothing in an empty reply or in stray marks", () => {
    expect(lengthOf("")).toEqual({ words: 0, sentences: 0 });
    expect(lengthOf("  ... — !  ")).toEqual({ words: 0, sentences: 0 });
  });
});
