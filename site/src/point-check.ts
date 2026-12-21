import Anthropic from "@anthropic-ai/sdk";
import type { Usage } from "./pricing";
import type { ChatMessage } from "./round";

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

const SYSTEM = "You read a practice conversation between a trainee and a member of another faith, and say whether the trainee replied to one point of the member's. Answer yes or no.";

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
// max_tokens, so it has room for that and the one word.
export function pointCheckRequest(point: string, lines: string[]) {
  return {
    model: POINT_CHECK_MODEL,
    max_tokens: 2048,
    output_config: { effort: "low" as const },
    system: SYSTEM,
    messages: [{
      role: "user" as const,
      content: `The member's point: ${point}\n\nThe conversation:\n${lines.join("\n")}\n\n` +
        "After the member made that point, did any of the trainee's lines reply to it, even briefly or weakly? A line that came before he made it does not count.",
    }],
  };
}

/** True for yes, false for no, null when the answer is neither. */
export function readAnswer(content: { type: string; text?: string }[]): boolean | null {
  const text = content.filter((b) => b.type === "text").map((b) => b.text ?? "").join(" ").trim().toLowerCase();
  const word = text.match(/[a-z]+/)?.[0];
  return word === "yes" ? true : word === "no" ? false : null;
}

export type PointCheck = (point: string, lines: string[]) => Promise<boolean | null>;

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
      return readAnswer(res.content);
    } catch (error) {
      onError(failure(error));
      return null;
    }
  };
}
