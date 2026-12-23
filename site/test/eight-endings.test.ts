import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { herSentences, judgeClaim, judgeEnd, newEnding } from "../src/ending-parts.mjs";
import { endingToSay } from "../src/ending";

// The parts the coach handed over in the eight whole endings of Dec 22, 2026 (branch one-claim-proof-3-results-dec22),
// put through the website's own code again. Two faults showed there. Quotes were cut mid-sentence: Karim's coaching gave
// her next words as "I respect that you take the cross seriously", where she went on "but I think you're wrong about
// this", and Doron's claim was only "Isaiah says it himself, over and over". And four of the eight praised, as hers, the
// question the coach's own hint had given her.

const { talks } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "point-check-cases.json"), "utf8")) as { talks: Record<string, { lines: string[]; hints?: string[] }> };
type Row = { talk: string; claim: string; whole: string; next?: string; nextWhole?: string; worked: string; praised: "taken" | "the hint's" };
const EIGHT: Row[] = [
  { talk: "kyle-keys", claim: "that the Lord's day won't come except there come a falling away first",
    whole: "As for it stopping, Paul says in Second Thessalonians two, verse three, that the Lord's day won't come except there come a falling away first.",
    next: "Thanks, Kyle. When Paul wrote that in Second Thessalonians, what did he say the falling away was",
    nextWhole: "Thanks, Kyle. When Paul wrote that in Second Thessalonians, what did he say the falling away was, and does the passage say it would be a total loss of the church?",
    worked: "Kyle, if a warm feeling told you that Jesus had broken his promise in Matthew 16, which would you trust, the feeling or his word?", praised: "the hint's" },
  { talk: "kyle-reformers", claim: "there are so many churches, all teaching different things and all contradicting each other",
    whole: "I just got home from serving two years, and I'll tell you what I saw out there: there are so many churches, all teaching different things and all contradicting each other.",
    worked: "In Second Thessalonians two, does Paul say the church would be taken from the earth, or just that some people would fall away from the faith?", praised: "taken" },
  { talk: "barry", claim: "The Bible is clear that the soul is the whole person, and that the soul can die.",
    whole: "The Bible is clear that the soul is the whole person, and that the soul can die.",
    worked: "Thank you for being honest that the verse doesn't say \"future,\" I respect that.", praised: "taken" },
  { talk: "ronen", claim: "Israel is called God's servant all through Isaiah",
    whole: "Israel is called God's servant all through Isaiah, and Israel has suffered for centuries, so the servant is the people.",
    worked: "Who do you think God means by \"my people\" in that verse?", praised: "the hint's" },
  { talk: "karim", claim: "Jonah went into the fish alive and came out alive",
    whole: "Think of the sign of Jonah: Jonah went into the fish alive and came out alive, so Jesus must have been alive in the tomb too.",
    next: "I respect that you take the cross seriously", nextWhole: "I respect that you take the cross seriously, Karim, but I think you're wrong about this.",
    worked: "Karim, which Gospel actually says Jesus survived the cross and recovered? I'd like to see where you read that.", praised: "the hint's" },
  { talk: "doron-remnant", claim: "Isaiah says it himself, over and over", whole: "Isaiah says it himself, over and over: \"You are my servant, Israel.\"",
    worked: "So if \"my people\" means Israel there, then in verse eight the servant is stricken for the transgression of Israel.", praised: "taken" },
  { talk: "daniel", claim: "The other sheep aren't in it, but we're still forgiven by Jesus' blood, as friends of God.",
    whole: "The other sheep aren't in it, but we're still forgiven by Jesus' blood, as friends of God.",
    worked: "Would you read John six, verse fifty-three, with me in your own Bible, and tell me who Jesus says needs to eat?", praised: "the hint's" },
  { talk: "bilal", claim: "The Qur'an only affirms the Injil given to Jesus, not the books written after him",
    whole: "The Qur'an only affirms the Injil given to Jesus, not the books written after him, and those were changed, mostly by Paul.",
    worked: "What would you want to look at to find out what the Christians of that day actually held?", praised: "taken" },
];
const handed = (row: Row) => {
  const { lines, hints = [] } = talks[row.talk];
  const state = newEnding("", "", [1], hints);
  expect(judgeClaim(state, { claim: row.claim, row: 1, next_words: row.next ?? "", answer: "An answer.", try_saying: "Try this?" }, lines), row.talk).toBe("taken");
  if (!state.claim) throw new Error("no claim");
  // His answer to her last words is handed over before the end (blueprint #511, C12).
  state.answer = { reply: "" };
  return { state, lines, claim: state.claim };
};
const end = { next_topic: "x", next_member: "x" };

describe("the eight endings of Dec 22, through the website's code", () => {
  it("quote his claim in the whole sentence he said it in", () => {
    for (const row of EIGHT) expect(handed(row).claim.quote, row.talk).toBe(row.whole);
  });

  it("quote her next words in whole sentences, so that her answer is not cut to a courtesy", () => {
    for (const row of EIGHT.filter((r) => r.next)) expect(handed(row).claim.next, row.talk).toBe(row.nextWhole);
  });

  it("send back a line that worked when its words are the coach's hint, and take the others", () => {
    for (const row of EIGHT) {
      const { state, lines } = handed(row);
      expect(judgeEnd(state, { ...end, worked: row.worked }, lines), row.talk).toBe(row.praised);
    }
  });

  // Release run 51202183594 (Dec 22, 2026), Islam: when the coach gave the hint's words a second time, the ending
  // praised nothing, and the round failed statement 7 ("it never quotes a line Grace actually said"). A sentence of
  // her own is praised instead, the one nearest to his pick.
  it("praise a sentence of her own, not the hint's and never none, when the coach gives the hint's words again", () => {
    const { state, lines } = handed(EIGHT[4]);
    judgeEnd(state, { ...end, worked: EIGHT[4].worked }, lines);
    expect(judgeEnd(state, { ...end, worked: EIGHT[4].worked }, lines)).toBe("taken");
    const own = herSentences(lines, talks.karim.hints).filter((s) => !s.hint).map((s) => s.text);
    expect(own).toContain(state.end?.worked);
  });

  it("take a sentence of her own that she said in the turn where she used the hint", () => {
    const { state, lines } = handed(EIGHT[4]);
    expect(judgeEnd(state, { ...end, worked: "I'd like to see where you read that." }, lines)).toBe("taken");
    expect(state.end?.worked).toBe("I'd like to see where you read that.");
  });

  it("quote a line that worked in whole sentences, and take one from another turn once the hint's is sent back", () => {
    const { state, lines } = handed(EIGHT[4]);
    judgeEnd(state, { ...end, worked: EIGHT[4].worked }, lines);
    expect(judgeEnd(state, { ...end, worked: "why trust your own putting-together of the pieces over what the Gospels plainly say" }, lines)).toBe("taken");
    expect(state.end?.worked).toBe("You said you trust the Gospels more than Paul, so why trust your own putting-together of the pieces over what the Gospels plainly say, that he died and rose?");
  });

  it("say Doron's claim with what Isaiah says, its quote closed", () => {
    const { state, lines, claim } = handed(EIGHT[5]);
    judgeEnd(state, { ...end, worked: EIGHT[5].worked }, lines);
    expect(endingToSay("jewish-people", { claim, outcome: "unsure", end: state.end! })).toContain(`"Isaiah says it himself, over and over: 'You are my servant, Israel.'"`);
  });
});
