import { describe, expect, it } from "vitest";
import { confirmedReply, isHers, judgeCheck, judgeEnd, markPoint, nearestPlace, newEnding, notHisToSay, pointPlace, readCheck } from "../src/ending-parts.mjs";
import { BAD_GOODBYES, LDS, SHEMA } from "./kept-endings";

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

  it("is, at need, the line of his sharing six words in a row with the point, quoted by those words, and none for a paraphrase", () => {
    expect(nearestPlace(JOINED, LDS)).toEqual({ at: 8, quote: "wouldn't fail, then either he was wrong or we're reading it wrong." });
    // A paraphrase shares no six words with any line: no line is guessed for it, since the nearest by words can be
    // another claim of his (the point check's cases in the coaching's words, Dec 22).
    expect(nearestPlace("The true church was taken from the earth.", ["Member: Hi there. The church went away from the earth for a time.", "Trainee: Why?"])).toBeNull();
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
const fields = { reply_to_them: "", answer: "x", try_saying: "x", next_topic: "x", next_member: "x" };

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
  it("reads yes or no from its first word, and her reply after a yes", () => {
    expect(readCheck("Yes\nTheirs: forgiveness needs no sacrifice")).toEqual({ answer: true, theirs: "forgiveness needs no sacrifice" });
    expect(readCheck("**Yes.**\n\n**Theirs:** “d e f”")).toEqual({ answer: true, theirs: "d e f" });
    expect(readCheck("no\nTheirs: a b c")).toEqual({ answer: false, theirs: null });
    expect(readCheck("Maybe")).toEqual({ answer: null, theirs: null });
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

// The check is handed one claim: his marked line, with the point's own words in brackets, and only her lines after it.
describe("the point as the check is handed it", () => {
  // Release run 51136006893, Latter-day Saints, the first try, and its replay of Dec 22: his line made two claims, and
  // her reply to the keys passed as her reply to the gates of Hades.
  it("brackets the point's own words in his line, leaving his other claim in it outside", () => {
    const line = "Member: Well, I'd say the gates of hell means Hades, the realm of the dead. The church didn't cease to exist, it went on among the dead and came back, so Hades never held it. And John and the Three Nephites stayed on earth and held the keys.";
    const quote = "I'd say the gates of hell means Hades, the realm of the dead. The church didn't cease to exist, it went on among the dead and came back";
    expect(markPoint(["Trainee: Hi.", line, "Trainee: Who held the keys?"], 1, quote)[1]).toBe(
      "Member (his point in brackets): Well, [I'd say the gates of hell means Hades, the realm of the dead. The church didn't cease to exist, it went on among the dead and came back], so Hades never held it. And John and the Three Nephites stayed on earth and held the keys.");
  });

  // Run 51060881359, Jewish people, and its replay of Dec 22: let count from an earlier line of his, the check took
  // her question before the point (line 5) for her reply to it (line 6).
  it("counts only her lines after his marked line", () => {
    const marked = markPoint(SHEMA, 6, "Father is a someone, Son is a someone, Spirit is a someone.");
    const before = "I agree with Maimonides that God isn't made of parts or pieces, and I don't believe he is.";
    const after = "You're right that it can't be a mask, Doron, and that's not what I believe.";
    expect(confirmedReply({ answer: true, theirs: before }, marked)).toBeNull();
    expect(confirmedReply({ answer: true, theirs: after }, marked)).toBe(after);
  });
});

describe("his answer to her last words", () => {
  const checked = (member: string) => {
    const state = newEnding(member, BAD_GOODBYES.find((g) => g.member === member)!.scene);
    judgeCheck(state, "Evolution explains all of it, every bit.", ["Member: Evolution explains all of it, every bit."]);
    return state;
  };
  const end = (reply_to_them: string) => ({ ...fields, reply_to_them, worked: "What do you think would count as evidence against it?" });

  it("finds in each goodbye the coach wrote in the replays a thanks, a goodbye or a reason for leaving", () => {
    for (const g of BAD_GOODBYES) expect(notHisToSay(g.parting, g.member, g.scene), g.parting).toBe(g.why);
  });

  it("sends each of those back once, then leaves it out, so none of its words is said", () => {
    for (const g of BAD_GOODBYES) {
      const state = checked(g.member);
      expect(judgeEnd(state, end(g.parting), ATHEISM)).toBe("not his");
      expect(judgeEnd(state, end(g.parting), ATHEISM)).toBe("taken");
      expect(state.end?.reply_to_them).toBe("");
    }
  });

  it("finds his name, and a thing from the scene, in an answer that holds neither a thanks nor a goodbye", () => {
    expect(notHisToSay("Colin will think about it.", "Colin", "")).toBe("name");
    expect(notHisToSay("Yes, I'll read it at the cart tonight.", "Barry", BAD_GOODBYES[3].scene)).toBe("scene");
    expect(notHisToSay("Yes, I'll read Isaiah again.", "Doron", BAD_GOODBYES[2].scene)).toBeNull();
  });

  it("takes an answer that is only his answer, and an empty one", () => {
    for (const reply of ["Yes, I'll read Isaiah fifty-three again before we talk next.", ""]) {
      const state = checked("Doron");
      expect(judgeEnd(state, end(reply), ATHEISM)).toBe("taken");
      expect(state.end?.reply_to_them).toBe(reply);
    }
  });
});
