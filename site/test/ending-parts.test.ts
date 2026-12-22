import { describe, expect, it } from "vitest";
import { confirmedReply, isHers, judgeCheck, judgeEnd, markPoint, nearestPlace, newEnding, pointPlace, pointStart, readCheck } from "../src/ending-parts.mjs";
import { ISLAM, LDS } from "./kept-endings";

// The parts of a practice's ending, judged in code (src/ending-parts.mjs): the point copied from one line of his, the
// line that worked copied from one of hers, each sent back once, and the ending never stopped by a second failure.

// Release run 51136006893 (Latter-day Saints, the second try): the coach's point joined his "either he was wrong or
// we're reading it wrong" (line 8) to his later "Joseph Smith's whole story kind of depends on it being gone" (line
// 10), and her question between the two (line 9) passed as her reply to the later claim.
const JOINED = "If Jesus said his church wouldn't fail, then either he was wrong or we're reading it wrong, but Joseph Smith's whole story kind of depends on it being gone";

describe("the point's place", () => {
  it("is the one line of his that holds the point's words in a row, quoted as he said them", () => {
    expect(pointPlace("Joseph Smith's whole story kind of depends on it being gone", LDS)).toEqual({
      at: 10, quote: "Joseph Smith's whole story kind of depends on it being gone",
    });
    expect(pointPlace("the church was lost and that Jesus promised it wouldn't be", LDS)?.at).toBe(8);
  });

  it("is the first line that holds it, when he said it again", () => {
    const again = ["Member: The dead know nothing at all, it says.", "Trainee: What about Paul?", "Member: Like I said, the dead know nothing at all, it says."];
    expect(pointPlace("The dead know nothing at all, it says.", again)).toEqual({ at: 0, quote: "The dead know nothing at all, it says." });
  });

  it("is none for words joined from two of his lines, words of hers, a paraphrase or fewer than six words", () => {
    expect(pointPlace(JOINED, LDS)).toBeNull();
    expect(pointPlace("When you say we're reading it wrong, what do you think Jesus meant by his promise?", LDS)).toBeNull();
    expect(pointPlace("The true church was taken from the earth after the apostles died.", LDS)).toBeNull();
    expect(pointPlace("Reading it wrong.", LDS)).toBeNull();
  });

  it("is, at need, the line of his nearest the point, quoted by the words the two share", () => {
    expect(nearestPlace(JOINED, LDS)).toEqual({ at: 8, quote: "wouldn't fail, then either he was wrong or we're reading it wrong." });
    // A paraphrase shares no six words with any line: its quote is the sentence nearest it.
    expect(nearestPlace("The true church was taken from the earth.", ["Member: Hi there. The church went away from the earth for a time.", "Trainee: Why?"]))
      .toEqual({ at: 0, quote: "The church went away from the earth for a time." });
    expect(nearestPlace("Anything at all.", ["Trainee: Hello."])).toBeNull();
  });
});

// Release run 51044175882 (Witnesses, first try): the coach gave a line of the trainee's as the member's point, and
// the coaching told her she had left his point unanswered.
const WITNESSES = [
  "Member: Jesus said in John chapter six that we must eat his flesh and drink his blood. But that was a metaphor.",
  "Trainee: Daniel, in John 6:53 Jesus says, 'Unless you eat the flesh of the Son of Man and drink His blood, you have no life in you,' and where does he tell only some to eat?",
  "Member: Yes, 'unless you eat the flesh of the Son of Man and drink His blood' is what it says, but by faith.",
];

describe("check_point", () => {
  it("sends back a line of hers given as his point, and takes a verse both said from his line", () => {
    expect(judgeCheck(newEnding(), "In John 6:53 Jesus says, 'Unless you eat the flesh of the Son of Man and drink His blood, you have no life in you,'", WITNESSES)).toBe("back");
    const state = newEnding();
    expect(judgeCheck(state, "'unless you eat the flesh of the Son of Man and drink His blood' is what it says, but by faith.", WITNESSES)).toBe("taken");
    expect(state.at).toBe(2);
  });

  it("sends a joined point back once, then takes the line of his nearest it, so the ending goes on", () => {
    const state = newEnding();
    expect(judgeCheck(state, JOINED, LDS)).toBe("back");
    expect(state.at).toBeNull();
    expect(judgeCheck(state, JOINED, LDS)).toBe("taken");
    expect(state).toMatchObject({ at: 8, quote: "wouldn't fail, then either he was wrong or we're reading it wrong." });
  });

  it("takes his own words from one line at once", () => {
    const state = newEnding();
    expect(judgeCheck(state, "Joseph Smith's whole story kind of depends on it being gone", LDS)).toBe("taken");
    expect(state.at).toBe(10);
  });
});

// Release run 51136006893, atheism: the coaching's line that worked was "What would count as evidence against it?",
// where she said "What do you think would count as evidence against it?".
const ATHEISM = ["Member: Evolution explains all of it.", "Trainee: What do you think would count as evidence against it?", "Member: A rabbit in the Cambrian."];
const fields = { parting: "Good talk.", answer: "x", try_saying: "x", next_topic: "x", next_member: "x" };

describe("end_practice", () => {
  it("sends a misquoted line back once, then takes her sentence nearest to it, so the ending goes on with her own words", () => {
    const state = newEnding();
    judgeCheck(state, "Evolution explains all of it, every bit.", ["Member: Evolution explains all of it, every bit."]);
    const misquoted = { ...fields, worked: "What would count as evidence against it?" };
    expect(judgeEnd(state, misquoted, ATHEISM)).toBe("not hers");
    expect(state.end).toBeNull();
    expect(judgeEnd(state, misquoted, ATHEISM)).toBe("taken");
    expect(state.end).toEqual({ ...fields, worked: "What do you think would count as evidence against it?" });
  });

  it("takes her exact words at once", () => {
    const state = newEnding();
    judgeCheck(state, "Evolution explains all of it, every bit.", ["Member: Evolution explains all of it, every bit."]);
    const worked = "What do you think would count as evidence against it?";
    expect(judgeEnd(state, { ...fields, worked }, ATHEISM)).toBe("taken");
    expect(state.end?.worked).toBe(worked);
  });

  it("is refused once with no check taken before it, and taken the next time", () => {
    const state = newEnding();
    const worked = "What do you think would count as evidence against it?";
    expect(judgeEnd(state, { ...fields, worked }, ATHEISM)).toBe("early");
    expect(judgeEnd(state, { ...fields, worked }, ATHEISM)).toBe("taken");
  });
});

describe("the check's answer", () => {
  it("reads yes or no from its first word, and after a yes his line where the point starts and her reply", () => {
    expect(readCheck("Yes\nHis: no one bears another's burden\nTheirs: forgiveness needs no sacrifice")).toEqual({ answer: true, his: "no one bears another's burden", theirs: "forgiveness needs no sacrifice" });
    expect(readCheck("**Yes.**\n\n**Theirs:** “d e f”")).toEqual({ answer: true, his: null, theirs: "d e f" });
    expect(readCheck("no\nHis: x y z\nTheirs: a b c")).toEqual({ answer: false, his: null, theirs: null });
    expect(readCheck("Maybe")).toEqual({ answer: null, his: null, theirs: null });
  });

  it("keeps her reply only when it is word for word in one of her lines from the point on", () => {
    const from = LDS.slice(8);
    const asked = "When you say \"we're reading it wrong,\" what do you think Jesus meant by his promise?";
    expect(confirmedReply({ answer: true, theirs: asked }, from)).toBe(asked);
    // Her line before the point's line is not in the lines from it.
    expect(confirmedReply({ answer: true, theirs: "What is it about that one that bugs you most?" }, from)).toBeNull();
    expect(confirmedReply({ answer: true, theirs: "what Jesus really meant" }, from)).toBeNull();
    expect(confirmedReply({ answer: true, theirs: "his promise" }, from)).toBeNull();
    expect(confirmedReply({ answer: false, theirs: asked }, from)).toBeNull();
  });
});

// Run 51051093906, Islam: the point was copied from his restatement (line 10), in other words than his opening line
// (line 0), and her reply came between the two (line 1).
describe("where the point starts", () => {
  const marked = markPoint(ISLAM, 10);
  const first = "I say each person answers for his own actions, and no one bears another's burden. Allah forgives the one who repents.";
  const reply = "Respectfully, I think you're wrong that forgiveness needs no sacrifice";

  it("is the marked line of his, unless the check copies an earlier line of his where he made it", () => {
    expect(marked[10]).toMatch(/^Member \(his point\): A man may choose/);
    expect(pointStart({ answer: true, his: null, theirs: reply }, marked)).toBe(10);
    expect(pointStart({ answer: true, his: first, theirs: reply }, marked)).toBe(0);
  });

  it("takes her reply after his earlier line, when the check copied that line word for word", () => {
    expect(confirmedReply({ answer: true, his: first, theirs: reply }, marked)).toBe(reply);
    // Without it, her reply before the marked line is not hers to the point.
    expect(confirmedReply({ answer: true, his: null, theirs: reply }, marked)).toBeNull();
  });

  it("takes no earlier line that is not his word for word, nor fewer than six words, nor one after the marked line", () => {
    expect(pointStart({ answer: true, his: "Allah forgives anyone who repents of his sins, always.", theirs: reply }, marked)).toBe(10);
    expect(pointStart({ answer: true, his: "no one bears another's burden", theirs: reply }, marked)).toBe(10);
    expect(pointStart({ answer: true, his: "It is unjust to punish the innocent.", theirs: reply }, markPoint(ISLAM, 0))).toBe(0);
  });
});

