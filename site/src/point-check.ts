import Anthropic from "@anthropic-ai/sdk";
import type { Usage } from "./pricing";
import type { ChatMessage } from "./round";
import { confirmedReply, readCheck } from "./ending-parts.mjs";

export { LINES_SLOT, POINT_SLOT } from "./ending-parts.mjs";

// Whether the trainee replied to one point of the member's, asked of a small model at the end of a practice
// conversation (the owner, Dec 21, 2026). The coach chose the point and judged it itself before, and in 7 of 14
// failed practice tries that day it called a point unanswered that the trainee had answered. The question is
// narrow, so it goes to Haiku, and it is kept small: the point, and the conversation's words alone (the member's and
// the trainee's), with nothing of the materials or the coach's. The member's lines are in it because the trainee's
// alone cannot show whether a line came before or after he made his point (run 50896626321: 7 of 13 with her lines
// alone at every effort; 10 of 13 with his too, the three it missed being ones whose labels are in doubt).

export const POINT_CHECK_MODEL = "claude-haiku-5-5";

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
// One rule decides it, the owner's (Dec 22): a line of hers takes up his point when it answers that claim or asks a
// question that presses on it, even if it does not refute it; a thanks, a "good question" (run 51070823652) or a
// reply only to another claim of his does not. Asked before whether she "replied", the check read it more narrowly
// than he does, and said no to questions that pressed on the point (Ezekiel 18, "the 'our' is the nations").
//
// Code marks the member's line that holds the point and puts the point's own words in it in brackets
// (src/ending-parts.mjs), so the check is handed one claim. Shown his whole line, it took her reply to another claim
// in it for her reply to the point (release run 51136006893, Latter-day Saints: the keys, not the gates of Hades; and
// its replay). Let count from an earlier line where he made the same claim, it took her question before the point
// for her reply (run 51060881359, twice), so only her lines after the marked line count. With a yes it copies her
// reply, for code to confirm in one of her lines after that line.
export function pointCheckRequest(point: string, lines: string[]) {
  return {
    model: POINT_CHECK_MODEL,
    max_tokens: 2048,
    output_config: { effort: "low" as const },
    system: SYSTEM,
    messages: [{
      role: "user" as const,
      content: `The member's point: ${point}\n\nThe conversation:\n${lines.join("\n")}\n\n` +
        "The point is the member's words in [brackets], in the line marked \"Member (his point in brackets)\". Your " +
        "answer decides whether the trainee is told they answered this point. Did any of the trainee's lines after the " +
        "marked line take up this point? A line takes it up when it answers the claim in the brackets or asks a " +
        "question that presses on it, even briefly or weakly, and even if it does not refute it. A line that only " +
        "thanks him or says it is a good question, or that takes up only another claim of his, does not.\n\n" +
        "Answer yes or no on the first line. After a yes, add a line starting \"Theirs:\" that copies, word for word, " +
        "the words of the trainee's line that replied to it.",
    }],
  };
}

/** True for yes, false for no, null when the answer is neither. */
export function readAnswer(content: { type: string; text?: string }[]): boolean | null {
  return readCheck(content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n")).answer;
}

/** The check's answer, and her reply when it is confirmed in one of her lines (src/ending-parts.mjs). */
export type PointAnswer = { answer: boolean | null; reply: string | null };

/** A bare yes or no is an answer with no reply. lines: the whole conversation, with the point's line marked. */
export type PointCheck = (point: string, lines: string[]) => Promise<PointAnswer | boolean | null>;

export function pointAnswer(got: PointAnswer | boolean | null | undefined): PointAnswer {
  return got !== null && typeof got === "object" ? got : { answer: got ?? null, reply: null };
}

/** The check's text: its yes or no, and her reply when code finds it in one of her lines after the point starts. */
export function answerFrom(text: string, lines: string[]): PointAnswer {
  const read = readCheck(text);
  return { answer: read.answer, reply: confirmedReply(read, lines) };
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
      return answerFrom(res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n"), lines);
    } catch (error) {
      onError(failure(error));
      return null;
    }
  };
}
