import Anthropic from "@anthropic-ai/sdk";
import type { Usage } from "./pricing";
import type { ChatMessage } from "./round";
import { readFound } from "./ending-parts.mjs";
import type { Asked, Found } from "./ending-parts.mjs";

export { ANSWER_SLOT, LINES_SLOT } from "./ending-parts.mjs";

// Whether the trainee gave one answer, looked for by a small model at the end of a practice conversation (the owner,
// Dec 22, 2026: "Build both"). The coach hands over a claim of the member's and the response bank's answer to it, and
// this asks only for a line of hers that gives that answer. It replaces a yes or no on whether she had answered his
// point, which was wrong where her line took up another claim (release run 51136006893, Latter-day Saints: the keys,
// not the gates of Hades) and could not be settled where people disagreed ("a righteous remnant could do that").
// Finding words is a narrower task than judging an answer, so it goes to Haiku, and it is kept small: the answer and
// the conversation's words alone, with nothing of the materials or the coach's.

export const POINT_CHECK_MODEL = "claude-haiku-5-5";

const SYSTEM = "You read a practice conversation between a trainee and a member of another faith, and find the trainee's lines that give one answer. Reply only as the question asks.";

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

// Low effort with thinking: the cheapest setting that got the most right on the question before this one (run
// 50897769001). Thinking counts toward max_tokens, so it has room for that and the short answer.
//
// It reads the whole conversation, since she may have given the answer before he made his claim (release run
// 51136006893, Latter-day Saints: she quoted Matthew 28:20 early on), and then she did not leave it out. A doubt counts for her: telling her that she left out
// something she said is the worst fault this coaching can have.
export function answerCheckRequest(answer: string, lines: string[]) {
  return {
    model: POINT_CHECK_MODEL,
    max_tokens: 2048,
    output_config: { effort: "low" as const },
    system: SYSTEM,
    messages: [{
      role: "user" as const,
      content: `The answer: ${answer}\n\nThe conversation:\n${lines.join("\n")}\n\n` +
        "Did any of the trainee's lines, anywhere in the conversation, give this answer? A line gives it when it says " +
        "the answer's main thought or asks it as a question, in any words, even without its verse or every detail. A " +
        "line on the same subject that does not make this thought does not give it, and the member's own lines do not " +
        "count. The trainee will be told they left this answer out if you find no line, so when you are unsure " +
        "whether a line gives it, count it.\n\n" +
        "For each line that gives it, write \"Theirs:\" and then copy that line's words that give it, word for word. " +
        "If no line gives it, write only: none",
    }],
  };
}

/** Looks for her lines that give an answer, in the conversation's lines, asked twice at once: for each asking, her
 *  lines as it copied them, [] when it found none, null when it could not say (outcomeOf reads the two together). */
export type AnswerCheck = (answer: string, lines: string[]) => Promise<Asked>;

/** Why a check failed, in a line: the API's status and message, never the key. */
export function failure(error: unknown): string {
  const e = error as { status?: number; message?: string };
  return `${e?.status ?? "no status"}: ${String(e?.message ?? error).slice(0, 300)}`;
}

/** A check through the API, or none without a key. A check that fails finds nothing out, so nothing is said of what
 *  she left out, and the failure is logged, since it would pass unseen. */
export function makeAnswerCheck(
  apiKey: string | undefined,
  record: (role: "coach", model: string, usage: Usage) => void,
  onError: (why: string) => void = (why) => console.error(`The answer check failed (${why}).`),
): AnswerCheck | undefined {
  if (!(apiKey ?? "").trim()) return undefined;
  const client = new Anthropic({ apiKey });
  const once = async (answer: string, lines: string[]): Promise<Found> => {
    try {
      const res = await client.messages.create(answerCheckRequest(answer, lines) as Anthropic.MessageCreateParamsNonStreaming);
      record("coach", res.model, res.usage);
      return readFound(res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n"));
    } catch (error) {
      onError(failure(error));
      return null;
    }
  };
  return (answer, lines) => Promise.all([once(answer, lines), once(answer, lines)]);
}

/** The same check asked through the local bridge (local/coach-bridge.mjs, POST /find), where the coach runs on Claude
 *  Code and there is no key: for the second try, whose words the website judges with no call to the coach. The bridge
 *  asks it itself for the ending's claim. */
export const makeBridgeCheck = (url: string, onError: (why: string) => void = (why) => console.error(`The answer check failed (${why}).`)): AnswerCheck =>
  async (answer, lines) => {
    try {
      const res = await fetch(url.replace(/\/$/, "") + "/find", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ request: answerCheckRequest(ANSWER_SLOT, [LINES_SLOT]), answer, lines }) });
      if (!res.ok) throw new Error(String(res.status));
      return ((await res.json()) as { found: Found[] }).found;
    } catch (error) {
      onError(String((error as Error)?.message ?? error).slice(0, 300));
      return [null, null];
    }
  };
