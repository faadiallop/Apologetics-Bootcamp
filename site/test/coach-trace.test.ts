import { describe, expect, it } from "vitest";
import { useFakeCoach } from "./fake-claude-code";
// @ts-expect-error: a plain module of the rounds, with no types
import { coachStepsReport } from "../rounds/coach-steps.mjs";

// The bridge's record of the coach's steps (local/coach-bridge.mjs, GET /trace), which each round's report sets out
// (rounds/coach-steps.mjs): what the site sent, what the coach said and called, and what the site answered, in order.

const { ending } = useFakeCoach();

const history = [
  { role: "user" as const, content: "Hi, I'm Grace." },
  { role: "assistant" as const, content: "You meet at a cafe. Here's Omar. <member>Paul changed the message that Jesus brought.</member>" },
  { role: "user" as const, content: "Which message do you mean?" },
  { role: "assistant" as const, content: "<member>That Jesus is a prophet, and no more.</member>" },
  { role: "user" as const, content: "Did the ones who walked with him say that? Thanks for talking, goodbye." },
];
const parting = { say: "<member>I must go, my friend.</member>" };
const check = { tool: "check_point", input: { claim: "Paul changed the message that Jesus brought.", row: 69, next_words: "Which message do you mean?", answer: "Paul preached what the eyewitnesses preached.", try_saying: "x" } };
const end = { tool: "end_practice", input: { worked: "Which message do you mean?", next_topic: "paul", next_member: "Academic" } };

type Step = { run: string; kind: string; [k: string]: unknown };

describe("the record of the coach's steps", () => {
  it("keeps what was sent, said, called and answered, in order, with each end's verdict in its answer", async () => {
    const { trace } = await ending([[[parting, end], [check], [end]]], history, "Theirs: Which message do you mean?");
    const steps = trace as Step[];
    const [his, mine] = [...new Set(steps.map((s) => s.run))].map((run) => steps.filter((s) => s.run === run));
    expect(his[0]).toMatchObject({ kind: "start", messages: 5 });
    expect(mine[0]).toMatchObject({ kind: "start", messages: 5, last: expect.stringContaining("goodbye") });
    const seenIn = (run: Step[]) => run.map((s) => s.kind === "tool" ? `tool ${s.name}${s.refused === undefined ? "" : s.refused ? " refused" : " taken"}`
      : s.kind === "text" ? `text ${s.coach ? "coach" : "member"}` : s.kind === "reply" ? `reply ${s.name}` : s.kind);
    // The member's run is over with his answer to her last words, and the coach's begins.
    expect(seenIn(his).filter((s) => !s.startsWith("reply"))).toEqual(["start", "ready", "text member", "tool answer_last_words", "end"]);
    const seen = seenIn(mine);
    // A tool's answer is noted when the tool server sends it, so it may come after the next message's words.
    expect(seen.filter((s) => !s.startsWith("reply") && s !== "check")).toEqual(
      ["start", "ready", "tool end_practice", "tool check_point", "fit", "tool end_practice", "end"]);
    expect(seen).toContain("check");
    expect(seen.filter((s) => s.startsWith("reply"))).toEqual(["reply end_practice", "reply check_point", "reply end_practice"]);
    const refusal = mine.find((s) => s.kind === "reply" && s.name === "end_practice")!;
    expect(String(refusal.text)).toContain("Not yet");
    // The words the coach copied from the row are kept, so that a row the check refuses can be read afterward.
    expect(mine.find((s) => s.kind === "tool" && s.name === "check_point")).toMatchObject({ row: 69, row_says: expect.stringContaining("was not an eyewitness") });
    expect(mine.find((s) => s.kind === "check")).toMatchObject({ answer: "unsure", reply: "Which message do you mean? | Which message do you mean?" });
  }, 20000);

  it("sets out as the report shows it", async () => {
    const { trace } = await ending([[[check], [parting, end]]], history, "none");
    const lines: string[] = coachStepsReport(trace);
    const text = lines.join("\n");
    expect(text).toContain("the site asked him, with 5 messages");
    expect(text).toContain("the answer check on the claim gave left");
    expect(text).toContain("he called end_practice");
    expect(text).toContain('the tool end_practice answered: "Noted. The website says the ending now."');
  }, 20000);
});
