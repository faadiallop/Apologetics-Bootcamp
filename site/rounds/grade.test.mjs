import { expect, test } from "vitest";
import { gradeTranscript } from "./grade.mjs";

test("asks the grader once with every statement and the transcript, and reads its answer by statement", async () => {
  let asked = "";
  const out = await gradeTranscript(["One.", "Two."], [{ speaker: "trainee", text: "Hi." }, { speaker: "site", text: "Hello." }], async (prompt) => {
    asked = prompt;
    return JSON.stringify({ structured_output: { results: [{ statement: 1, pass: true, why: "a" }, { statement: 2, pass: false, why: "b" }] } });
  });
  expect(asked).toMatch(/1\. One\.\n2\. Two\./);
  expect(asked).toMatch(/TRAINEE: Hi\./);
  expect(out).toEqual([{ statement: "One.", pass: true, why: "a" }, { statement: "Two.", pass: false, why: "b" }]);
});

test("fails every statement when the answer cannot be read", async () => {
  const out = await gradeTranscript(["One."], [], async () => "not json");
  expect(out[0].pass).toBe(false);
  expect(out[0].why).toMatch(/could not be read/);
});
