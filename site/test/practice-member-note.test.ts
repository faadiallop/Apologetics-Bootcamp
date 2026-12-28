import { describe, expect, it } from "vitest";
import { TIME_OUT_HINT, memberNote, newPracticeSession, newSession, takeTurn } from "../src/engine";
import type { CoachReply, Models } from "../src/engine";
import { givenNames } from "../src/given-names";
import { callingRules, memberRules, pressedRules, topicRule } from "../src/materials";
import { conversationLines, traineeLines } from "../src/point-check";
import type { ChatMessage } from "../src/round";

// Release run 51577871752 (Dec 24, 2026): five of the six groups' practices failed twice. Pressed, the member went on
// with a point that had been answered ("the dead know nothing at all", in two replies running) and brought in verses and
// facts no row gives (Psalm 146, Genesis 4:10, "fourteen centuries"), though the skill's rule on both stood in his
// instructions. So the site gives him that rule again at each line of his, with his last two lines.

const NOTE = "for the member's next line";
const topic = { id: "soul-hell", name: "Is there a soul and a hell?", rows: [49, 50] } as never;

function fake(replies: string[]) {
  const calls: ChatMessage[][] = [];
  const models: Models = {
    async coach(messages): Promise<CoachReply> {
      calls.push(JSON.parse(JSON.stringify(messages)));
      return { text: replies.shift() ?? "<member>Go on.</member>" };
    },
  };
  return { models, calls, last: () => calls.at(-1)!.at(-1)!.content };
}

const plan = (over: object) => ({ closing: false, windDown: false, closeAtPartEnd: false, inProgress: true, overtime: false, ...over }) as never;

describe("the member's rules, given at each line of his", () => {
  // The review of the note: tied to restating, so that his recorded escapes stay open to him, and with no phrase to copy.
  it("bars only a second bare restatement, and leaves him his escapes and every way of not knowing", async () => {
    const { models, last } = fake(["Here's Dale. <member>The soul that sins will die.</member>", "<member>It will die, I say.</member>"]);
    const session = newPracticeSession("2026-12-24", topic, "a senior publisher", "Dale");
    await takeTurn(session, "", models);
    await takeTurn(session, "Jesus says men can't kill the soul.", models);
    await takeTurn(session, "But why?", models);
    expect(last()).toMatch(/only said again, with nothing new behind it, a point they had already answered, he does not say it again now: he tries a recorded escape/);
    expect(last()).toMatch(/he makes none up, and each time he says he has none, he says it in new words/);
  });

  // givenNames read the note's quotation as the trainee's words: "this is Mark sixteen" made Mark a name they gave.
  it("never makes a name in his quoted line one the trainee gave", async () => {
    const { models } = fake(["Here's Dale. <member>I think this is Mark sixteen, and it says I am God.</member>", "<member>I'd look to the Church for that, Mark.</member>"]);
    const session = newPracticeSession("2026-12-24", topic, "a senior publisher", "Dale");
    await takeTurn(session, "", models);
    const { reply } = await takeTurn(session, "I'm Grace. Where is that?", models);
    expect(session.lines[2].text).toContain("this is Mark sixteen");
    expect(reply).toBe("<member>I'd look to the Church for that.</member>");
    expect(givenNames(session.lines.filter((l) => l.speaker === "trainee").map((l) => l.text))).toEqual(["Grace"]);
  });

  it("takes both rules from the skill, word for word", () => {
    expect(pressedRules()).toMatch(/may restate it once.*never unchanged twice in a row; then he draws another argument from the bank or gives ground\. He may mention a true verse or a well-known fact in passing, .*but he rests no argument on it.*Any other verse, source, person, date or fact the group's material doesn't give, he leaves unsaid; he makes none up, and misquotes none\./);
    for (const sentence of pressedRules().split(/(?<=\.) (?=He may|Any other|When they)/).slice(0, 3)) expect(memberRules()).toContain(sentence);
  });

  // Release run 52361970019 (atheism, both tries): "a miracle is a bigger claim than a guy crossing a river", which no row
  // says, and "you keep saying everyone knows God deep down", which the trainee never had. Row 92 answers one who does.
  it("tells him to make no argument that no row makes, and never to put words in the trainee's mouth", async () => {
    const { models, last } = fake(["Here's Colin. <member>The burden of proof is on you.</member>"]);
    const session = newPracticeSession("2026-12-28", topic, "a student", "Colin");
    await takeTurn(session, "", models);
    await takeTurn(session, "Why is it on me?", models);
    expect(last()).toMatch(/he makes no argument for his side that no row or recorded answer of his people makes\./);
    expect(last()).toMatch(/He never says that they have said or think what they have not said to him\. .*where they have not said them, he makes its point as his own if it stands without them, and if it only answers them, he draws on another row\./);
  });

  // Site round 51583116712: pressed on Philippians 1:23 and on the thief, the Witness explained each with an argument no
  // row gives ("his being with Christ is when he's raised", "the comma in that verse"), though step 1 says he has none.
  it("says, from practice's own step 1, that he has no reading of a verse no row speaks to", async () => {
    expect(pressedRules()).toMatch(/When they press him on a verse or a question that no row of the bank speaks to, he has no reading of it to give: he says so as his kind would, doubts theirs, or goes back to a point the rows do give him\.$/);
    expect(pressedRules()).not.toContain("rabbi");
    const { models, last } = fake(["Here's Dale. <member>The dead know nothing.</member>"]);
    const session = newPracticeSession("2026-12-24", topic, "a senior publisher", "Dale");
    await takeTurn(session, "", models);
    await takeTurn(session, "What of Philippians one, verse twenty-three?", models);
    expect(last()).toMatch(/An explanation of their verse that no row gives is a reading of his own, so he gives none/);
  });

  // Site rounds 51592197311 and 51593639350: told to draw "another argument from the bank", the member drew rows of other
  // topics (Isaiah 53's in a talk on whether Jesus is the Messiah; the council's decree in one on the incarnation), and
  // said "let me go back to something" of a point he had never made.
  it("keeps him on the topic he was given: step 1's rule, and the topic's rows by number", async () => {
    expect(topicRule()).toBe("He brings up no other subject of his own, not even as a side road or a question back to them; another subject comes only from them, and he may answer it.");
    const { models, last } = fake(["Here's Dale. <member>The dead know nothing.</member>", "<member>They sleep.</member>"]);
    const session = newPracticeSession("2026-12-24", topic, "a senior publisher", "Dale");
    await takeTurn(session, "", models);
    await takeTurn(session, "Do they?", models);
    await takeTurn(session, "But why?", models);
    expect(last()).toContain(topicRule());
    expect(last()).toContain('The topic is "Is there a soul and a hell?", and its rows are 49, 50: another argument, or a point he turns to unasked, comes from one of these.');
    expect(last()).toContain("He speaks of going back to a point only if he has already made it.");
    expect(last()).toContain("draws another argument from the topic's rows, or gives ground");
    expect(last()).toContain("then he draws another argument from the topic's rows or gives ground");
    expect(last()).toContain("goes back to a point the topic's rows do give him");
    expect(last()).not.toContain("from the bank");
  });

  // Site rounds 51592197311 and 51596302001: late in the talk he spoke of himself by name, and called Grace "Father".
  it("says again how he speaks of himself and calls them, in step 3's own words", async () => {
    expect(callingRules()).toBe('He speaks of himself as "I", never by his own name, and calls them by their name, never by his. If they have not told him their name, he calls them by none. He gives them no title either, though they use one to him, unless the scene gives them it.');
    const { models, last } = fake(["Here's Dale. <member>The dead know nothing.</member>"]);
    const session = newPracticeSession("2026-12-24", topic, "a senior publisher", "Dale");
    await takeTurn(session, "", models);
    await takeTurn(session, "But why?", models);
    expect(last()).toContain(callingRules());
  });

  it("still gives the other rules in a conversation begun before its topic was kept", async () => {
    const { models, last } = fake(["Here's Dale. <member>The dead know nothing.</member>", "<member>They sleep.</member>"]);
    const session = newPracticeSession("2026-12-24", topic, "a senior publisher", "Dale");
    delete session.topic;
    await takeTurn(session, "", models);
    await takeTurn(session, "Do they?", models);
    await takeTurn(session, "But why?", models);
    expect(last()).toContain(pressedRules());
    expect(last()).toContain("draws another argument from the bank, or gives ground");
    expect(last()).not.toContain("The topic is");
    expect(last()).not.toContain("the topic's rows");
  });

  it("goes with their words once he has spoken, and quotes his last two lines, never the scene or a hint", async () => {
    const { models, last } = fake([
      "You're at your door. Here's Dale. <member>Ezekiel says the soul that sins will die.</member>",
      "<member>Ecclesiastes says the dead know nothing at all.</member>",
      "Time out. Coach here. Try asking him, \"What did Jesus promise the thief?\" Back to Dale.",
      "<member>Death is [a] \"sleep\".</member>",
    ]);
    const session = newPracticeSession("2026-12-24", topic, "a senior publisher", "Dale");
    await takeTurn(session, "", models);
    expect(last()).not.toContain(NOTE);
    await takeTurn(session, "What do you make of the soul?", models);
    expect(last()).toContain(pressedRules(true));
    expect(last()).toContain('His last line was "Ezekiel says the soul that sins will die."');
    await takeTurn(session, "Time out. What could I ask here?", models);
    expect(last()).toContain(TIME_OUT_HINT);
    expect(last()).not.toContain(NOTE);
    await takeTurn(session, "What did Jesus promise the thief?", models);
    expect(last()).toContain('His last two lines were "Ezekiel says the soul that sins will die." and "Ecclesiastes says the dead know nothing at all."');
    expect(last()).not.toContain("Coach here");
    await takeTurn(session, "But why?", models);
    expect(last()).toContain('"Ecclesiastes says the dead know nothing at all." and "Death is a sleep."');
  });

  it("is not theirs: it is left out of their words, even where his line holds a bracket", async () => {
    const { models, calls } = fake(["Here's Dale. <member>The [dead] know nothing.</member>"]);
    const session = newPracticeSession("2026-12-24", topic, "a senior publisher", "Dale");
    await takeTurn(session, "", models);
    await takeTurn(session, "But why?", models);
    expect(traineeLines(calls[1].slice(-1))).toEqual(["But why?"]);
    expect(conversationLines(calls[1]).at(-1)).toBe("Trainee: But why?");
    expect(memberNote(session)).not.toMatch(/[[\]\n]/);
  });

  it("does not come in the training, or with a reply that is the sitting's last", async () => {
    const training = fake(["<member>Peace.</member>"]);
    const s = newSession(null, "2026-12-24");
    await takeTurn(s, "Hello.", training.models);
    await takeTurn(s, "Why?", training.models);
    expect(training.last()).not.toContain(NOTE);

    const ending = fake(["Here's Dale. <member>Good morning.</member>"]);
    const p = newPracticeSession("2026-12-24", topic, "a senior publisher", "Dale");
    await takeTurn(p, "", ending.models);
    await takeTurn(p, "Goodbye.", ending.models, () => {}, undefined, plan({ closing: true }));
    expect(ending.last()).not.toContain(NOTE);
  });
});
