import { describe, expect, it } from "vitest";
import { toolMarkupFilter, withoutToolMarkup } from "../src/markup";

// Practice round of Dec 21, 2026 (run 50868082587, Jewish people): a member's line ended with text of a tool
// call, "…and people are people.</parameter></invoke>", and the trainee heard it. The site now keeps such text
// out of what is spoken and saved, while the member's own marks pass through for the page.

describe("text of a tool call never reaches the trainee", () => {
  it("leaves it out of a whole reply, and keeps the member's marks", () => {
    expect(withoutToolMarkup("<member>God is God and people are people.</parameter></invoke></member>"))
      .toBe("<member>God is God and people are people.</member>");
  });

  it("leaves it out of the stream, even split across pieces", () => {
    const heard: string[] = [];
    const f = toolMarkupFilter((s) => heard.push(s));
    for (const piece of ["people are people.</par", "ameter></inv", "oke> Back to <mem", "ber>Daniel"]) f.push(piece);
    f.flush();
    expect(heard.join("")).toBe("people are people. Back to <member>Daniel");
  });

  it("holds back nothing it need not", () => {
    const heard: string[] = [];
    const f = toolMarkupFilter((s) => heard.push(s));
    f.push("Is 3 < 4? Yes.");
    expect(heard.join("")).toBe("Is 3 < 4? Yes.");
  });
});

// Practice rounds of Dec 21, 2026 (run 50874875467): a member's line ended with a garbled end mark, "Why the
// blood?</responsive>" (atheists) and "…keep going?</é>" (Latter-day Saints), which the trainee heard.
describe("a garbled end mark never reaches the trainee either", () => {
  it("leaves out any tag but the member's own marks", () => {
    expect(withoutToolMarkup("<member>Why the blood?</responsive>")).toBe("<member>Why the blood?");
    expect(withoutToolMarkup("<member>doesn't that mean apostles have to keep going?</é></member>"))
      .toBe("<member>doesn't that mean apostles have to keep going?</member>");
  });

  it("holds a tag split across pieces, and lets the member's marks through whole", () => {
    const heard: string[] = [];
    const f = toolMarkupFilter((s) => heard.push(s));
    for (const piece of ["<mem", "ber>Why the blood?</resp", "onsive></mem", "ber> Time out."]) f.push(piece);
    f.flush();
    expect(heard.join("")).toBe("<member>Why the blood?</member> Time out.");
  });
});
