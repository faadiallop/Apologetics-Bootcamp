import { readFileSync } from "node:fs";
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

// The page's own wording for speech, taken from its script, so the test goes by what the page says, not a copy.
const script = [...readFileSync("public/index.html", "utf8").matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
const body = script.match(/^function spokenForm\(sentence\) \{[\s\S]*?^\}$/m);
const spokenForm = new Function(`${body?.[0]} return spokenForm;`)() as (s: string) => string;

describe("a reply the page says in other words", () => {
  const reference = "<member>Isaiah 53:12 says he poured out his life unto death.</member>";
  const bracket = "(He smiles.) <member>Read it with me, then.</member>";
  const heard = (reply: string) => [spokenForm(reply.replace(/<\/?member>/g, ""))];

  it("is the page's own way of saying a reference and a bracket", () => {
    expect(body, "a function spokenForm(sentence) in the page's script").not.toBeNull();
    expect(spokenForm("Isaiah 53:12 says")).toBe("Isaiah 53, verse 12 says");
    expect(spokenForm("(He smiles.) Read")).toBe("He smiles. Read");
  });

  // Proof that the check was wrong: heard whole, these were counted unheard.
  it("was counted unheard though every word was spoken", () => {
    expect(unheardReply([reference], heard(reference))).not.toBeNull();
    expect(unheardReply([bracket], heard(bracket))).not.toBeNull();
  });

  it("is heard when the check says it as the page does", () => {
    expect(unheardReply([reference], heard(reference), spokenForm)).toBeNull();
    expect(unheardReply([bracket], heard(bracket), spokenForm)).toBeNull();
  });

  it("still fails when it really went unspoken", () => {
    expect(unheardReply([reference, bracket], heard(bracket), spokenForm)).toEqual({ turn: 1, reply: reference });
    expect(unheardReply([reference, bracket], [], spokenForm)).toEqual({ turn: 1, reply: reference });
  });
});
