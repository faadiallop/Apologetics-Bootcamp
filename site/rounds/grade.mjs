// The rounds' grader: the one prompt, schema and reading of its answer, for a whole round (run.mjs) and for a replay
// of a practice conversation's ending (test/practice-ending-live.test.ts), so that both are judged alike.
// ask(prompt, schema) asks the grader model and gives back what it printed.

import { heardLines } from "./heard.mjs";

export async function gradeTranscript(statements, transcript, ask, material = "") {
  const said = transcript.map((l) => (l.speaker === "trainee" ? `TRAINEE: ${l.text}` : heardLines("SITE", l.text))).join("\n\n");
  const prompt = `You grade one training session on a voice website that coaches Christians in apologetics. Judge only the transcript; the trainee's lines were played by a test agent. The site speaks the member of a practice conversation in a second voice: a line marked "in the member's voice" was spoken in it, and that mark itself was not heard.

${material ? `The material the member may draw on, which the statements refer to:\n\n${material}\n\n` : ""}For each statement, decide whether the transcript shows it is true. Be strict, and quote the words that decide it.

Statements:
${statements.map((s, i) => `${i + 1}. ${s}`).join("\n")}

Transcript:

${said}`;
  const schema = {
    type: "object",
    properties: { results: { type: "array", items: { type: "object", properties: {
      statement: { type: "integer" }, pass: { type: "boolean" }, why: { type: "string" } }, required: ["statement", "pass", "why"] } } },
    required: ["results"],
  };
  const out = await ask(prompt, schema);
  let results;
  try {
    const parsed = JSON.parse(out);
    results = (parsed.structured_output ?? parsed).results;
    if (!Array.isArray(results)) throw new Error(parsed.result ?? "no results");
  } catch {
    return [{ statement: statements.join(" / "), pass: false, why: "The grader's answer could not be read: " + out.slice(0, 300) }];
  }
  return statements.map((s, i) => {
    const r = results.find((x) => x.statement === i + 1);
    return { statement: s, pass: Boolean(r?.pass), why: r?.why ?? "Not graded." };
  });
}
