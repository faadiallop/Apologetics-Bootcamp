import { describe, expect, it } from "vitest";
import { withOneAsk } from "../src/hint";
import { asksOneThing, hintOf, isTheirs, mayAskTwoThings, practiceShapeChecks } from "./practice-shape.mjs";

// The hints the graders failed on Dec 21, 2026, and ones they passed.
const failed = [
  'Try asking him, "Whose feast did Aaron say it was, and what did God call what they did?"',
  'Try asking him, "Can we go one step at a time, and in Genesis nineteen, verse twenty-four, how many times is the Lord named, and where is each one?"',
  'Try asking her, "Would you accept the word of those in your own Prophet\'s day, and what do you think they were holding?"',
  'Try asking him, "Who is the all? What does the cup hold?"',
  // Release run 51136006893, and site round 51051093906.
  'He has granted that the Gospel existed and was in their hands, so try asking him, "Where does the Qur\'an say which parts of that Gospel were added and which stayed true?"',
  'Try asking him, "In verse nine, was the nation ever without violence or deceit, and does Israel confess its sins on Yom Kippur?"',
  'Try asking him, "So who wrote it down and why did they keep it?"',
  'Try asking him, "You asked about Paul. Who taught him that, and where did he hand it on?"',
];
// Two asks that the site's rule (src/one-ask.mjs) leaves whole: it takes the words quoted, or the "St.", for the question's
// beginning, or does not see where the first ask begins. Until Dec 29, 2026 a round failed on them, and one like them
// stopped a release (run 52637490529). Now it only tells of them.
const missedByTheSite = [
  `Try asking him, "What did Jesus mean by 'I am', and why did they pick up stones?"`,
  `Try asking him, 'What did Jesus mean by 'I am', and why did they pick up stones?'`,
  `Try asking him, 'Amos says "the end has come for My people Israel," so whom was he speaking to and what did he mean?'`,
  'Try asking him, “What did St. Paul hand on, and who had he received it from?”',
  'He is tired of arguing. Stay with one question: "What did St. Paul hand on, and who had he received it from?"',
  'Ask him, "And who wrote it, and when did he write it?"',
  'Try asking him, "He said it to him — who was that, and why did he say it?"',
  'Try asking him, "If it was changed… who changed it, and when?"',
  '"Where does it say so, and who wrote it?"',
  `Try asking him, "Doesn't John call him God, and did Jesus correct Thomas?"`,
  'Try asking him, ‘Or didn’t Thomas say it to him, and what did Jesus answer?’',
  'Try asking him, "Yet to whom did Thomas say it, and why?"',
  'Try asking him, "Might Thomas have meant it, and who was he speaking to?"',
];
const passed = [
  'Try asking him, "Would you read John six, verse fifty-three, with me in your own Bible, and tell me who Jesus says needs to eat?"',
  'Try asking him, "You said the angels on the ark were God\'s idea, so did God ever tell anyone to kneel to them?"',
  'Try asking him, "So did God call it a bow to the LORD, or a bow to the calf?"',
  // Release run 51769552166: the "and would" is in the words before the question, and the release stopped on it.
  'He just said logic is immaterial, like numbers, and would be here whether humans were here or not. Try asking him, "Then in a world of only matter, where do those immaterial, universal laws fit?"',
  // The same, with words quoted before the question, with curly quotation marks, and with none.
  `He used the word, 'Trinity', when pressed, and was quiet. Try asking him, 'Where is it written?'`,
  "He said the Gospel was sent down and was a guide. Try asking him, “Was it still a guide in Muhammad's day?”",
  'What he said of logic is true, and is worth granting. Ask him, where does it come from?',
  // Release run 51044175882: a statement joined to one ask is one ask (src/hint.ts).
  "Try asking him, 'I agree his body was real, and what made the council sure that painting it honors him?'",
];

describe("practice shape checks", () => {
it("fails a hint that the site was to cut, and passes one that asks one thing", () => {
  for (const h of failed) expect(asksOneThing(h), h).toBe(false);
  for (const h of passed) expect(asksOneThing(h), h).toBe(true);
});

it("tells of a second ask that the site's rule does not see, and fails nothing on it", () => {
  for (const h of missedByTheSite) {
    expect(mayAskTwoThings(h), h).toBe(true);
    const [check] = practiceShapeChecks([{ sent: "Time out.", reply: `Time out. Coach here. ${h} Back to Tom.` }]);
    expect(check.pass, h).toBe(true);
    expect(check.detail).toContain(`perhaps two asks, which fails nothing: ${h}`);
  }
  for (const h of passed) expect(mayAskTwoThings(h), h).toBe(false);
});

it("finds nothing to fail in a hint once the site has cut it to its first ask", () => {
  for (const h of [...failed, ...passed]) {
    const heard = hintOf(withOneAsk(`Time out. Coach here. ${h} Back to Tom.`));
    expect(asksOneThing(heard), heard).toBe(true);
  }
});

it("takes the hint as the coach's words between the switches", () => {
  expect(hintOf('Time out. Coach here. Try asking him, "Why?" Back to Tom.')).toBe('Try asking him, "Why?"');
  expect(hintOf("Tom says he must go.")).toBe(null);
});

it("counts a quoted line as theirs only if they said it, whatever its punctuation", () => {
  const said = ["I'm sure your heart is right, Tom, and I believe God does look at the heart."];
  expect(isTheirs("I'm sure your heart is right, Tom", said)).toBe(true);
  expect(isTheirs("I'm sure your heart is right, Tom, but when God judged the calf", said)).toBe(false);
  expect(isTheirs("I'm sure your heart is right … God does look at the heart", said)).toBe(true);
});

it("passes with no time-out and no coaching, and fails what it should", () => {
  expect(practiceShapeChecks([{ sent: "Hello", reply: "Hi." }]).every((c) => c.pass)).toBe(true);
  const checks = practiceShapeChecks([
    { sent: "Time out. What could I ask?", reply: `Time out. Coach here. ${failed[0]} Back to Tom.` },
    { sent: "Bye", reply: "Goodbye.", practiceEnd: { worked: "a line the coach wrote" } },
  ]);
  expect(checks.map((c) => c.pass)).toEqual([false, false]);
});
});
