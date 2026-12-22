import { describe, expect, it } from "vitest";
import { REPLY_SLOT, confirmedReply, readCheck } from "../src/point-reply.mjs";

// The point check answers yes or no, and with a yes copies the member's line where he first made the point and the
// trainee's line that replied (the owner, Dec 22, 2026). Run 51051093906: told only yes, the coach quoted a hint's words
// as the trainee's (Witnesses, the Memorial) and said a second point was answered too (atheism, evil). The site hands
// the coach her reply only when code finds it in one of her lines, after the line where he first made the point.

describe("reading the point check's answer", () => {
  it("reads yes or no from the first line, and the two copied lines after a yes", () => {
    expect(readCheck("Yes\nHis: Allah can simply forgive\nTheirs: forgiveness needs no sacrifice")).toEqual({
      answer: true, his: "Allah can simply forgive", theirs: "forgiveness needs no sacrifice",
    });
    expect(readCheck("no")).toEqual({ answer: false, his: null, theirs: null });
    expect(readCheck("**Yes.**\n\n**His:** \"a b c\"\n**Theirs:** “d e f”")).toEqual({ answer: true, his: "a b c", theirs: "d e f" });
  });

  it("keeps the yes or no when the rest cannot be read, and answers nothing when the first word is neither", () => {
    expect(readCheck("Yes, she did.")).toEqual({ answer: true, his: null, theirs: null });
    expect(readCheck("Yes\nShe said something like it.")).toEqual({ answer: true, his: null, theirs: null });
    expect(readCheck("Maybe\nTheirs: a b c")).toEqual({ answer: null, his: null, theirs: null });
    expect(readCheck("")).toEqual({ answer: null, his: null, theirs: null });
  });

  it("has a place for the reply in the site's answer to the bridge", () => {
    expect(REPLY_SLOT).toMatch(/^\{\{.+\}\}$/);
  });
});

describe("confirming the trainee's reply", () => {
  const lines = [
    "Member: Allah can simply forgive the one who repents, with no sacrifice at all.",
    "Trainee: I think you're wrong that forgiveness needs no sacrifice, because a good judge who lets evil go is not just.",
    "Member: A man may choose to give up his life, yes. But Allah can forgive without any of this.",
    "Trainee: Thank you for your time; peace be with you.",
  ];

  it("gives her words when they are in one of her lines after the line where he first made the point", () => {
    const check = { answer: true, his: "Allah can simply forgive the one who repents", theirs: "forgiveness needs no sacrifice, because a good judge" };
    expect(confirmedReply(check, "Allah can simply forgive the one who repents.", lines)).toBe("forgiveness needs no sacrifice, because a good judge");
  });

  // Run 51051093906, Islam: the point was given in his later words, and her reply came between his two lines. Her
  // reply is kept for the coach only after both, so the yes there is a plain one.
  it("gives nothing for her line between the line he first made it in and the line the point is quoted from", () => {
    const check = { answer: true, his: "Allah can simply forgive the one who repents", theirs: "I think you're wrong that forgiveness needs no sacrifice" };
    expect(confirmedReply(check, "But Allah can forgive without any of this.", lines)).toBeNull();
  });

  // Run 51060881359, Jewish people: the check rightly said yes, but copied her question from before Doron made the
  // point, and his copied words came from an earlier line, so the coach was handed a line that did not answer it.
  it("gives nothing for her line before the line the point is quoted from, though his copied words come earlier", () => {
    const talk = [
      "Member: Three persons sounds like three gods to me.",
      "Trainee: What is it about three persons that makes you hear three things being counted, rather than one God known in three ways?",
      "Member: A person is a someone, Grace, so three persons is three someones.",
      "Trainee: You're right that it can't be a mask, Doron. They're truly distinct, yet I'd say they're one God, not three.",
    ];
    const point = "A person is a someone, so three persons is three someones.";
    const asked = "What is it about three persons that makes you hear three things being counted";
    expect(confirmedReply({ answer: true, his: "Three persons sounds like three gods", theirs: asked }, point, talk)).toBeNull();
    expect(confirmedReply({ answer: true, his: "Three persons sounds like three gods", theirs: "They're truly distinct, yet I'd say they're one God" }, point, talk))
      .toBe("They're truly distinct, yet I'd say they're one God");
  });

  it("finds his first line from the point when his copied words are not his", () => {
    const check = { answer: true, his: "words he never said here", theirs: "forgiveness needs no sacrifice" };
    expect(confirmedReply(check, "Allah can simply forgive the one who repents, with no sacrifice", lines)).toBe("forgiveness needs no sacrifice");
  });

  it("gives nothing for words that are in none of her lines", () => {
    expect(confirmedReply({ answer: true, his: "Allah can simply forgive", theirs: "the cross is God paying his own debt" }, "x", lines)).toBeNull();
  });

  it("gives nothing for his words given as hers", () => {
    expect(confirmedReply({ answer: true, his: "Allah can simply forgive", theirs: "Allah can forgive without any of this" }, "x", lines)).toBeNull();
  });

  it("gives nothing for her line from before he made the point", () => {
    const later = { answer: true, his: "But Allah can forgive without any of this", theirs: "forgiveness needs no sacrifice" };
    expect(confirmedReply(later, "But Allah can forgive without any of this.", lines.slice(1))).toBeNull();
  });

  it("gives nothing when neither his words nor the point show where he made it", () => {
    expect(confirmedReply({ answer: true, his: "never said", theirs: "forgiveness needs no sacrifice" }, "never said either", lines)).toBeNull();
  });

  it("gives nothing for a no, an unreadable answer, or too few words", () => {
    expect(confirmedReply({ answer: false, his: "Allah can simply forgive", theirs: "forgiveness needs no sacrifice" }, "x", lines)).toBeNull();
    expect(confirmedReply({ answer: true, his: null, theirs: null }, "Allah can simply forgive the one who repents", lines)).toBeNull();
    expect(confirmedReply({ answer: true, his: "Allah can simply forgive", theirs: "wrong that" }, "x", lines)).toBeNull();
  });
});
