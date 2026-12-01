// Whether the trainee has finished speaking, judged from his words alone.
//
// The browser stops listening at his first short pause and hands over what he said. The page then
// asks here whether he has finished his thought: if he has, his answer is sent at once, instead of
// after the two seconds of quiet the page otherwise waits for (MORE_MS in public/index.html).
// A wrong "finished" sends half an answer, so the prompt leans to "not finished" when in doubt:
// that costs only the wait the page had before.

export const ENDING_PROMPT = `You judge one thing in a spoken conversation: has the speaker finished what he meant to say, or has he only paused for breath partway?

You are given what the other person last said to him (it may be missing), and his words so far, as a speech recogniser heard them. There is no punctuation, and some words may be misheard.

He has not finished when his words stop partway through a sentence or a thought: on a word such as "and", "but", "because", "so", "the", "that", "if", "of", "to"; mid-phrase; in the middle of a list he has started ("first...", "two things"); or when he has begun to answer a question but not yet answered it.

He has finished when his words make a whole answer or a whole thought, even a short one ("yes", "I'm not sure", "go on"), or a whole question.

When it could be either, answer that he has not finished.`;

/** The verdict's shape, held by the API (structured output). */
export const ENDING_SCHEMA = {
  type: "object",
  properties: { finished: { type: "boolean" } },
  required: ["finished"],
  additionalProperties: false,
} as const;

/** What the trainee's words and the coach's last line are cut to, so a long turn costs no more than a short one. */
export const MAX_HEARD = 1500;
export const MAX_ASKED = 600;

export function endingMessage(heard: string, asked: string | null): string {
  // The end of what was said matters most, so a line that is too long keeps its end.
  const tail = (s: string, n: number) => (s.length > n ? "…" + s.slice(-n) : s);
  const before = asked?.trim() ? tail(asked.trim(), MAX_ASKED) : "(nothing: he speaks first)";
  return `What was last said to him:\n${before}\n\nHis words so far:\n${tail(heard.trim(), MAX_HEARD)}`;
}

/**
 * The verdict from the model's answer: true (finished), false (not finished), or null when the
 * answer cannot be read or was cut off. The page treats null as no verdict and waits as before.
 */
export function readEnding(stopReason: string | null | undefined, text: string): boolean | null {
  if (stopReason !== "end_turn") return null;
  try {
    const body = JSON.parse(text) as { finished?: unknown };
    return typeof body.finished === "boolean" ? body.finished : null;
  } catch {
    return null;
  }
}
