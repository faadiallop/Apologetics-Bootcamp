import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { claimPlace, herTurns, isHers, judgeClaim, judgeEnd, nearestHers, newEnding, notHisToSay, outcomeOf, readFound } from "../src/ending-parts.mjs";
import { BAD_GOODBYES, LDS } from "./kept-endings";

// The parts of a practice's ending, judged in code (src/ending-parts.mjs): one claim copied from one line of his, with
// a bank row that answers it and a turn of hers to answer it in; the line that worked copied from one of hers; and
// where her line that gives the answer stands. Each part goes back once, and a second failure never stops the ending.

const { talks } = JSON.parse(readFileSync(join(__dirname, "..", "rounds", "point-check-cases.json"), "utf8")) as { talks: Record<string, { lines: string[] }> };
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
    expect(herTurns(lines).map((t) => [t.at, t.hinted, t.lines.length])).toEqual([[1, false, 2], [5, true, 1], [7, false, 1]]);
  });
});

describe("check_point", () => {
  const begin = () => newEnding("Karim", "", [35, 36]);

  it("takes his words from one line, a row of the bank, and her next words as she said them", () => {
    const state = begin();
    expect(judgeClaim(state, jonah, KARIM)).toBe("taken");
    expect(state.claim).toEqual({ at: 0, quote: JONAH, row: 36, next: "The soldier pierced Jesus' side", answer: jonah.answer, trySaying: jonah.try_saying });
  });

  it("puts her own sentence in place of next words she did not say, or said elsewhere", () => {
    for (const next_words of ["The soldier stabbed him in his side, says John", "which Gospel actually says Jesus survived the cross"]) {
      const state = begin();
      expect(judgeClaim(state, { ...jonah, next_words }, KARIM)).toBe("taken");
      expect(isHers((state.claim as { next: string }).next, [KARIM[1]]), next_words).toBe(true);
    }
  });

  it("sends back, once, words in no one line of his and a row the bank does not hold, and then goes on with no claim", () => {
    for (const [input, why] of [[{ ...jonah, claim: JOINED }, "not his"], [{ ...jonah, row: 400 }, "no row"], [{ ...jonah, row: "36" }, "no row"], [{ ...jonah, answer: " " }, "no row"]] as const) {
      const state = begin();
      expect(judgeClaim(state, input, KARIM)).toBe(why);
      expect(state.claim).toBeNull();
      expect(judgeClaim(state, input, KARIM)).toBe("none");
      expect(state.claim).toBe(false);
      expect(judgeEnd(state, { worked: "What makes you think he was only wounded and recovered" }, KARIM)).toBe("taken");
    }
    const mended = begin();
    judgeClaim(mended, { ...jonah, row: 400 }, KARIM);
    expect(judgeClaim(mended, jonah, KARIM)).toBe("taken");
  });

  // Release run 51090601260, Jewish people: the coaching faulted her over a claim in his parting line. Run 50868082587,
  // Witnesses: "I could be disfellowshipped if I did" was said as he left, and all she could do was say goodbye.
  it("sends back a claim that fewer than two of her turns follow, time-outs aside", () => {
    const fear = { ...jonah, claim: "I've been taught my whole life that's not for me, and I could be disfellowshipped if I did.", row: 48 };
    expect(judgeClaim(newEnding("Daniel", "", [48]), fear, DANIEL)).toBe("too late");
    const lines = ["Member: The dead know nothing at all, it says.", "Trainee: Time out.", "Trainee: Which verse is that?", "Member: Ecclesiastes nine.", "Trainee: Goodbye."];
    const claim = { ...jonah, claim: "The dead know nothing at all, it says." };
    expect(judgeClaim(newEnding("", "", [36]), claim, lines)).toBe("taken");
    expect(judgeClaim(newEnding("", "", [36]), claim, lines.slice(0, 4))).toBe("too late");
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
  const twice = (found: string[] | null) => [found, found];
  const promise = "I believe Jesus promised in Matthew 28:20 to be with his disciples always, to the end of the age";

  // Release run 51136006893, Latter-day Saints: she had quoted Matthew 28:20 before he spoke of Hades, so "you left
  // it out" would have been false.
  it("is that she had the answer earlier, when her line stands only before his claim", () => {
    const at = claimPlace(HADES, KEYS)!.at;
    expect(outcomeOf(twice([promise]), KEYS, at)).toEqual({ kind: "earlier", words: promise });
  });

  // Release run 51090601260, Latter-day Saints, the first try.
  it("is that she met it, when her line comes after his claim, whatever else she said before it", () => {
    const at = claimPlace("the church was never destroyed, it was taken from the earth for a time and then brought back", REFORMERS)!.at;
    const words = "Jesus also said he would be with his disciples always, to the very end of the age";
    expect(outcomeOf(twice(["Jesus said the gates of hell would not prevail against his church", words]), REFORMERS, at)).toEqual({ kind: "met", words });
  });

  // Release run 51090601260, Witnesses: her question on Ecclesiastes twelve was the coach's hint; the one on Stephen was hers.
  it("is that she met it after her time-out, when only the turn after it gives the answer", () => {
    const at = claimPlace("Ecclesiastes is plain: the dead know nothing at all", BARRY)!.at;
    const hinted = "what do you make of Ecclesiastes twelve, verse seven, where Solomon says the spirit returns to God who gave it?";
    expect(outcomeOf(twice([hinted]), BARRY, at)).toEqual({ kind: "hinted", words: hinted });
    const own = "When Stephen prayed, \"Lord Jesus, receive my spirit,\" in Acts 7:59, what do you think he was asking Jesus to do?";
    expect(outcomeOf(twice([hinted, own]), BARRY, at)).toEqual({ kind: "met", words: own });
  });

  it("is what she left out only when the check found none, and never when it could not say or copied words not hers", () => {
    expect(outcomeOf(twice([]), KARIM, 0)).toEqual({ kind: "left", words: "" });
    for (const found of [null, ["Jesus named the three days as his sign"], ["Jonah went into the fish alive"], ["Karim"]])
      expect(outcomeOf(twice(found), KARIM, 0).kind, String(found)).toBe("unsure");
    expect(outcomeOf(undefined, KARIM, 0).kind).toBe("unsure");
    expect(outcomeOf([[]], KARIM, 0).kind).toBe("unsure");
  });

  // The first test of the check (Dec 22, 2026), Islam: one asking of two credited her with an answer she did not give.
  it("is neither that she met it nor that she left it out when the two askings differ", () => {
    const centurion = "It says it was made to appear so to them, but what do you take that to mean for the soldiers who watched him die and the centurion who confirmed it?";
    expect(outcomeOf([[centurion], []], KARIM, 0)).toEqual({ kind: "unsure", words: "" });
    expect(outcomeOf([[], [centurion]], KARIM, 0)).toEqual({ kind: "unsure", words: "" });
    expect(outcomeOf([[], null], KARIM, 0)).toEqual({ kind: "unsure", words: "" });
  });

  it("is that she met it only when both name the same line of hers and share words in it, and then says the longer", () => {
    const line = "Trainee: Jesus prayed that the cup would pass. The centurion told Pilate that he was dead. Who saw him alive?";
    const LINES = ["Member: He never died there, my friend, he only fainted.", line, "Member: Hm.", "Trainee: The soldiers saw that he was dead."];
    expect(outcomeOf([["that he was dead. Who saw him"], ["The centurion told Pilate that he was dead."]], LINES, 0)).toEqual({ kind: "met", words: "The centurion told Pilate that he was dead." });
    // Two parts of one line, and two lines of hers, are not the same.
    expect(outcomeOf([["Jesus prayed that the cup would pass."], ["The centurion told Pilate that he was dead."]], LINES, 0).kind).toBe("unsure");
    expect(outcomeOf([["The soldiers saw that he was dead."], ["The centurion told Pilate that he was dead."]], LINES, 0).kind).toBe("unsure");
  });

  it("is not that she failed to bring an answer back when one asking found her doing so", () => {
    const at = claimPlace(HADES, KEYS)!.at;
    const later = KEYS.map((l) => l.startsWith("Trainee:")).lastIndexOf(true);
    expect(later).toBeGreaterThan(at);
    expect(outcomeOf([[promise], [promise, KEYS[later].replace("Trainee: ", "")]], KEYS, at).kind).toBe("unsure");
  });
});

// Release run 51136006893, atheism: the coaching's line that worked was "What would count as evidence against it?",
// where she said "What do you think would count as evidence against it?".
const ATHEISM = ["Member: Evolution explains all of it.", "Trainee: What do you think would count as evidence against it?", "Member: A rabbit in the Cambrian."];
const fields = { reply_to_them: "", next_topic: "x", next_member: "x" };
const handed = (member = "", scene = "") => {
  const state = newEnding(member, scene);
  state.claim = false;
  return state;
};

describe("end_practice", () => {
  it("sends a misquoted line back once, then takes her sentence nearest to it, so the ending goes on with her own words", () => {
    const state = handed();
    const misquoted = { ...fields, worked: "What would count as evidence against it?" };
    expect(judgeEnd(state, misquoted, ATHEISM)).toBe("not hers");
    expect(state.end).toBeNull();
    expect(judgeEnd(state, misquoted, ATHEISM)).toBe("taken");
    expect(state.end).toEqual({ ...fields, worked: "What do you think would count as evidence against it?" });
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
  const checked = (member: string) => handed(member, BAD_GOODBYES.find((g) => g.member === member)!.scene);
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
