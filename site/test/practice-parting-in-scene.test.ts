import { describe, expect, it } from "vitest";
import practice from "../prompts/practice-on-the-site.md";
import { practiceSystem } from "../src/materials";
import { newPracticeSession, takeTurn } from "../src/engine";
import type { CoachReply, Models } from "../src/engine";

// Release run 52637490529 (Islam): stopped at his own table, the member said "I must be on my way now". The training's
// rule on this never reached a practice, which said only that he may leave.
describe("a member who wants to break off does it from the scene", () => {
  it("is told so where his lines are ruled, in the part the member is given", () => {
    const step = practice.split("\n").find((l: string) => l.startsWith("4. "))!;
    expect(step).toContain("When he wants to break off, his line fits where he is: one passing through goes on his way, but one in his own "
      + "place (his door, table, stall, mosque or church) stays, and turns to his work or to someone else, or wishes them well.");
    expect(practiceSystem("islam", "member").join("\n")).toContain(step);
  });

  it("ends the practice when he would break off, though he stays where he is", () => {
    const step = practice.split("\n").find((l: string) => l.startsWith("6. "))!;
    expect(step).toContain("sooner if the member would break off or the person says goodbye, end it");
  });
});

// Release run 52730696639 (Latter-day Saints): the scene said he had just finished raking leaves, and he left the talk
// with "I've got to get back to these leaves now", which failed the round.
describe("a member who breaks off does not go back to a job the scene says is finished", () => {
  it("is told so where his lines are ruled, in the part the member is given", () => {
    const step = practice.split("\n").find((l: string) => l.startsWith("4. "))!;
    expect(step).toContain("The scene's words hold: a job it says he has finished is not one he goes back to.");
    expect(practiceSystem("latter-day-saints", "member").join("\n")).toContain(step);
  });
});

// Release run 52843470894 (Islam): in the hallway after a panel he left with "I have to get back to the panel now, so
// I'll leave it there", which the scene rules out. Step 4 already told him that the scene's words hold (#658), so the
// website says "stop here" where he says he must get back to something the scene names.
const PANEL = "You're at a university interfaith panel, chatting in the hallway afterward with a Muslim scholar who studies early Christian and Islamic texts. Here's Faisal.";
const LEAVES = "You're on the sidewalk with a neighbor who has just finished raking leaves. Here's Kyle.";
const STALL = "You're at his fruit stall in the market. Here's Tariq.";
const PARTNER = "You're on your own porch, and two Jehovah's Witnesses have stopped by. The younger one stands a step behind his partner. Here's Gary.";
const TABLE = "A man has set up a small table with Qur'ans and pamphlets and is calling out to passersby. Here's Bilal.";
const QURAN = "You're at a caf\u00e9 table with a coworker who reads the Qur'an on its own. Here's Omar.";

/** One practice turn after the setup, his reply coming in pieces of the size given: what was heard, sent back and kept. */
async function turn(scene: string, reply: string, size = 3) {
  const replies = [`${scene} <member>What do you say to that?</member>`, reply];
  const models: Models = {
    async coach(_messages, say = () => {}): Promise<CoachReply> {
      const text = replies.shift()!;
      for (let i = 0; i < text.length; i += size) say(text.slice(i, i + size));
      return { text };
    },
  };
  const session = newPracticeSession("2026-12-30", { id: "quran-confirms-gospel", name: "Does the Qur'an confirm the Gospel?", rows: [27] } as never, "Academic");
  await takeTurn(session, "", models);
  let heard = "";
  const got = await takeTurn(session, "What is the basis for that?", models, (t) => { heard += t; });
  return { heard, sent: got.reply, kept: session.lines.at(-1)!.text };
}

describe("a member's leave never takes him back to something the scene names", () => {
  it.each([
    [PANEL,
      "<member>That is a fair question, and I don't have an answer for you tonight. I would want to think about it more. I have to get back to the panel now, so I'll leave it there.</member>",
      "<member>That is a fair question, and I don't have an answer for you tonight. I would want to think about it more. I have to stop here now, so I'll leave it there.</member>"],
    [LEAVES, "<member>I've got to get back to these leaves now.</member>", "<member>I've got to stop here now.</member>"],
    [STALL, "<member>Well, I really must get back to my stall. Go well.</member>", "<member>Well, I really must stop here. Go well.</member>"],
    [PANEL, "<member>Forgive me, I\u2019d better head back to the interfaith panel.</member>", "<member>Forgive me, I\u2019d better stop here.</member>"],
    [PANEL, "<member>I'll have to get back to the panel now.</member>", "<member>I'll have to stop here now.</member>"],
    [PANEL, "<member>I have to get back to the panel, but you make a fair point.</member>", "<member>I have to stop here, but you make a fair point.</member>"],
    // Words before his "I" that govern nothing, "I'll" with "now", and "and these passersby" with the place.
    [PANEL, "<member>I'm afraid I have to get back to the panel now.</member>", "<member>I'm afraid I have to stop here now.</member>"],
    [PANEL, "<member>I'll head back to the panel now.</member>", "<member>I'll stop here now.</member>"],
    [TABLE, "<member>I need to get back to my table and these passersby.</member>", "<member>I need to stop here.</member>"],
    // As members word it: "probably" after "should" (a porch with his partner on it), "be getting", "I'd best".
    [PARTNER, "<member>I should probably get back to my partner now, but thank you.</member>", "<member>I should probably stop here now, but thank you.</member>"],
    [STALL, "<member>I should be getting back to my stall.</member>", "<member>I should be stopping here.</member>"],
    [STALL, "<member>I'd best get back to my stall, neighbor.</member>", "<member>I'd best stop here, neighbor.</member>"],
    // A leave said beside it is not said twice, and no clause before his "I" is left half made.
    [PANEL, "<member>I have to get back to the panel now. I'll leave it there.</member>", "<member>I have to stop here now. I'll leave it there.</member>"],
    [PANEL, "<member>I'll leave it there, I've got to get back to the panel.</member>", "<member>I'll leave it there, I've got to stop here.</member>"],
    [PANEL, "<member>I can't say more because I have to get back to the panel.</member>", "<member>I can't say more because I have to stop here.</member>"],
  ])("says his leave for him, heard and kept alike", async (scene, reply, want) => {
    for (const size of [1, 3, 7, 500]) {
      expect(await turn(scene, reply, size)).toEqual({ heard: want, sent: want, kept: want });
    }
  });

  it.each([
    // Something the scene does not name, so nothing in it rules the line out.
    [PANEL, "<member>I need to get back to work, but thank you.</member>"],
    // No leave: what he must do before he answers, or a turn of the talk.
    [PANEL, "<member>I would have to get back to the texts before I answer that.</member>"],
    [PANEL, "<member>I need to get back to you on that. I think the texts agree.</member>"],
    [PANEL, "<member>We always get back to the panel's question. I go back to the texts.</member>"],
    // The coach's own words, outside the member's marks.
    [PANEL, "Time out. Coach here. Try asking him, \"Should I get back to the panel now?\" Back to Faisal."],
    // What he reads he may go back to wherever he stands, and a promise to study is no leave.
    [QURAN, "<member>I should get back to the Qur'an.</member>"],
    [PANEL, "<member>I'll get back to the texts.</member>"],
    // A clause that "if" or "I don't think" governs is no leave, and cut from "I" it would come out garbled.
    [PANEL, "<member>If I have to get back to the panel, I will ask you later.</member>"],
    [PANEL, "<member>I don't think I need to get back to the panel, so ask me.</member>"],
    [PANEL, "<member>I would need to get back to the texts first.</member>"],
    [QURAN, "<member>I should get back to the Qur'an myself.</member>"],
    // Heard and kept alike: the voice takes the ellipsis for a sentence's end, so no "now" after it is waited for.
    [PANEL, "<member>I'll head back to the panel\u2026 now.</member>"],
    // What a "who" says of the place would be left hanging after "stop here".
    [PARTNER, "<member>I should get back to my partner, who is waiting on me.</member>"],
    [STALL, "<member>I have to get back to my stall now, where my son is minding things.</member>"],
    // Where the clause does not plainly end, "stop here" would leave the sentence half made.
    [STALL, "<member>I have to get back to my stall and sell these.</member>"],
    [TABLE, "<member>I have to get back to my table and the people waiting.</member>"],
    [STALL, "<member>I need to get back to my stall and my customers before dark.</member>"],
    [TABLE, "<member>I need to get back to my table and pamphlets.</member>"],
    [TABLE, "<member>I need to get back to my table and my pamphlets, where my friend is waiting.</member>"],
    [TABLE, "<member>I need to get back to my table, my pamphlets and my friends.</member>"],
    [STALL, "<member>I have to get back to my stall, it won't run itself.</member>"],
  ])("leaves every other line as he said it", async (scene, reply) => {
    expect(await turn(scene, reply)).toEqual({ heard: reply, sent: reply, kept: reply });
  });
});
