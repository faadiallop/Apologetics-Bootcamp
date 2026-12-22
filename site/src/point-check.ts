import Anthropic from "@anthropic-ai/sdk";
import type { Usage } from "./pricing";
import type { ChatMessage } from "./round";
import { confirmedReply, readCheck } from "./point-reply.mjs";

// Whether the trainee replied to one point of the member's, asked of a small model at the end of a practice
// conversation (the owner, Dec 21, 2026). The coach chose the point and judged it itself before, and in 7 of 14
// failed practice tries that day it called a point unanswered that the trainee had answered. The question is
// narrow, so it goes to Haiku, and it is kept small: the point, and the conversation's words alone (the member's and
// the trainee's), with nothing of the materials or the coach's. The member's lines are in it because the trainee's
// alone cannot show whether a line came before or after he made his point (run 50896626321: 7 of 13 with her lines
// alone at every effort; 10 of 13 with his too, the three it missed being ones whose labels are in doubt).

export const POINT_CHECK_MODEL = "claude-haiku-5-5";

/** Where the local bridge puts the point into a request built before the point is known. */
export const POINT_SLOT = "{{the member's point}}";

const SYSTEM = "You read a practice conversation between a trainee and a member of another faith, and say whether the trainee replied to one point of the member's. Answer yes or no on the first line, then as the question asks.";

const SITE_NOTE = /\s*\[Site note, not said by the trainee:[^\]]*\]/g;

/** What the trainee said, line by line, without the site's notes folded into their lines. */
export function traineeLines(history: ChatMessage[]): string[] {
  return history
    .filter((m) => m.role === "user")
    .flatMap((m) => m.content.split(/\n\n+/))
    .map((l) => l.replace(SITE_NOTE, "").trim())
    .filter(Boolean);
}

/** The conversation's words, in order: the member's (inside his marks, so no scene, hint or coaching) and the
 *  trainee's, each marked with who said it. */
export function conversationLines(history: ChatMessage[]): string[] {
  return history.flatMap((m) => {
    if (m.role === "user") return traineeLines([m]).map((l) => `Trainee: ${l}`);
    const words = [...m.content.matchAll(/<member>([\s\S]*?)<\/member>/g)].map((w) => w[1].trim()).filter(Boolean).join(" ");
    return words ? [`Member: ${words}`] : [];
  });
}

// Low effort with thinking: the cheapest setting that got the most right (run 50897769001). Thinking counts toward
// max_tokens, so it has room for that and the short answer.
//
// Run 51051093906, Islam: the coach gave the point in the words the member said it again later, and the check, told to
// count from when he made it, did not count the trainee's reply between the two. So it counts from the first time he
// made the same claim. With a yes it copies his first line and her reply, for src/point-reply.mjs to confirm.
// Run 51070823652, Jewish people: it took "good question about why God would let that happen", which only
// acknowledged his point, for a reply. A thanks or an acknowledgement alone is not one.
export function pointCheckRequest(point: string, lines: string[]) {
  return {
    model: POINT_CHECK_MODEL,
    max_tokens: 2048,
    output_config: { effort: "low" as const },
    system: SYSTEM,
    messages: [{
      role: "user" as const,
      content: `The member's point: ${point}\n\nThe conversation:\n${lines.join("\n")}\n\n` +
        "Did any of the trainee's lines reply to it, even briefly or weakly, after the member first made it? He may have made it " +
        "more than once, in other words: count from the first line where he made this same claim, not a different claim " +
        "that is only like it. A line that came before he made it does not count. A line that only thanks him or " +
        "acknowledges the point (\"good question\", \"I hear you\"), without saying anything to it, is not a reply; a brief " +
        "or weak answer, or a question that presses the point, is.\n\n" +
        "Answer yes or no on the first line. After a yes, add two lines: one starting \"His:\" that copies, word for word, " +
        "a few words of the member's line where he first made the point, and one starting \"Theirs:\" that copies, word for " +
        "word, the words of the trainee's line that replied to it.",
    }],
  };
}

/** True for yes, false for no, null when the answer is neither. */
export function readAnswer(content: { type: string; text?: string }[]): boolean | null {
  return readCheck(content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n")).answer;
}

/** The check's answer, and her reply when it is confirmed in one of her lines (src/point-reply.mjs). */
export type PointAnswer = { answer: boolean | null; reply: string | null };

/** A bare yes or no is an answer with no reply. */
export type PointCheck = (point: string, lines: string[]) => Promise<PointAnswer | boolean | null>;

export function pointAnswer(got: PointAnswer | boolean | null | undefined): PointAnswer {
  return got !== null && typeof got === "object" ? got : { answer: got ?? null, reply: null };
}

/** The check's text: its yes or no, and her reply when code finds it where it should be. */
export function answerFrom(text: string, point: string, lines: string[]): PointAnswer {
  const read = readCheck(text);
  return { answer: read.answer, reply: confirmedReply(read, point, lines) };
}

/** Why a check failed, in a line: the API's status and message, never the key. */
export function failure(error: unknown): string {
  const e = error as { status?: number; message?: string };
  return `${e?.status ?? "no status"}: ${String(e?.message ?? error).slice(0, 300)}`;
}

/** A check through the API, or none without a key (the coach then judges it from their lines itself). A check that
 *  fails answers nothing, so the coach judges it himself, and the failure is logged, since it would pass unseen. */
export function makePointCheck(
  apiKey: string | undefined,
  record: (role: "coach", model: string, usage: Usage) => void,
  onError: (why: string) => void = (why) => console.error(`The point check failed (${why}).`),
): PointCheck | undefined {
  if (!(apiKey ?? "").trim()) return undefined;
  const client = new Anthropic({ apiKey });
  return async (point, lines) => {
    try {
      const res = await client.messages.create(pointCheckRequest(point, lines) as Anthropic.MessageCreateParamsNonStreaming);
      record("coach", res.model, res.usage);
      return answerFrom(res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n"), point, lines);
    } catch (error) {
      onError(failure(error));
      return null;
    }
  };
}
