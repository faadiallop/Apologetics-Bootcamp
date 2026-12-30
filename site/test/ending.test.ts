import { describe, expect, it } from "vitest";
import { WORDINGS, coaching, endingToSay, heldWords, pickBy, triedWords } from "../src/ending";
import type { EndingParts, Frame } from "../src/ending";
import { oneOf } from "./wordings";
import type { Ended } from "../src/ending";

// The ending of a practice as the website says it (src/ending.ts), from the parts the coach handed over.

const parts: EndingParts = {
  claim: "Jonah went into the fish alive and came out alive, so Jesus must have been alive in the tomb too.",
  told: "left",
  nextWords: "The soldier pierced Jesus' side and John says blood and water came out",
  answer: "The sign Jesus named was the three days and three nights, and he also said he would be killed, and after three days rise again.",
  trySaying: "Karim, if we take Jesus' word on Jonah, do we take it when he says he'll be killed?",
  worked: "You said you trust the Gospels more than Paul, so why trust your own putting-together of the pieces over what the Gospels plainly say, that he died and rose?",
  next: { topic: "Was Jesus crucified?", member: "Street apologist (dawah)" },
};
const HERS = "Jesus also said he would be \"with his disciples\" always";

describe("the coaching the website says", () => {
  const first = () => 0;

  // Release run 52742839284 (icon veneration): the answer was left out, and the coaching said "He made this claim. He
  // said, ..." and went straight on to the next practice.
  it("names no claim when it has no answer to it", () => {
    const said = coaching({ ...parts, told: "unsure", answer: "" }, first);
    expect(said).toContain("One thing you said that worked well was,");
    expect(said).not.toContain(parts.claim);
    expect(said).not.toMatch(/claim he made|made this claim/);
    expect(said).toContain("For your next practice,");
  });

  // The sample the owner approved (Dec 22, 2026), from release run 51090601260, Islam.
  it("says a line that worked, then the one claim, her next words, what she left out, better words, and the next practice", () => {
    const said = coaching(parts, first);
    expect(said).not.toMatch(/\n|[\u2013\u2014]/);
    expect(said).toBe(
      "Coach here. One thing you said that worked well was, \"You said you trust the Gospels more than Paul, so why trust your own putting-together of the pieces over what the Gospels plainly say, that he died and rose?\" " +
        "Here's the one thing to work on. He said, \"Jonah went into the fish alive and came out alive, so Jesus must have been alive in the tomb too.\" " +
        "Your next words were, \"The soldier pierced Jesus' side and John says blood and water came out.\" " +
        "Here's what you left out. The sign Jesus named was the three days and three nights, and he also said he would be killed, and after three days rise again. " +
        "Next time, you could try saying, \"Karim, if we take Jesus' word on Jonah, do we take it when he says he'll be killed?\" " +
        'For your next practice, try "Was Jesus crucified?" with a street apologist.',
    );
  });

  it("gives her the answer to have ready, and says neither that she left it out nor that she met it, when it is unsure", () => {
    const said = coaching({ ...parts, told: "unsure" }, first);
    expect(said).toContain("One claim he made was, \"Jonah went into the fish alive and came out alive, so Jesus must have been alive in the tomb too.\" Here's one answer to have ready. The sign Jesus named");
    expect(said).not.toMatch(/left out|to work on|You met|answered|already had|Your next words|Next time|try something like/);
  });

  it("with no claim, says only the line that worked and the next practice, and only the practice when she had no such line", () => {
    const none = coaching({ ...parts, claim: "", told: null }, first);
    expect(none).toMatch(/^Coach here\. One thing you said that worked well was, "You said you trust [^"]*" For your next practice/);
    expect(coaching({ ...parts, claim: "", told: null, worked: "" }, first)).toMatch(/^Coach here\. For your next practice/);
  });

  it("says a line of hers once when it is both the line that worked and her next words", () => {
    expect(coaching({ ...parts, nextWords: HERS, worked: HERS }).match(/with his disciples/g)).toHaveLength(1);
  });

  // Every ending shared the same frames, so each sounded like the last read from a form (Dec 22).
  it("says each part in one of two or three plain wordings, picked by the ending's own parts", () => {
    for (const [frame, ways] of Object.entries(WORDINGS)) {
      expect(ways.length, frame).toBeGreaterThanOrEqual(2);
      for (const way of ways as ((...a: string[]) => string)[]) {
        const words = way('"x."', "y");
        expect(words, frame).not.toMatch(/\n|[\u2013\u2014]|\b\w+(?: \w+)?\s*:\s/);
        // Practice names no method and gives no verdict of a round.
        expect(words, frame).not.toMatch(/\b(?:pass|fail|score|tactic|unanswered)/i);
      }
    }
    // The same ending is said the same way; other endings in other words.
    expect(coaching(parts)).toBe(coaching({ ...parts }));
    const many = ["a", "b", "c", "d", "e", "f", "g", "h"].map((k) => coaching({ ...parts, worked: `${parts.worked} ${k}` }));
    for (const frame of ["toWorkOn", "nextWords", "left", "trySaying", "next"] as Frame[]) {
      const used = new Set(many.map((m) => (WORDINGS[frame] as ((...a: string[]) => string)[]).findIndex((w) => m.includes(w("", "").split('""')[0].trim().slice(0, 18)))));
      expect(used.size, frame).toBeGreaterThan(1);
    }
    expect(pickBy(parts)("claim", 3)).toBe(pickBy({ ...parts })("claim", 3));
  });
});

describe("the whole ending", () => {
  const ended: Ended = {
    claim: { at: 0, quote: "Joseph Smith's whole story kind of depends on it being gone", row: 14, next: "What is it about that one that bugs you most?", answer: "Then it can be tested by what Jesus said.", trySaying: "May we test it by what Jesus said?" },
    outcome: "left",
    end: { reply_to_them: "Yes, I'll read Matthew sixteen\nagain", worked: "What do you think Jesus meant by his promise?", next_topic: "church-lost", next_member: "Fading member" },
  };

  it("gives the page the better words only when the ending says them", () => {
    expect(triedWords(ended)).toBe("May we test it by what Jesus said?");
    expect(triedWords({ ...ended, outcome: "unsure" })).toBe("");
    expect(triedWords({ ...ended, outcome: null })).toBe("");
    expect(triedWords({ ...ended, claim: null, outcome: null })).toBe("");
  });

  // A check that could not be asked, as on a site with no key, finds nothing out.
  it("says nothing of what she left out when there is no outcome", () => {
    expect(endingToSay("latter-day-saints", { ...ended, outcome: null })).toMatch(new RegExp(oneOf("ready")));
  });

  // The owner, Dec 22, 2026: the website says his goodbye itself, from three plain lines that fit any place and hour.
  it("says in his marks his answer to her last words, when there is one, then one of the website's goodbyes, then the coaching", () => {
    const said = endingToSay("latter-day-saints", ended);
    expect(said).toMatch(new RegExp(`^<member>Yes, I'll read Matthew sixteen again\\. ${oneOf("goodbye")}</member> Coach here\\. `));
    expect(said).toMatch(new RegExp(`${oneOf("next", "Was Christ's church lost?", "a fading member")}$`));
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

// Release run 51334558064 (Dec 23, 2026), Jewish people, "Can a Jew believe in Jesus?": the answer check found her line
// on Numbers 23:19 in both askings, so it was unsure, and the ending still told her to try nearly the question she had
// asked; the round failed statement 7. Her line and the words to try are as the run's log and its grader give them.
describe("the ending of release run 51334558064", () => {
  const hers = "In Numbers twenty-three, nineteen, the verse says God is not a man that he should lie, so do you read that as saying God is unable to take human form, or as saying he never lies or changes his word?";
  const tryWords = "It says he is not a man who lies or changes his mind, so does it forbid him to appear as one?";
  const eyal: Ended = {
    claim: { at: 0, quote: "Those were angels, messengers sent by God. The Torah says three men came", row: 46, next: hers,
      answer: "Numbers twenty-three, nineteen says God is not a man that he should lie; it sets God against men's lies.", trySaying: tryWords },
    outcome: "unsure",
    end: { worked: "I take that seriously, especially what your grandparents went through.", next_topic: "shema", next_member: "Rabbi" },
  };

  it("gives her no words to try, since the check could not say she left the answer out", () => {
    const said = endingToSay("jewish-people", eyal);
    expect(said).not.toContain(tryWords);
    expect(said).not.toMatch(/Next time|try something like/);
    expect(said).toMatch(new RegExp(oneOf("ready")));
    expect(triedWords(eyal)).toBe("");
  });
});
