import { describe, expect, it } from "vitest";
import { MEMBER_NAMES, ownNameFilter, withoutOwnName } from "../src/member-name";
import { newPracticeSession } from "../src/engine";
import { PRACTICE_TOPICS, practiceStart } from "../src/practice";
import { GROUPS } from "../src/materials";
import { GROUP_IDS } from "../src/card";

// Release run 51044175882: the member said his own name twice in ways the website let through, "Well, Daniel here
// would say the 'all of you' meant all the ones at the table" and "Thanks, Tom to you too". No rule can take every
// use of a name out while the name may be a real reference (the Witness member was Daniel, and Witnesses quote the
// book of Daniel). So the website now chooses his name, from names in none of the group's material (and, by
// measure/checks.py, none in Scripture), and then takes every use of it out of his lines.

function streamed(text: string, name: string, size: number) {
  let out = "";
  const f = ownNameFilter((t) => { out += t; }, name);
  for (let i = 0; i < text.length; i += size) f.push(text.slice(i, i + size));
  f.flush();
  return out;
}

// The failed rounds' lines with the name the website would now have given him, and earlier ones (member-own-name).
const cases: [string, string][] = [
  ["<member>Well, Gary here would say the 'all of you' meant all the ones at the table.</member>",
    "<member>Well, I would say the 'all of you' meant all the ones at the table.</member>"],
  ["<member>Thanks, Kostas to you too.</member>", "<member>Thanks to you too.</member>"],
  ["<member>Thanks, Kostas, to you too.</member>", "<member>Thanks, to you too.</member>"],
  ["<member>I'd look to the Church for that, Kostas.</member>", "<member>I'd look to the Church for that.</member>"],
  ["<member>Kostas would say the councils settled it.</member>", "<member>I would say the councils settled it.</member>"],
  ["<member>Kostas, you're making me think.</member>", "<member>You're making me think.</member>"],
  ["<member>I have to go, Kostas's wife is waiting.</member>", "<member>I have to go, my wife is waiting.</member>"],
  ["<member>Good night Kostas and God bless.</member>", "<member>Good night and God bless.</member>"],
  // Site rounds 51592197311 and 51596302001. The reports hold what was heard, with his name already out ("covered enough
  // for today has to go", "Well here is no theologian", "the page doesn't carry that in his head", "has no page for
  // that"), so the name is put back here where it was taken from.
  ["<member>I think we've covered enough for today, Kostas has to go.</member>", "<member>I think we've covered enough for today, I have to go.</member>"],
  ["<member>Well, Kostas here is no theologian.</member>", "<member>Well, I am no theologian.</member>"],
  ["<member>I can't name you the page, Kostas doesn't carry that in his head.</member>", "<member>I can't name you the page, I don't carry that in my head.</member>"],
  ["<member>I'm not the one to say where the Church lifted it, Kostas has no page for that. He is risen.</member>", "<member>I'm not the one to say where the Church lifted it, I have no page for that. He is risen.</member>"],
  ["<member>Kostas just knows the icons.</member>", "<member>I just know the icons.</member>"],
  ["<member>Kostas wouldn't know that.</member>", "<member>I wouldn't know that.</member>"],
  ["<member>I think we've covered enough, Father Kostas has to go.</member>", "<member>I think we've covered enough, I have to go.</member>"],
  ["<member>Father Kostas here would say the same.</member>", "<member>I would say the same.</member>"],
  // What is said of God, and a question put to them, stay as they are.
  ["<member>Kostas believes God himself became man.</member>", "<member>I believe God himself became man.</member>"],
  ["<member>I go to the Father, Kostas said so.</member>", "<member>I go to the Father, I said so.</member>"],
  ["<member>The Father Kostas prays to is the Father of Jesus.</member>", "<member>The Father I pray to is the Father of Jesus.</member>"],
  ["<member>Tell me, Kostas does your Bible say that?</member>", "<member>Tell me does your Bible say that?</member>"],
  ["<member>Tell me, Kostas did you ever read it?</member>", "<member>Tell me did you ever read it?</member>"],
  ["<member>Kostas, is it wrong to kiss it?</member>", "<member>Is it wrong to kiss it?</member>"],
];

describe("a name the website chose comes out of every line of his", () => {
  it.each(cases)("%s", (said, heard) => {
    const name = said.includes("Gary") ? "Gary" : "Kostas";
    const reply = `Here's ${name}. ${said} Back to ${name}.`;
    const want = `Here's ${name}. ${heard} Back to ${name}.`;
    expect(withoutOwnName(reply, name)).toBe(want);
    for (const size of [1, 2, 3, 5, 8, 13, 1000]) expect(streamed(reply, name, size)).toBe(want);
  });

  it("leaves a name the coach chose himself to the narrow rule, so the book of Daniel stays", () => {
    const text = "<member>Daniel here would say what Daniel 7 says.</member>";
    expect(withoutOwnName(text, "Daniel")).toBe(text);
  });

  it("comes out the same streamed in pieces as whole, for many lines", () => {
    const words = ["Gary", "Gary,", "Gary's", "Gary...", "Gary.", "here", "would", "you", "I", "think", "Grace,", "Garyson", "well.", "so?", "and"];
    let seed = 11;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 300; i++) {
      const line = Array.from({ length: 3 + Math.floor(next() * 10) }, () => words[Math.floor(next() * words.length)]).join(" ");
      const reply = `Here's Gary. <member>${line}</member> Back to Gary.`;
      const whole = withoutOwnName(reply, "Gary");
      expect(whole.slice(whole.indexOf("<member>"), whole.indexOf("</member>"))).not.toMatch(/\bGary\b/);
      for (const size of [1, 2, 4, 9]) expect(streamed(reply, "Gary", size)).toBe(whole);
    }
  });
});

describe("streamed with every mark around his name, the reply comes out as it would whole", () => {
  // A fuzz of this kind (800 lines here; 100,000 when it was written) found "Dalek" cut to "K" and a name after a quote mark half-sent, before the round ran.
  it("for lines with his name beside quotes, dashes, other marks and words that begin with it", () => {
    const words = ["Dale", "Dale,", "Dale's", "Dale...", "Dale.", "Dale?", "Dale!", "Dale\u2014", "'Dale'", "Dale:", "Dale;", "\n\nDale",
      "here", "would", "I'd", "you", "think", "Grace,", "well.", "so?", "and", "Dalek", "\u2014", "'d", "(Dale)", "\u201CDale\u201D"];
    let seed = 3;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 800; i++) {
      const line = Array.from({ length: 3 + Math.floor(next() * 12) }, () => words[Math.floor(next() * words.length)]).join(" ");
      const reply = `Here's Dale. <member>${line}</member> Back to Dale.`;
      const whole = withoutOwnName(reply, "Dale");
      expect(whole.slice(whole.indexOf("<member>"), whole.indexOf("</member>"))).not.toMatch(/\bDale\b/);
      expect(whole).toContain(line.includes("Dalek") ? "Dalek" : "");
      for (const size of [1, 2, 3, 5, 9]) expect(streamed(reply, "Dale", size)).toBe(whole);
    }
  }, 60000);
});

describe("the website chooses his name", () => {
  it("has names for every group, none of them in the group's material", () => {
    for (const g of GROUP_IDS) {
      expect(MEMBER_NAMES[g].length).toBeGreaterThanOrEqual(3);
      const material = Object.values(GROUPS[g]).filter((v) => typeof v === "string").join("\n");
      for (const n of MEMBER_NAMES[g]) expect(material, `${g}: ${n}`).not.toMatch(new RegExp(`\\b${n}\\b`));
    }
  });

  it("gives the coach the name, and not the trainee's own", () => {
    const start = practiceStart("islam", {}, () => 0, "Tariq Smith");
    if ("error" in start) throw new Error(start.error);
    expect(start.name).not.toBe("Tariq");
    expect(MEMBER_NAMES.islam).toContain(start.name);
    const session = newPracticeSession("2026-12-22", PRACTICE_TOPICS.islam[0], start.member, start.name);
    expect(session.header).toContain(`Here's ${start.name}`);
  });
});
