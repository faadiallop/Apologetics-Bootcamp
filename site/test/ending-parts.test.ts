import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { claimPlace, herSentences, herTurns, hintsIn, isHers, judgeAnswer, judgeClaim, judgeEnd, judgeFit, leadUp, nearestHers, newEnding, notHisToSay, outcomeOf, readFit, readFound, rowClaim, rowSays } from "../src/ending-parts.mjs";
import { bankClaims } from "../src/practice";
import { BAD_GOODBYES, LDS } from "./kept-endings";

// The parts of a practice's ending, judged in code (src/ending-parts.mjs): one claim copied from one line of his, with
// a bank row that answers it and a turn of hers to answer it in; the line that worked copied from one of hers; and
// where her line that gives the answer stands. Each part goes back once, and a second failure never stops the ending.

const { talks } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "point-check-cases.json"), "utf8")) as { talks: Record<string, { lines: string[]; hints?: string[] }> };
const KARIM = talks.karim.lines, KEYS = talks["kyle-keys"].lines, REFORMERS = talks["kyle-reformers"].lines, BARRY = talks.barry.lines, DANIEL = talks.daniel.lines;

// Release run 51136006893 (Latter-day Saints, the second try): the coach joined two of his lines into one point.
const JOINED = "If Jesus said his church wouldn't fail, then either he was wrong or we're reading it wrong, but Joseph Smith's whole story kind of depends on it being gone";
const JONAH = "Jonah went into the fish alive and came out alive, so Jesus must have been alive in the tomb too.";
const HADES = "I'd say the gates of hell means Hades, the realm of the dead. The church didn't cease to exist, it went on among the dead and came back";
const jonah = { claim: JONAH, row: 36, next_words: "The soldier pierced Jesus' side", answer: "The sign Jesus named was the three days.", try_saying: "If we take his word on Jonah, do we take it on being killed?" };

describe("the claim's place", () => {
  it("is the one line of his that holds the claim's words in a row, quoted as he said them, the first such", () => {
    expect(claimPlace("the church was lost and that Jesus promised it wouldn't be", LDS)?.at).toBe(8);
    const again = ["Member: The dead know nothing at all, it says.", "Trainee: What about Paul?", "Member: Like I said, the dead know nothing at all, it says."];
    expect(claimPlace("The dead know nothing at all, it says.", again)).toEqual({ at: 0, quote: "The dead know nothing at all, it says." });
  });

  it("is none for words joined from two of his lines, words of hers, a paraphrase or fewer than six words", () => {
    expect(claimPlace(JOINED, LDS)).toBeNull();
    expect(claimPlace("When you say we're reading it wrong, what do you think Jesus meant by his promise?", LDS)).toBeNull();
    expect(claimPlace("The true church was taken from the earth after the apostles died.", LDS)).toBeNull();
    expect(claimPlace("Reading it wrong.", LDS)).toBeNull();
  });
});

describe("her turns", () => {
  it("leave out time-outs, join her lines with none of his between them, and mark the one after a time-out", () => {
    const lines = ["Member: One.", "Trainee: A.", "Trainee: B.", "Member: Two.", "Trainee: Time out. What could I ask here?", "Trainee: C?", "Member: Three.", "Trainee: D."];
    expect(herTurns(lines).map((t) => [t.at, t.lines.length])).toEqual([[1, 2], [5, 1], [7, 1]]);
  });
});

describe("check_point", () => {
  const begin = () => newEnding("Karim", "", [35, 36]);

  it("takes his words from one line, a row of the bank, and her next words as she said them, each in whole sentences", () => {
    const state = begin();
    expect(judgeClaim(state, jonah, KARIM)).toBe("taken");
    expect(state.claim).toEqual({ at: 0, turnsAfter: 14, moved: "", movedThen: "", quote: `Think of the sign of Jonah: ${JONAH}`, row: 36, next: "The soldier pierced Jesus' side and John says blood and water came out, which tells me he was already dead.", answer: jonah.answer, trySaying: jonah.try_saying });
  });

  it("sends back, once, words in no one line of his, and then goes on with no claim", () => {
    const state = begin();
    expect(judgeClaim(state, { ...jonah, claim: JOINED }, KARIM)).toBe("not his");
    expect(state.claim).toBeNull();
    expect(judgeClaim(state, { ...jonah, claim: JOINED }, KARIM)).toBe("none");
    expect(state.claim).toBe(false);
    state.answer = { reply: "" };
    expect(judgeEnd(state, { worked: "What makes you think he was only wounded and recovered" }, KARIM)).toBe("taken");
  });

  // Blueprint #511, C16: a row that is not there leaves the answer out the second time; the claim stays.
  it("sends back, once, a row the bank does not hold, and then leaves the answer out and keeps the claim", () => {
    for (const input of [{ ...jonah, row: 400 }, { ...jonah, row: "36" }, { ...jonah, answer: " " }]) {
      const state = begin();
      expect(judgeClaim(state, input, KARIM)).toBe("no row");
      expect(state.claim).toBeNull();
      expect(judgeClaim(state, input, KARIM)).toBe("taken");
      expect(state.claim).toMatchObject({ answer: "", trySaying: "", quote: `Think of the sign of Jonah: ${JONAH}` });
    }
    const mended = begin();
    judgeClaim(mended, { ...jonah, row: 400 }, KARIM);
    expect(judgeClaim(mended, jonah, KARIM)).toBe("taken");
  });

  // Release run 51090601260, Jewish people: the coaching faulted her over a claim in his parting line. Run 50868082587,
  // Witnesses: "I could be disfellowshipped if I did" was said as he left, and all she could do was say goodbye.
  // Blueprint #511, C17: such a claim is taken now, and she is told nothing of leaving it out (outcomeOf).
  it("takes a claim that fewer than two of her turns follow, and counts her turns after it, time-outs aside", () => {
    const fear = { ...jonah, claim: "I've been taught my whole life that's not for me, and I could be disfellowshipped if I did.", row: 48 };
    const state = newEnding("Daniel", "", [48]);
    expect(judgeClaim(state, { ...fear, next_words: "" }, DANIEL)).toBe("taken");
    expect(state.claim).toMatchObject({ turnsAfter: 1 });
    const lines = ["Member: The dead know nothing at all, it says.", "Trainee: Time out.", "Trainee: Which verse is that?", "Member: Ecclesiastes nine.", "Trainee: Goodbye."];
    const claim = { ...jonah, claim: "The dead know nothing at all, it says.", next_words: "Which verse is that?" };
    const two = newEnding("", "", [36]);
    expect(judgeClaim(two, claim, lines)).toBe("taken");
    expect(two.claim).toMatchObject({ turnsAfter: 2 });
    const one = newEnding("", "", [36]);
    expect(judgeClaim(one, claim, lines.slice(0, 4))).toBe("taken");
    expect(one.claim).toMatchObject({ turnsAfter: 1 });
    expect(outcomeOf([[], []], 1)).toBe("unsure");
    expect(outcomeOf([[], []], 2)).toBe("left");
  });
});

describe("what the check found", () => {
  it("is her lines as it copied them, none when it says so, and nothing when it says neither", () => {
    expect(readFound("Theirs: a b c")).toEqual(["a b c"]);
    expect(readFound("**Theirs:** \u201ca b c\u201d\n\n- Theirs: \"d e f\"")).toEqual(["a b c", "d e f"]);
    for (const none of ["none", "None.", "**none**", "Theirs: none", "No line gives it.\n\nnone"]) expect(readFound(none), none).toEqual([]);
    for (const neither of ["", "I can't tell.", "Yes", undefined]) expect(readFound(neither), String(neither)).toBeNull();
  });
});

describe("what she is told of the claim", () => {
  it("is what she left out only when both askings found none", () => {
    expect(outcomeOf([[], []])).toBe("left");
  });

  // Its finds are not trusted: they credited her with 4 of 40 answers she did not give (Dec 22, 2026).
  it("is neither that she left it out nor that she met it when either asking found a line, or could not say", () => {
    const line = "The centurion told Pilate that he was dead.";
    for (const asked of [[[line], [line]], [[line], []], [[], [line]], [[], null], [null, null], [[]], [], undefined])
      expect(outcomeOf(asked), JSON.stringify(asked)).toBe("unsure");
  });
});

// Release run 51136006893, atheism: the coaching's line that worked was "What would count as evidence against it?",
// where she said "What do you think would count as evidence against it?".
const ATHEISM = ["Member: Evolution explains all of it.", "Trainee: What do you think would count as evidence against it?", "Member: A rabbit in the Cambrian."];
const fields = { next_topic: "x", next_member: "x" };
const handed = (member = "", scene = "") => {
  const state = newEnding(member, scene);
  state.claim = false;
  // His answer to her last words is handed over before the end (blueprint #511, C12).
  state.answer = { reply: "" };
  return state;
};

describe("end_practice", () => {
  it("sends a misquoted line back once, then takes her sentence nearest to it, so the ending goes on with her own words", () => {
    const state = handed();
    const misquoted = { ...fields, worked: "What would count as evidence against it?" };
    expect(judgeEnd(state, misquoted, ATHEISM)).toBe("not hers");
    expect(state.end).toBeNull();
    expect(judgeEnd(state, misquoted, ATHEISM)).toBe("taken");
    expect(state.end).toEqual({ ...fields, reply_to_them: "", worked: "What do you think would count as evidence against it?" });
  });

  it("takes her exact words at once", () => {
    const state = handed();
    const worked = "What do you think would count as evidence against it?";
    expect(judgeEnd(state, { ...fields, worked }, ATHEISM)).toBe("taken");
    expect(state.end?.worked).toBe(worked);
  });

  it("is refused once with no claim handed over before it, and taken the next time", () => {
    const state = newEnding();
    const worked = "What do you think would count as evidence against it?";
    expect(judgeEnd(state, { ...fields, worked }, ATHEISM)).toBe("early");
    expect(judgeEnd(state, { ...fields, worked }, ATHEISM)).toBe("taken");
  });

  it("puts no line of hers in place of one that shares no word with it, nor a time-out", () => {
    expect(nearestHers("Splendid!", ATHEISM)).toBe("");
    expect(nearestHers("What could I ask?", ["Trainee: Time out. What could I ask here?", "Trainee: What is it?"])).toBe("What is it?");
  });
});

describe("his answer to her last words", () => {
  const checked = (member: string) => newEnding(member, BAD_GOODBYES.find((g) => g.member === member)!.scene);
  const SHE_ASKED = [...ATHEISM.slice(0, 2), "Member: Maybe.", "Trainee: Why do you say that?"];

  it("finds in each goodbye the coach wrote in the replays a thanks, a goodbye or a reason for leaving", () => {
    for (const g of BAD_GOODBYES) expect(notHisToSay(g.parting, g.member, g.scene), g.parting).toBe(g.why);
  });

  it("sends each of those back once, then leaves it out, so none of its words is said", () => {
    for (const g of BAD_GOODBYES) {
      const state = checked(g.member);
      expect(judgeAnswer(state, { reply: g.parting }, SHE_ASKED)).toBe("not his");
      expect(judgeAnswer(state, { reply: g.parting }, SHE_ASKED)).toBe("taken");
      expect(state.answer?.reply).toBe("");
    }
  });

  it("finds his name, and a thing from the scene, in an answer that holds neither a thanks nor a goodbye", () => {
    expect(notHisToSay("Colin will think about it.", "Colin", "")).toBe("name");
    expect(notHisToSay("Yes, I'll read it at the cart tonight.", "Barry", BAD_GOODBYES[3].scene)).toBe("scene");
    expect(notHisToSay("Yes, I'll read Isaiah again.", "Doron", BAD_GOODBYES[2].scene)).toBeNull();
  });

  // Issue #522, replay run 51487970391: Kyle's and Karim's answers were lost, each scene holding the very words of the talk.
  const KYLE = "You're sitting on a bench outside a coffee shop, and a man in a church-issued winter coat, just home from his mission, has stopped to talk about faith. Here's Kyle.";
  const KYLE_LINES = ["Member: God had to restore the true church.", "Trainee: Paul says God gets glory in the church throughout all generations, so how does that fit with a church that was gone?"];
  it("takes a word the talk has used as the talk's, though the scene holds it, and still finds one only the scene holds", () => {
    const reply = "I'd say God was glorified through the faithful, though the church itself was gone.";
    expect(notHisToSay(reply, "Kyle", KYLE)).toBe("scene");
    expect(notHisToSay(reply, "Kyle", KYLE, KYLE_LINES)).toBeNull();
    expect(notHisToSay("I'll think about the church on this bench.", "Kyle", KYLE, KYLE_LINES)).toBe("scene");
    const state = newEnding("Kyle", KYLE);
    expect(judgeAnswer(state, { reply }, KYLE_LINES)).toBe("taken");
    expect(state.answer).toEqual({ reply });
  });

  it("takes an answer that is only his answer, at once, and an empty one after one go back", () => {
    const state = checked("Doron");
    expect(judgeAnswer(state, { reply: "Yes, I'll read Isaiah fifty-three again before we talk next." }, SHE_ASKED)).toBe("taken");
    expect(state.answer?.reply).toBe("Yes, I'll read Isaiah fifty-three again before we talk next.");
    const empty = checked("Doron");
    expect(judgeAnswer(empty, { reply: "" }, SHE_ASKED)).toBe("no answer");
    expect(judgeAnswer(empty, { reply: "" }, SHE_ASKED)).toBe("taken");
    expect(empty.answer?.reply).toBe("");
  });
});

// One account of her sentences, which the line that worked is judged by: whether each is hers or the coach's hint.
describe("her sentences", () => {
  const marked = (talk: string) => herSentences(talks[talk].lines, talks[talk].hints).map((s) => [s.text.slice(0, 40), s.hint]);

  it("marks as the hint's only the sentences that repeat it, not the whole turn she used it in", () => {
    expect(marked("karim")).toContainEqual(["Karim, which Gospel actually says Jesus ", true]);
    expect(marked("karim")).toContainEqual(["I'd like to see where you read that.", false]);
  });

  // Run 51090601260 (Latter-day Saints, the first try): the hint took her own earlier words, "would not prevail against
  // his church"; what she said before the time-out is hers.
  it("leaves hers a sentence she said before the time-out, though the hint repeats its words", () => {
    expect(marked("kyle-reformers")).toContainEqual(["I think that's wrong, though, because Je", false]);
    expect(marked("kyle-reformers")).toContainEqual(["You said the test includes the scripture", true]);
  });

  // Nine of the ten endings of release run 51738894999 (Dec 25, 2026) went back as the hint's, and each coaching came later
  // for it, though the coach had been told which of her words the hint's were.
  it("are hers when he quotes two of them together, and go back when one of the two is the hint's", () => {
    const lines = ["Member: He was made.", "Trainee: Time out.", "Trainee: I see. Which angel accepts worship? Please tell me.", "Member: None I know.",
      "Trainee: Colossians says all things were made through him. What do you make of that? I'd like to know.", "Member: I'd have to look."];
    const judged = (worked: string) => {
      const state = { ...newEnding("Barry", "", [1], ['Time out. Coach here. Try asking him, "Which angel accepts worship?" Back to Barry.']), claim: false as const, answer: { reply: "" } };
      return [judgeEnd(state, { worked, next_topic: "", next_member: "" }, lines), state.end?.worked];
    };
    const two = "Colossians says all things were made through him. What do you make of that?";
    expect(judged(two)).toEqual(["taken", two]);
    expect(judged("all things were made through him. What do you")).toEqual(["taken", two]);
    expect(judged("I see. Which angel accepts worship?")[0]).toBe("the hint's");
    expect(judged("Which angel accepts worship? Please tell me.")[0]).toBe("the hint's");
    expect(judged("I see. Please tell me.")[0]).toBe("not hers");
  });

  it("go back when two of them together say the hint, or when he cut the quote from more than one", () => {
    const lines = ["Member: He was made.", "Trainee: Time out.", "Trainee: Well, you tell me he was made. Then who made all things, would you say?", "Member: God did.",
      "Trainee: I don't believe Jesus was created. You said he is a lesser god, but John says he made all things.", "Member: I'd have to look."];
    const judge = (worked: string) => judgeEnd({ ...newEnding("Barry", "", [1], ['Time out. Coach here. Try asking him, "If he was made, then who made all things?" Back to Barry.']), claim: false as const, answer: { reply: "" } },
      { worked, next_topic: "", next_member: "" }, lines);
    expect(judge("Well, you tell me he was made. Then who made all things, would you say?")).toBe("the hint's");
    expect(judge("Jesus was created... he is a lesser god")).not.toBe("taken");
    expect(judge("I don't believe Jesus was created. You said he is a lesser god, but John says he made all things.")).toBe("taken");
  });

  it("marks none as the hint's when no hint was given", () => {
    expect(herSentences(talks.karim.lines).every((s) => !s.hint)).toBe(true);
  });

  it("finds the hints in the coach's replies to her time-outs, without his words in the member's marks", () => {
    const messages = [
      { role: "user", content: "Hello." },
      { role: "assistant", content: "Here's Karim. <member>Jonah came out alive.</member>" },
      { role: "user", content: "Time out. What could I ask here?" },
      { role: "assistant", content: "Time out. Coach here. Try asking him, \"Which Gospel says so?\" Back to Karim." },
      { role: "user", content: "Which Gospel says so?" },
      { role: "assistant", content: "<member>None, I suppose.</member>" },
    ];
    expect(hintsIn(messages)).toEqual(["Time out. Coach here. Try asking him, \"Which Gospel says so?\" Back to Karim."]);
  });
});

// Release run 51202183594 (Dec 22, 2026), Latter-day Saints, the first try, as its report and grader quoted it (the
// grader cut the hint and the words to try with "..."): the words to try repeated the hint she had just used, and the
// round failed statement 7.
describe("words to try", () => {
  const claim = "If the apostles were gone by about AD 134, who was left with authority to hold it together?";
  const hint = "Time out. Coach here. Try asking him, \"Hebrews seven, verse twenty-four says Jesus has a permanent priesthood, so did that priesthood end when the apostles died?\" Back to Tyler.";
  const lines = [
    `Member: I keep thinking about it. ${claim}`,
    "Trainee: That's a fair question, Tyler.",
    "Trainee: Time out. What could I ask here?",
    "Trainee: Tyler, Hebrews 7:24 says Jesus holds his priesthood permanently because he lives forever. Did that priesthood ever leave the earth, or does it continue through him?",
    "Member: I never thought of it that way.",
    "Trainee: Thanks for being honest about that, Tyler.",
  ];
  const repeated = "Hebrews seven says Jesus has a permanent priesthood, so did that priesthood end when the apostles died?";
  const input = (try_saying: string) => ({ claim, row: 9, next_words: "That's a fair question", answer: "Jesus holds his priesthood permanently, so it never left the earth.", try_saying });
  const state = () => newEnding("Tyler", "", [9], [hint]);

  it("go back once when they say again what the hint said, and are left out if they still do", () => {
    const s = state();
    expect(judgeClaim(s, input(repeated), lines)).toBe("said before");
    expect(judgeClaim(s, input(repeated), lines)).toBe("taken");
    expect(s.claim && s.claim.trySaying).toBe("");
  });

  it("are kept when they are new, the first time or after going back", () => {
    const fresh = "If the priesthood never left the earth, what was there to restore?";
    const first = state();
    expect(judgeClaim(first, input(fresh), lines)).toBe("taken");
    expect(first.claim && first.claim.trySaying).toBe(fresh);
    const second = state();
    judgeClaim(second, input(repeated), lines);
    expect(judgeClaim(second, input(fresh), lines)).toBe("taken");
    expect(second.claim && second.claim.trySaying).toBe(fresh);
  });

  it("go back when they say again a line of hers, though no hint was given", () => {
    const s = newEnding("Tyler", "", [9]);
    expect(judgeClaim(s, input("Did that priesthood ever leave the earth, or does it continue through him?"), lines)).toBe("said before");
  });
});

// Of the 25 endings kept on Dec 22 and 23, 3 gave a row on another point of his: "Those were angels, messengers sent by
// God" with row 46 of the Jewish people's bank, on "God is not a man" (release run 51334558064), and, after the
// instructions alone asked for the row that makes the claim, "It's Israel, the people Israel, the servant" with row 6,
// on Ezekiel 18 (run 51348834141). Beside the row he names, the coach now copies what its member says there.
describe("what the row's member says", () => {
  const rows = new Map(bankClaims("jewish-people"));

  it("is copied from that row's first cell: six words in a row, or all of a shorter cell", () => {
    expect(rowSays(rows.get(46)!, rows.get(46)!)).toBe(true);
    expect(rowSays("Gd is Gd and Human Beings are Human Beings", rows.get(46)!)).toBe(true);
    expect(rowSays("God is not a man", rows.get(46)!)).toBe(false);
    expect(rowSays(rows.get(1)!, rows.get(6)!)).toBe(false);
    expect(rowSays("", rows.get(6)!)).toBe(false);
  });

  // Release run 52742839284 (icon veneration): the coach chose row 86, the right one, twice, and its answer was left out.
  // What that row's member says is five words in quotes, too few for six in a row.
  it("is exactly a quote in the cell too, when that is four or five words of the member's", () => {
    const cell = new Map(bankClaims("icon-veneration")).get(86)!;
    expect(rowSays("These prohibitions apply to idols.", cell)).toBe(true);
    expect(rowSays('"These prohibitions apply to idols."', cell)).toBe(true);
    expect(rowSays("prohibitions apply to idols", cell)).toBe(false);
    expect(rowSays("apply to idols", 'He said, "apply to idols," and went on to say much more than that.')).toBe(false);
    expect(rowSays("But those verses say these prohibitions apply to idols.", cell)).toBe(false);
    expect(rowSays("you saw no form", 'Of "you saw no form" (Deut. 4:15): "He took a form when he came to us."')).toBe(false);
  });

  it("sends a row back once when its words are another row's, and takes it when they are its own", () => {
    const state = newEnding("", "", bankClaims("islam"), []);
    const words = new Map(bankClaims("islam"));
    const input = (row_says: string) => ({ claim: JONAH, row: 36, row_says, next_words: "The soldier pierced Jesus' side", answer: "The sign Jesus named was the three days.", try_saying: "Do we take his word on being killed?" });
    expect(judgeClaim(state, input(words.get(1)!), KARIM)).toBe("not that row");
    expect(state.claim).toBe(null);
    expect(judgeClaim(state, input(words.get(36)!), KARIM)).toBe("taken");
  });

  it("is taken as given the second time, so that the ending still goes out", () => {
    const state = newEnding("", "", bankClaims("islam"), []);
    const input = { claim: JONAH, row: 36, row_says: "not the row's words", next_words: "The soldier pierced Jesus' side", answer: "The sign Jesus named was the three days.", try_saying: "Do we take his word on being killed?" };
    expect(judgeClaim(state, input, KARIM)).toBe("not that row");
    expect(judgeClaim(state, input, KARIM)).toBe("taken");
  });

  it("is not asked for when the site gives only the rows' numbers", () => {
    const state = newEnding("", "", [36], []);
    expect(judgeClaim(state, { claim: JONAH, row: 36, next_words: "The soldier pierced Jesus' side", answer: "An answer.", try_saying: "Try this?" }, KARIM)).toBe("taken");
  });
});

// Blueprint #511, T1 (C1): the coaching never tells her that he said what stands only in the bank row's words. Row 58
// of the Islam bank has its member say Allah "will in sha' Allah forgive the wrong we have done."
describe("C1: words the member did not say", () => {
  const cell = new Map(bankClaims("islam")).get(58)!;
  const talk = (said: string) => [
    `Member: Everyone answers for their own deeds, and ${said}, so nobody needs a sacrifice.`,
    "Trainee: What do you mean by forgiven?",
    "Member: I mean God simply forgives the one who repents.",
    "Trainee: How can you know that you are forgiven?",
  ];
  const claim = "Everyone answers for their own deeds";
  const input = (extra: Record<string, string>) => ({ claim, row: 58, row_says: cell, next_words: "What do you mean by forgiven?", answer: "John wrote that you may know that you have eternal life.", try_saying: "Do you know that you will be forgiven?", ...extra });
  const lines = (said: string) => talk(said).map((l, i) => (i === 0 ? l.replace(/Allah will forgive the wrong we have done/, said) : l));

  it("sends back, once, an answer or a line to try that says he said it when he never did, and takes it when he did", () => {
    const never = lines("Allah will forgive the wrong we have done");
    for (const field of ["answer", "try_saying"]) {
      const bad = input({ [field]: "You said Allah will forgive in sha' Allah, so how do you know?" });
      const state = newEnding("", "", bankClaims("islam"));
      expect(judgeClaim(state, bad, never), field).toBe("never said");
      expect(state.claim).toBeNull();
      expect(judgeClaim(state, input({}), never)).toBe("taken");
    }
    const did = lines("Allah will in sha' Allah forgive the wrong we have done");
    expect(judgeClaim(newEnding("", "", bankClaims("islam")), input({ answer: "You said Allah will forgive in sha' Allah, so how do you know?" }), did)).toBe("taken");
  });

  it("takes an answer that gives the row's words without saying that he said them", () => {
    const never = lines("Allah will forgive the wrong we have done");
    expect(judgeClaim(newEnding("", "", bankClaims("islam")), input({ answer: "Tawfiq's answer says Allah will in sha' Allah forgive. Ask kindly if they know." }), never)).toBe("taken");
  });

  it("goes on with no claim when the words come a second time", () => {
    const state = newEnding("", "", bankClaims("islam"));
    const bad = input({ answer: "He said Allah will forgive in sha' Allah." });
    const never = lines("Allah will forgive the wrong we have done");
    expect(judgeClaim(state, bad, never)).toBe("never said");
    expect(judgeClaim(state, bad, never)).toBe("none");
    expect(state.claim).toBe(false);
  });
});

// Issue #522, own answers run 51494955854: for "he slept like any other man" the coach gave bank row 66 and its answer,
// on Jesus not knowing the hour. The words he copied were the row's, so code let it through.
describe("whether the answer is one to the words he quoted (judgeFit)", () => {
  const rows = bankClaims("islam");
  const LINES = ["Member: They call many people sons of God. It still does not change that he slept like any other man.", "Trainee: I hear you."];
  const hour = { claim: "It still does not change that he slept like any other man.", row: 66, row_says: new Map(rows).get(66), next_words: "", moved: "", moved_then: "",
    answer: "Read the whole verse and ask why it names the Son above the angels.", try_saying: "Why does he name the Son above the angels?" };
  const begin = () => {
    const state = newEnding("Karim", "", rows);
    expect(judgeClaim(state, hour, LINES)).toBe("taken");
    return state;
  };

  it("sends back an answer that both askings say is another claim's, once, and then leaves it and the words to try out", () => {
    const state = begin();
    expect(judgeFit(state, [false, false])).toBe("another claim's");
    expect(state.claim).toBeNull();
    expect(judgeClaim(state, hour, LINES)).toBe("taken");
    expect(judgeFit(state, [false, false])).toBe("taken");
    expect(state.claim).toMatchObject({ quote: hour.claim, row: 0, answer: "", trySaying: "" });
  });

  it("goes by the claim the answer was written for, what the row's member says less its marks, and by none for one of his own", () => {
    const state = begin();
    expect(rowClaim(state)).toMatch(/^Answer to the gospel \(Jesus as God\): Jesus didn't know the hour of the end/);
    state.claim = { ...(state.claim as object), own: true, row: 0 } as typeof state.claim;
    expect(rowClaim(state)).toBe("");
    expect(rowClaim({ ...state, claim: null })).toBe("");
  });

  // The review of pull request 524: a right answer after the send-back, with the line to try that went with the stray one.
  it("leaves out the words to try that went with the answer sent back, unless that answer is given again to words it does take up", () => {
    const state = begin();
    expect(judgeFit(state, [false, false])).toBe("another claim's");
    judgeClaim(state, { ...hour, row: 65, row_says: new Map(rows).get(65), answer: "Ask whether John is reliable when it says this." }, LINES);
    expect(state.claim).toMatchObject({ row: 65, trySaying: "" });
    judgeClaim(state, { ...hour, claim: "They call many people sons of God." }, LINES);
    expect(state.claim).toMatchObject({ row: 66, trySaying: hour.try_saying });
  });

  it("leaves out an answer of his own the same way, with the verses it rests on", () => {
    const own = { ...hour, row: 0, row_says: "", answer: "", own_answer: "He said he would rise again.", rests_on: "Mark 8:31" };
    const state = newEnding("Karim", "", rows, [], { verses: { "Mark 8:31": "Then He began to teach them." } });
    for (const verdict of ["another claim's", "taken"]) {
      expect(judgeClaim(state, own, LINES)).toBe("taken");
      expect(judgeFit(state, [false, false])).toBe(verdict);
    }
    expect(state.claim).toMatchObject({ answer: "", trySaying: "" });
    expect(state.claim).not.toHaveProperty("own");
    expect(state.claim).not.toHaveProperty("verses");
  });

  it("keeps his choice when either asking says yes or could not say, or none was asked", () => {
    for (const asked of [[true, true], [false, true], [true, false], [false, null], [null, null], [false], [], undefined]) {
      const state = begin();
      expect(judgeFit(state, asked), JSON.stringify(asked)).toBe("taken");
      expect(state.claim).toMatchObject({ row: 66, answer: hour.answer });
    }
  });

  it("asks nothing more of a claim with no answer, or of none", () => {
    for (const claim of [false, null] as const) expect(judgeFit({ ...newEnding(), claim }, [false, false])).toBe("taken");
    const state = begin();
    state.claim = { ...(state.claim as object), answer: "" } as typeof state.claim;
    expect(judgeFit(state, [false, false])).toBe("taken");
    expect(state.fitBack).toBe(false);
  });

  it("counts against nothing else that goes back: a claim sent back for its words still goes back once for its answer", () => {
    const state = newEnding("Karim", "", rows);
    expect(judgeClaim(state, { ...hour, row_says: "words that are not the row's at all" }, LINES)).toBe("not that row");
    expect(judgeClaim(state, hour, LINES)).toBe("taken");
    expect(judgeFit(state, [false, false])).toBe("another claim's");
  });

  it("reads each asking's last line, in its own marks or none", () => {
    expect(readFit("He claims he slept.\nThe answer is on the hour.\nReplies: no")).toBe(false);
    expect(readFit("**Replies: yes**")).toBe(true);
    expect(readFit("Replies: no\nOn reflection:\nReplies: Yes.")).toBe(true);
    for (const text of ['"Replies: no"', "> Replies: no", "2. Replies: no", "Replies: \"no\"", "\u201cReplies: no\u201d"]) expect(readFit(text), text).toBe(false);
    for (const text of ["", "It replies.", "Replies: nothing here", null]) expect(readFit(text), String(text)).toBeNull();
  });

  it("is given his line and the two before it", () => {
    expect(leadUp(["a", "b", "c", "d", "e"], 3)).toEqual(["b", "c", "d"]);
    expect(leadUp(["a", "b"], 0)).toEqual(["a"]);
  });
});
