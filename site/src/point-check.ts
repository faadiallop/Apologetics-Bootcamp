import Anthropic from "@anthropic-ai/sdk";
import type { Usage } from "./pricing";
import type { ChatMessage } from "./round";
import { ANSWER_SLOT, CLAIM_SLOT, LINES_SLOT, ROW_SLOT, readFit, readFound } from "./ending-parts.mjs";
import type { Asked, Fit } from "./ending-parts.mjs";

export { ANSWER_SLOT, CLAIM_SLOT, LINES_SLOT, ROW_SLOT };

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

const FIT_SYSTEM = "You read a few lines of a practice conversation and an answer a coach picked for the member's words in them, and say whether it is an answer to those words. Reply only as the question asks.";

// Whether the answer the coach hands over is one to the claim he quoted (src/ending-parts.mjs, judgeFit). It asks only
// that, never whether the answer is true or strong, which is the bank's and the owner's to say. A doubt counts for the
// coach's choice, since a good answer lost is a worse ending than a loose one.
//
// An answer from the bank was written for the claim its row's member makes (row), so there the two claims are compared.
// Asked only whether the answer takes up his words, the model reasoned most strays into a link: on its first cases (run
// 51502472445) it let 4 of 10 through, the fault of issue #522 among them, and turned away one good answer. An answer of
// the coach's own has no row, so there it is asked of the answer; that run turned away none of the six such answers.
// The claims alone are compared, so an answer that is not its own row's would pass; no kept ending has given one.
export function fitRequest(claim: string, answer: string, lines: string[], row = "") {
  const question = row
    ? `The coach's answer comes from a list of answers, where it was written for this claim of another member's: ${row}\n\n` +
      "Do the member's words make that same claim, so that the answer written for it answers him too? They do when the point is the same " +
      "in other words, or the same point taken further, or one of the points that claim makes and not only its conclusion. They do not when he makes a different point, though it is on the same subject or leads to the same " +
      "conclusion: \"that shop is too dear\" and \"that shop is too far away\" both say not to go there, and an answer about the price " +
      "is no answer about the distance. Judge the points as they are said, and do not look for a link between them. Do not judge whether the answer is true or strong. When you are unsure, say yes.\n\n" +
      "Write one line that says the member's point, and one line that says the point of the claim the answer was written for."
    : "Is the coach's answer an answer to the member's words? It is one when it takes up the claim or question in those words: it grants it, " +
      "denies it, gives a reason or a verse against it, or asks him about it, even if only in part. It is not one when it " +
      "answers a different claim, one he does not make in those words, so that he could fairly say, \"But that isn't what I said.\" " +
      "Being about the same subject is not enough. Do not judge whether the answer is true or strong. When you are " +
      "unsure, count it as an answer to his words.\n\n" +
      "Write one line that says what the member claims or asks in those words, and one line that says what claim the coach's answer " +
      "is given to.";
  return {
    model: POINT_CHECK_MODEL,
    max_tokens: 2048,
    output_config: { effort: "low" as const },
    system: FIT_SYSTEM,
    messages: [{
      role: "user" as const,
      content: `Where the member's words stand in the conversation:\n${lines.join("\n")}\n\nThe member's words: ${claim}\n\nThe coach's answer: ${answer}\n\n` +
        question + " Then write only \"Replies: yes\" or \"Replies: no\".",
    }],
  };
}

/** The two questions with their slots, as the site gives them to the local bridge: for an answer from a row, and for
 *  one of the coach's own. */
export const fitRequests = () => ({ row: fitRequest(CLAIM_SLOT, ANSWER_SLOT, [LINES_SLOT], ROW_SLOT), own: fitRequest(CLAIM_SLOT, ANSWER_SLOT, [LINES_SLOT]) });

/** Asks whether an answer is one to his quoted words, given the lines they stand in and the claim its row was written for
 *  ("" for one of the coach's own), twice at once: what each asking
 *  said, null when it could not say (judgeFit reads the two together). */
export type FitCheck = (claim: string, answer: string, lines: string[], row: string) => Promise<Fit>;

/** Looks for her lines that give an answer, in the conversation's lines, asked twice at once: for each asking, her
 *  lines as it copied them, [] when it found none, null when it could not say (outcomeOf reads the two together). */
export type AnswerCheck = (answer: string, lines: string[]) => Promise<Asked>;

/** Why a check failed, in a line: the API's status and message, never the key. */
export function failure(error: unknown): string {
  const e = error as { status?: number; message?: string };
  return `${e?.status ?? "no status"}: ${String(e?.message ?? error).slice(0, 300)}`;
}

type Request = ReturnType<typeof answerCheckRequest> | ReturnType<typeof fitRequest>;
type Record = (role: "coach", model: string, usage: Usage) => void;

/** A question asked of the API twice at once, each answer as read makes of it: null for one that failed, which is
 *  logged, since it would pass unseen. */
function twice<T>(apiKey: string, record: Record, onError: (why: string) => void, read: (text: string) => T | null) {
  const client = new Anthropic({ apiKey });
  const once = async (request: Request): Promise<T | null> => {
    try {
      const res = await client.messages.create(request as Anthropic.MessageCreateParamsNonStreaming);
      record("coach", res.model, res.usage);
      return read(res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n"));
    } catch (error) {
      onError(failure(error));
      return null;
    }
  };
  return (request: Request) => Promise.all([once(request), once(request)]);
}

/** A check through the API, or none without a key. A check that fails finds nothing out, so nothing is said of what
 *  she left out. */
export function makeAnswerCheck(
  apiKey: string | undefined,
  record: Record,
  onError: (why: string) => void = (why) => console.error(`The answer check failed (${why}).`),
): AnswerCheck | undefined {
  if (!(apiKey ?? "").trim()) return undefined;
  const ask = twice(apiKey!, record, onError, readFound);
  return (answer, lines) => ask(answerCheckRequest(answer, lines));
}

/** The fit check through the API, or none without a key. One that fails leaves the coach's answer as he gave it. */
export function makeFitCheck(
  apiKey: string | undefined,
  record: Record,
  onError: (why: string) => void = (why) => console.error(`The fit check failed (${why}).`),
): FitCheck | undefined {
  if (!(apiKey ?? "").trim()) return undefined;
  const ask = twice(apiKey!, record, onError, readFit);
  return (claim, answer, lines, row) => ask(fitRequest(claim, answer, lines, row));
}

/** The same check asked through the local bridge (local/coach-bridge.mjs, POST /find), where the coach runs on Claude
 *  Code and there is no key: for the second try, whose words the website judges with no call to the coach. The bridge
 *  asks it itself for the ending's claim. */
export const makeBridgeCheck = (url: string, onError: (why: string) => void = (why) => console.error(`The answer check failed (${why}).`)): AnswerCheck =>
  async (answer, lines) => {
    try {
      const res = await fetch(url.replace(/\/$/, "") + "/find", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ request: answerCheckRequest(ANSWER_SLOT, [LINES_SLOT]), answer, lines }) });
      if (!res.ok) throw new Error(String(res.status));
      return ((await res.json()) as { found: Asked }).found;
    } catch (error) {
      onError(String((error as Error)?.message ?? error).slice(0, 300));
      return [null, null];
    }
  };
