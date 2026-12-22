import { describe, expect, it } from "vitest";
import { WORDINGS, coaching, endingToSay, heldWords, pickBy } from "../src/ending";
import type { Frame } from "../src/ending";
import { oneOf } from "./wordings";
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
  const first = () => 0;

  it("reads as one person speaking: plain sentences in one line, no labels, the next practice by its topic's name and its kind", () => {
    const said = coaching(parts, first);
    expect(said).not.toMatch(/\n/);
    expect(said).not.toMatch(/\b(?:Coaching|A line that worked|What worked|Strongest point|Better words(?: to try)?|Words to try|Next practice)\s*:/i);
    expect(said).not.toMatch(/[\u2013\u2014]/);
    expect(said).toContain('For your next practice, try "The Great Apostasy" with a Struggling member.');
    expect(said).toBe(
      "Coach here. His strongest point was when he said, \"Joseph Smith's whole story kind of depends on it being gone.\" " +
        "You answered it when you said, \"When you say 'we're reading it wrong,' what do you think Jesus meant by his promise?\" " +
        "Here's a fuller answer. Jesus promised in Matthew sixteen that the gates of Hades would not prevail against his church, so it was never lost. " +
        "One thing you said that worked well was \"What is it about that one that bugs you most?\" " +
        "Next time, you could try saying, \"If Jesus kept his promise, what does that mean for the story of a great falling away?\" " +
        'For your next practice, try "The Great Apostasy" with a Struggling member.',
    );
  });

  it("says the point was left unanswered on a no, and neither on no answer", () => {
    expect(coaching({ ...parts, answered: false, reply: null }, first)).toContain("being gone.\" You left that one unanswered. Here's what Christians say to it. Jesus promised");
    const none = coaching({ ...parts, answered: null, reply: null }, first);
    expect(none).not.toMatch(/answered it|unanswered/);
    expect(none).toContain("being gone.\" Here's what Christians say to it.");
  });

  it("says a plain yes with no reply it could confirm", () => {
    expect(coaching({ ...parts, reply: null }, first)).toContain("being gone.\" You answered it. Here's a fuller answer.");
  });

  it("leaves out a line that worked that was not hers", () => {
    expect(coaching({ ...parts, worked: "" })).not.toContain("worked");
  });

  // Every ending shared the same frames, so each sounded like the last read from a form (Dec 22).
  it("says each part in one of two or three plain wordings, picked by the ending's own parts", () => {
    for (const [frame, ways] of Object.entries(WORDINGS)) {
      expect(ways.length, frame).toBeGreaterThanOrEqual(2);
      for (const way of ways as ((...a: string[]) => string)[]) {
        const words = way('"x."', "y");
        expect(words, frame).not.toMatch(/\n|[\u2013\u2014]|\b\w+(?: \w+)?\s*:\s/);
      }
    }
    // The same ending is said the same way; other endings in other words.
    expect(coaching(parts)).toBe(coaching({ ...parts }));
    const many = ["a", "b", "c", "d", "e", "f", "g", "h"].map((k) => coaching({ ...parts, worked: `${parts.worked} ${k}` }));
    for (const frame of ["point", "answered", "fuller", "trySaying", "next"] as Frame[]) {
      const used = new Set(many.map((m) => (WORDINGS[frame] as ((...a: string[]) => string)[]).findIndex((w) => m.includes(w("", "").split('""')[0].trim().slice(0, 18)))));
      expect(used.size, frame).toBeGreaterThan(1);
    }
    expect(pickBy(parts)("point", 3)).toBe(pickBy({ ...parts })("point", 3));
  });
});

describe("the whole ending", () => {
  const ended: Ended = {
    point: parts.point, answer: true, reply: null,
    end: { reply_to_them: "Yes, I'll read Matthew sixteen\nagain", worked: parts.worked, answer: parts.answer, try_saying: parts.trySaying, next_topic: "church-lost", next_member: "Fading member" },
  };

  // The owner, Dec 22, 2026: the website says his goodbye itself, from three plain lines that fit any place and hour.
  it("says in his marks his answer to her last words, when there is one, then one of the website's goodbyes, then the coaching", () => {
    const said = endingToSay("latter-day-saints", ended);
    expect(said).toMatch(new RegExp(`^<member>Yes, I'll read Matthew sixteen again\\. ${oneOf("goodbye")}</member> Coach here\\. `));
    expect(said).toMatch(new RegExp(`${oneOf("next", "Was Christ's church lost?", "a Fading member")}$`));
    expect(endingToSay("latter-day-saints", { ...ended, end: { ...ended.end, reply_to_them: "" } })).toMatch(new RegExp(`^<member>${oneOf("goodbye")}</member> Coach here\\. `));
    expect(WORDINGS.goodbye.map((g) => g())).toEqual([
      "I'll leave it there for today. Thank you for talking with me. Take care.",
      "Let's leave it there for now. Thanks for the talk. Take care.",
      "That's all I have for today. Thank you for talking it over with me. Take care.",
    ]);
  });

  it("names no next practice that is not one of the group's", () => {
    expect(endingToSay("latter-day-saints", { ...ended, end: { ...ended.end, next_topic: "nothing" } })).not.toMatch(/practic/);
    expect(endingToSay("latter-day-saints", { ...ended, end: { ...ended.end, next_member: "Layperson" } })).not.toMatch(/practic/);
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
