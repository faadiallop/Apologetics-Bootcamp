import { describe, expect, it } from "vitest";
import { withOneAsk } from "../src/hint";
import { asksOneThing, hintOf, isTheirs, practiceShapeChecks } from "./practice-shape.mjs";

// The hints the graders failed on Dec 21, 2026, and ones they passed.
const failed = [
  'Try asking him, "Whose feast did Aaron say it was, and what did God call what they did?"',
  'Try asking him, "Can we go one step at a time, and in Genesis nineteen, verse twenty-four, how many times is the Lord named, and where is each one?"',
  'Try asking her, "Would you accept the word of those in your own Prophet\'s day, and what do you think they were holding?"',
  'Try asking him, "Who is the all? What does the cup hold?"',
  // Release run 51136006893, and site round 51051093906.
  'He has granted that the Gospel existed and was in their hands, so try asking him, "Where does the Qur\'an say which parts of that Gospel were added and which stayed true?"',
  'Try asking him, "In verse nine, was the nation ever without violence or deceit, and does Israel confess its sins on Yom Kippur?"',
];
// Two asks that src/hint.ts leaves whole, since it takes the words quoted, or the "St.", for the question's beginning.
const missedByTheSite = [
  `Try asking him, "What did Jesus mean by 'I am', and why did they pick up stones?"`,
  'Try asking him, "What did St. Paul hand on, and who had he received it from?"',
];
const passed = [
  'Try asking him, "Would you read John six, verse fifty-three, with me in your own Bible, and tell me who Jesus says needs to eat?"',
  'Try asking him, "You said the angels on the ark were God\'s idea, so did God ever tell anyone to kneel to them?"',
  'Try asking him, "So did God call it a bow to the LORD, or a bow to the calf?"',
  // Release run 51769552166: the "and would" is in the words before the question, and the release stopped on it.
  'He just said logic is immaterial, like numbers, and would be here whether humans were here or not. Try asking him, "Then in a world of only matter, where do those immaterial, universal laws fit?"',
  // Release run 51044175882: a statement joined to one ask is one ask (src/hint.ts).
  "Try asking him, 'I agree his body was real, and what made the council sure that painting it honors him?'",
];

describe("practice shape checks", () => {
it("fails a hint that asks two things, and passes one that asks one", () => {
  for (const h of [...failed, ...missedByTheSite]) expect(asksOneThing(h), h).toBe(false);
  for (const h of passed) expect(asksOneThing(h), h).toBe(true);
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
