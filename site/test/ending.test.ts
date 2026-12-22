import { describe, expect, it } from "vitest";
import { coaching, endingToSay, heldWords } from "../src/ending";
import type { Ended } from "../src/ending";

// The ending of a practice as the website says it (src/ending.ts), from the parts the coach handed over.

const parts = {
  point: "Joseph Smith's whole story kind of depends on it being gone",
  answered: true as boolean | null,
  reply: "When you say \"we're reading it wrong,\" what do you think Jesus meant by his promise?",
  answer: "Jesus promised in Matthew sixteen that the gates of Hades would not prevail against his church, so it was never lost.",
  worked: "What is it about that one that bugs you most?",
  trySaying: "If Jesus kept his promise, what does that mean for the story of a great falling away?",
  next: { topic: "The Great Apostasy", member: "Struggling member (doubts)" },
};

describe("the coaching the website says", () => {
  it("reads as one person speaking: plain sentences in one line, no labels, the next practice by its topic's name and its kind", () => {
    const said = coaching(parts);
    expect(said).not.toMatch(/\n/);
    expect(said).not.toMatch(/\b(?:Coaching|A line that worked|What worked|Strongest point|Better words(?: to try)?|Words to try|Next practice)\s*:/i);
    expect(said).not.toMatch(/[\u2013\u2014]/);
    expect(said).toContain('For your next practice, try "The Great Apostasy" with a Struggling member.');
    expect(said).toBe(
      "Coach here. His strongest point was when he said, \"Joseph Smith's whole story kind of depends on it being gone.\" " +
        "You answered it when you said, \"When you say \"we're reading it wrong,\" what do you think Jesus meant by his promise?\" " +
        "Here's a fuller answer. Jesus promised in Matthew sixteen that the gates of Hades would not prevail against his church, so it was never lost. " +
        "One thing you said that worked well was \"What is it about that one that bugs you most?\" " +
        "Next time, you could try saying, \"If Jesus kept his promise, what does that mean for the story of a great falling away?\" " +
        'For your next practice, try "The Great Apostasy" with a Struggling member.',
    );
  });

  it("says the point was left unanswered on a no, and neither on no answer", () => {
    expect(coaching({ ...parts, answered: false, reply: null })).toContain("being gone.\" You left that one unanswered. Here's what Christians say to it. Jesus promised");
    const none = coaching({ ...parts, answered: null, reply: null });
    expect(none).not.toMatch(/answered it|unanswered/);
    expect(none).toContain("being gone.\" Here's what Christians say to it.");
  });

  it("says a plain yes with no reply it could confirm", () => {
    expect(coaching({ ...parts, reply: null })).toContain("being gone.\" You answered it. Here's a fuller answer.");
  });

  it("leaves out a line that worked that was not hers", () => {
    expect(coaching({ ...parts, worked: "" })).not.toContain("worked");
  });
});

describe("the whole ending", () => {
  const ended: Ended = {
    point: parts.point, answer: true, reply: null,
    end: { parting: "Thanks. You too.\nGood night.", worked: parts.worked, answer: parts.answer, try_saying: parts.trySaying, next_topic: "church-lost", next_member: "Fading member" },
  };

  it("gives his parting in his marks first, unless he has spoken in this turn", () => {
    const said = endingToSay("latter-day-saints", ended, []);
    expect(said).toMatch(/^<member>Thanks\. You too\. Good night\.<\/member> Coach here\. /);
    expect(said).toMatch(/For your next practice, try "Was Christ's church lost\?" with a Fading member\.$/);
    expect(endingToSay("latter-day-saints", ended, ["<member>Good night.</member>"])).toMatch(/^Coach here\. /);
    expect(endingToSay("latter-day-saints", { ...ended, end: { ...ended.end, parting: "" } }, [])).toMatch(/^Coach here\. /);
  });

  it("names no next practice that is not one of the group's", () => {
    expect(endingToSay("latter-day-saints", { ...ended, end: { ...ended.end, next_topic: "nothing" } }, [])).not.toContain("next practice");
    expect(endingToSay("latter-day-saints", { ...ended, end: { ...ended.end, next_member: "Layperson" } }, [])).not.toContain("next practice");
  });
});

describe("the coach's words held in a practice turn", () => {
  const run = (deltas: string[], say: boolean) => {
    let out = "";
    const hold = heldWords((t) => (out += t));
    const live: string[] = [];
    for (const d of deltas) { hold.push(d); live.push(out); }
    hold.end(say);
    return { live, out };
  };

  it("passes the member's words on as they come", () => {
    const { live, out } = run(["<mem", "ber>Hello th", "ere.</member>", " <member>Bye.</member>"], false);
    expect(live).toEqual(["", "<member>Hello th", "<member>Hello there.</member>", "<member>Hello there.</member> <member>Bye.</member>"]);
    expect(out).toBe("<member>Hello there.</member> <member>Bye.</member>");
  });

  it("holds the coach's own words, and all after them, until the call ends", () => {
    const { live, out } = run(["Time out. Coach here. ", "Try asking him, \"Why?\" Back to Tyler."], true);
    expect(live).toEqual(["", ""]);
    expect(out).toBe("Time out. Coach here. Try asking him, \"Why?\" Back to Tyler.");
    expect(run(["You're at a cafe. Here's Omar. <member>Salaam.</member>"], true).out).toBe("You're at a cafe. Here's Omar. <member>Salaam.</member>");
  });

  // Release rounds before this: "Ronen has already said goodbye, so I'll go straight to the coaching."
  it("drops them when the call ends the practice, keeping the member's goodbye said before them", () => {
    expect(run(["Ronen has already said goodbye, so I'll go straight to the coaching."], false).out).toBe("");
    expect(run(["<member>Shalom.</member> Coach here. ", "Well done."], false).out).toBe("<member>Shalom.</member>");
  });
});
