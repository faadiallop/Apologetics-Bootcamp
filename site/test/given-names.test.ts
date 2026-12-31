import { describe, expect, it } from "vitest";
import { givenNames, keptNames, ungivenNamesFilter, withoutUngivenNames } from "../src/given-names";

// The member's lines from runs 50945358247 and 50947130932 (icon veneration), which called the trainee by names no
// one had given.
const cases: [string, string][] = [
  ["<member>By the church's memory, Mark.</member>", "<member>By the church's memory.</member>"],
  ["<member>I'd follow the two together, Mark. They agree.</member>", "<member>I'd follow the two together. They agree.</member>"],
  ["<member>But I don't know, Marcus... I mean, I don't want to argue.</member>", "<member>But I don't know... I mean, I don't want to argue.</member>"],
  ["<member>Is that so, Marcus?</member>", "<member>Is that so?</member>"],
];

// Run 51060881359 (Latter-day Saints): the member called Grace "Jordan" in the middle of his sentences, which the
// rule above, taking a name only at the end of a clause, let through. Each line begins as the grader quoted it (the
// last as the coach's trace shows it); the end of the sentence is filled in.
const midSentence: [string, string][] = [
  ["<member>I hear you,Jordan, but I'm not saying a feeling replaces the Bible.</member>", "<member>I hear you, but I'm not saying a feeling replaces the Bible.</member>"],
  ["<member>I know it sounds like a stretch to you, Jordan, but it's what I believe.</member>", "<member>I know it sounds like a stretch to you, but it's what I believe.</member>"],
  ["<member>I know you read them differently, Jordan, but I see a restoration there.</member>", "<member>I know you read them differently, but I see a restoration there.</member>"],
  ["<member>I'll be honest, Jordan, I felt it before I could explain it.</member>", "<member>I'll be honest, I felt it before I could explain it.</member>"],
  ["<member>Mostly it's the rest of what I know, Jordan. Joseph Smith saw the Father and the Son.</member>", "<member>Mostly it's the rest of what I know. Joseph Smith saw the Father and the Son.</member>"],
  // Release run 51082645721 (Islam, first try): the member called Grace "Isaac". Each line begins as the grader
  // quoted it; the end of the sentence is filled in.
  ["<member>Well, Isaac, Jonah was in the fish three days and came out alive.</member>", "<member>Well, Jonah was in the fish three days and came out alive.</member>"],
  ["<member>I suppose he might have said 'die,' Isaac. But he did not.</member>", "<member>I suppose he might have said 'die'. But he did not.</member>"],
  // The same, after a word that opens his sentence.
  ["<member>Look, Jordan, I know how it sounds.</member>", "<member>Look, I know how it sounds.</member>"],
  ["<member>Thanks, Jordan. Take care.</member>", "<member>Thanks. Take care.</member>"],
];

// Site round 51596302001 (icon veneration, first try): Grace called the priest "Father", and he called her "Father" back.
const titles: [string, string][] = [
  ["<member>I don't have an answer about Hezekiah and the serpent, Father. Ask me another.</member>", "<member>I don't have an answer about Hezekiah and the serpent. Ask me another.</member>"],
  ["<member>I'll think on it, Father.</member>", "<member>I'll think on it.</member>"],
  ["<member>I have no answer, Father.</member>", "<member>I have no answer.</member>"],
  ["<member>That's what I'd ask, Father.</member>", "<member>That's what I'd ask.</member>"],
  ["<member>Yes, Father, I see that.</member>", "<member>Yes, I see that.</member>"],
  ["<member>I hear you, Father, but the Church has spoken.</member>", "<member>I hear you, but the Church has spoken.</member>"],
];
const namesGod = [
  "<member>He prayed, Father, if You are willing, take this cup from Me.</member>",
  "<member>So we cry, Father.</member>",
  "<member>So we cry out, Father.</member>",
  "<member>He was saying, Father, I thank You that You have heard Me.</member>",
  "<member>He says to him, Father, if You are willing, take this cup.</member>",
  "<member>Yes, Father, for this was well-pleasing in Your sight.</member>",
  "<member>Now, Father, glorify Me in Your presence.</member>",
  "<member>Yes, Father, the Son and the Spirit are one God.</member>",
  "<member>Yes, Father, Son and Holy Spirit, one God.</member>",
  "<member>He said, \"Father, into Your hands I commit My Spirit.\"</member>",
  "<member>Whoever has seen the Son has seen the Father.</member>",
];

function streamed(text: string, given: string[], size: number) {
  let out = "";
  const f = ungivenNamesFilter((t) => { out += t; }, given);
  for (let i = 0; i < text.length; i += size) f.push(text.slice(i, i + size));
  f.flush();
  return out;
}

describe("names the trainee never gave, taken out of the member's lines", () => {
  it.each(cases)("%s", (said, heard) => {
    expect(withoutUngivenNames(`Here's Michael. ${said} Back to Michael.`, [])).toBe(`Here's Michael. ${heard} Back to Michael.`);
    for (const size of [1, 2, 3, 5, 8, 1000]) expect(streamed(said, [], size)).toBe(heard);
  });

  it.each(titles)("the title they gave him, given back to them: %s", (said, heard) => {
    expect(withoutUngivenNames(said, ["Grace"])).toBe(heard);
    for (const size of [1, 2, 3, 5, 8, 1000]) expect(streamed(said, ["Grace"], size)).toBe(heard);
    expect(withoutUngivenNames(said, givenNames(["Hello, I'm Father Thomas."]))).toBe(said);
  });

  it("takes the title out only once they have called him by it", () => {
    for (const line of ["Hello, Father.", "Father, why do you bow to them?", "I think that's wrong, Father, because Paul says so.", "thank you father",
      "Hello Father Kostas.", "Father Kostas, why do you kiss icons?"])
      expect(keptNames(["Hi, I'm Grace.", line], "Kostas")).toEqual(["Grace"]);
    for (const line of ["Jesus said to worship the Father.", "Is he God the Father?", "My father, who was a deacon, said so.", "He prayed, \"Father, forgive them.\"", "Jesus prayed, Father, forgive them.",
      "Christians believe in one God in three persons: Father, Son and Holy Spirit.", "We believe in one God, Father, Son, and Holy Spirit.", "Why? [Site note, not said by the trainee: his last line was \"Yes, Father, I do\".]"])
      expect(keptNames(["Hi, I'm Grace.", line])).toEqual(["Grace", "Father"]);
    expect(withoutUngivenNames("<member>Jesus gave God a new name, Father.</member>", keptNames(["Did he?"]))).toBe("<member>Jesus gave God a new name, Father.</member>");
  });

  it.each(namesGod)("leaves God called Father: %s", (said) => {
    expect(withoutUngivenNames(said, [])).toBe(said);
    for (const size of [1, 2, 3, 5, 8, 1000]) expect(streamed(said, [], size)).toBe(said);
  });

  it.each(midSentence)("in the middle of his sentence: %s", (said, heard) => {
    expect(withoutUngivenNames(`Here's Brandon. ${said} Back to Brandon.`, ["Grace"])).toBe(`Here's Brandon. ${heard} Back to Brandon.`);
    for (const size of [1, 2, 3, 5, 8, 1000]) expect(streamed(said, ["Grace"], size)).toBe(heard);
  });

  // Names in Scripture and the materials stay: in a list, beside the word they explain, or inside a quotation.
  it("keeps a name in the middle of his sentence that he says about someone, or quotes", () => {
    for (const text of [
      "<member>I hear you, Grace, but I see it differently.</member>",
      "<member>The apostles, Peter, and John were there.</member>",
      "<member>His own brother, James, did not believe at first.</member>",
      "<member>The prophets, Isaiah, for one, spoke of it.</member>",
      "<member>Even the Lord's brother, Jude, wrote of it.</member>",
      '<member>Jesus said, "I tell you, Peter, you will deny me three times."</member>',
      "<member>They crossed the river, Jordan, and then the desert.</member>",
      // Kept: after a word in capitals, a name may end a list ("Abraham, Isaac."), so "about Sheol, Isaac." stays too.
      "<member>That is an interesting point about Sheol, Isaac.</member>",
      "<member>God of Abraham, Isaac.</member>",
      "<member>Peter, James and John saw it.</member>",
    ]) {
      expect(withoutUngivenNames(text, ["Grace"])).toBe(text);
      for (const size of [1, 3, 1000]) expect(streamed(text, ["Grace"], size)).toBe(text);
    }
  });

  it("keeps a name they gave, a list of names, God and the coach's own words", () => {
    for (const text of [
      "<member>Fair enough, Grace.</member>",
      "<member>Read Matthew, Mark.</member>",
      "<member>Glory to you, Lord.</member>",
      "Time out. Coach here. Try asking him, \"Why?\" Back to Michael.",
      "<member>Read it, then. Mark it well.</member>",
    ]) {
      expect(withoutUngivenNames(text, ["Grace"])).toBe(text);
      expect(streamed(text, ["Grace"], 3)).toBe(text);
    }
  });

  // A Sikh speaks to God as Waheguru, and names his Gurus and singers, his scripture, his people and his home after a
  // comma as others name theirs. Singh and Kaur are the names that Sikh men and women share.
  it("keeps the names a Sikh gives to God, his Gurus, his scripture, his people and his home", () => {
    for (const text of [
      "<member>In the morning I just say thank you, Waheguru.</member>",
      "<member>He was the first of the ten, Nanak.</member>",
      "<member>I bow to the living word, Gurbani.</member>",
      "<member>He made us one family, Khalsa.</member>",
      "<member>My grandparents still live back home, Punjab.</member>",
      "<member>Every one of us took the same name, Singh.</member>",
      "<member>The women all share one name, Kaur.</member>",
      "<member>It was our first martyr, Arjan.</member>",
      "<member>That line is by a weaver, Kabir.</member>",
      "<member>We call our scripture by one name, Guru.</member>",
      "<member>That is our holy book, Granth.</member>",
      "<member>I grew up beside the temple, Amritsar.</member>",
    ]) {
      expect(withoutUngivenNames(text, ["Grace"])).toBe(text);
      for (const size of [1, 3, 1000]) expect(streamed(text, ["Grace"], size)).toBe(text);
    }
    expect(withoutUngivenNames("<member>That is a kind question, Mark.</member>", ["Grace"])).toBe("<member>That is a kind question.</member>");
  });

  it("finds the names they gave", () => {
    expect(givenNames(["Hi, I'm Grace.", "My name is Ruth, and this is fun.", "Hello."])).toEqual(["Grace"]);
    expect(givenNames(["Hello, my name is Ruth."])).toEqual(["Ruth"]);
  });

  it("streamed in pieces, comes out as it would whole", () => {
    const words = ["Mark.", "Mark,", "memory,", "Grace.", "Matthew,", "know,", "Marcus...", "you", "Lord.", "I", "so?", "and", "Tom", "Tom.",
      "you,", "Jordan,", "but", "honest,", "\"", "butter", "I'm", "Isaac,", "Well,", "'die,'", "'", "Sheol,", "Jonah"];
    let seed = 11;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 300; i++) {
      const line = Array.from({ length: 4 + Math.floor(next() * 10) }, () => words[Math.floor(next() * words.length)]).join(" ");
      const reply = `Here's Tom. <member>${line}</member> Back to Tom.`;
      const whole = withoutUngivenNames(reply, ["Grace"]);
      for (const size of [1, 2, 4, 9]) expect(streamed(reply, ["Grace"], size)).toBe(whole);
    }
  });
});
