import { describe, expect, it } from "vitest";
import { withOneAsk } from "../src/hint";

// Release run 51136006893 (Islam): the hint's lead-in held the first "and" ("existed and was in their hands"), and the
// website looked no further, so the ask joined to the question ("and which stayed true?") was heard whole.

describe("a hint whose lead-in has an 'and'", () => {
  it("still has the joined ask in its question cut", () => {
    const reply = `Time out. Coach here. He has granted that the Gospel existed and was in their hands, so try asking him, "Where does the Qur'an say which parts of that Gospel were added and which stayed true?" Back to Bilal.`;
    expect(withOneAsk(reply)).toBe(`Time out. Coach here. He has granted that the Gospel existed and was in their hands, so try asking him, "Where does the Qur'an say which parts of that Gospel were added?" Back to Bilal.`);
  });

  it("is left as it is when no ask is joined", () => {
    const reply = `Time out. Coach here. He has granted that the Gospel existed and was in their hands, so try asking him, "Where does the Qur'an say which parts were added?" Back to Bilal.`;
    expect(withOneAsk(reply)).toBe(reply);
  });
});
