import Anthropic from "@anthropic-ai/sdk";
import { LAST_REPLY, calledTimeOut, coachsTalk, membersTalk, note } from "./engine";
import type { CoachReply, Models, Say } from "./engine";
import { coachSystem, practiceSystem } from "./materials";
import type { More, Part } from "./materials";
import { DRILLS, LEFT_PART_WAY, SAVE_SCHEMAS, SAVE_TOOLS, combineSaves, forTheTool, saveFrom } from "./card";
import type { GroupId, SaveTool } from "./card";
import { GATHERED_FOR_PRACTICE, PRACTICE_TOPICS, bankClaims, ownMaterial, practiceMembers } from "./practice";
import type { Mode } from "./sittings";
import { coachFor } from "./coach";
import { isHaiku } from "./coach-name.mjs";
import type { Coach } from "./coach";
import type { Usage } from "./pricing";
import type { ChatMessage } from "./round";
import { toolMarkupFilter } from "./markup";
import { ANSWER_SLOT, LINES_SLOT, answerCheckRequest, conversationLines, fitRequests, traineeLines } from "./point-check";
import type { AnswerCheck, FitCheck } from "./point-check";
import { CLAIM_REPLIES, STALLED_MOMENT, END_REPLIES, answerReply, backReply, endFrom, claimNow, hintedWords, hintsIn, judgeAnswer, judgeClaim, judgeEnd, judgeFit, leadUp, newEnding, outcomeOf, partsFromHim, rowClaim, takesLeave } from "./ending-parts.mjs";
import type { Asked, Outcome, Prepared, Ready } from "./ending-parts.mjs";
import { coachingToSay, heldWords, memberSays, openingToSay, secondTryOf, triedWords } from "./ending";
import { memberName } from "./member-name";
import type { Ended } from "./ending";
import type { Claim } from "./ending-parts.mjs";
import type { OwnKept } from "./own-answers";

/** requests: what each request used, where one call made several (the local bridge); usage is their sum. */
export type Record = (role: "coach", model: string, usage: Usage, requests?: Usage[]) => void;

const ENDINGS: { [how: string]: string } = {
  "goal met": "the round's goal was met, and the member left",
  "turns ran out": "the round reached the turns the skill gives it under \"How long a round runs\" without its goal met, and the member left",
  "crossed to Christ early": "he turned to Christ before the round's goal was met, and the round ended there",
  "he left the steamroller": "in the steamroller drill, he left at the third interruption",
  "he stopped it": "he asked to stop the conversation before it ended",
  other: "none of the others",
};
const HOW_IT_ENDED =
  "How the conversation ended: " + Object.entries(ENDINGS).map(([how, meaning]) => `"${how}": ${meaning}`).join("; ") + ".";

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "start_round",
    description:
      "Tell the website that a practice conversation is beginning. Call it once, in the turn where you give the setup and the member's first line, after you have said them, " +
      "and never again while that conversation goes on. " +
      "It changes nothing he hears and nothing about who speaks: you still say the setup and play the member yourself, as the skill directs.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        drill: {
          enum: [...DRILLS],
          description: "What the round drills: the tactic's id, full_conversation for a full conversation, or bridge for crossing to Christ.",
        },
        member: {
          enum: [1, 2, 3, null],
          description:
            "For a full conversation in the last stage: which of his group's first three personas you play in it, 1, 2 or 3. " +
            "Play the member in hand, the first he has not passed, as that persona is written; the website credits a pass only to the member in hand. null for every other round.",
        },
      },
      required: ["drill", "member"],
      additionalProperties: false,
    },
  },
  {
    name: "end_round",
    description:
      "Tell the website that the practice conversation is over. Call it in the turn where you step out to coach the round, or where he stops it, after you have said all he is to hear. " +
      "Do not call it for a time-out with a hint: the round goes on after a hint. It changes nothing he hears.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { how: { type: "string", enum: Object.keys(ENDINGS), description: HOW_IT_ENDED } },
      required: ["how"],
      additionalProperties: false,
    },
  },
  ...(
    [
      [
        "save_card",
        "Save the written card for this session to his training log, as the skill describes it, replacing this session's earlier one. " +
          "Call it whenever the card's words change.",
      ],
      [
        "save_progress",
        "Save where he stands, for the website's progress screens: his stage, where he is, what is next, his hard tactics, and the tactics and lessons whose entries changed. " +
          "Call it whenever any of these changes: after each lesson's check, after a round, and when he starts a group (the first save of a group must call it).",
      ],
      ["save_round", "Save the round you are coaching, for the website's round screen: its scores and counts, his on-topic score, the passages to review, and new objections met in it. Call it in the turn you coach a round."],
      ["save_milestones", "Save his milestones, for the website's milestone screen: the three members, the days he reached each milestone, rapid-fire, real conversations, coaching and turn to Christ. Call it whenever any of these changes."],
    ] as [SaveTool, string][]
  ).map(([name, what]) => ({
    name,
    description: what + " Call it after you have said all he is to hear in this turn, since he hears nothing while it is written.",
    // The API compiles every strict tool of a request into one grammar, and with all three field tools
    // strict it was refused as too large (Dec 9, 2026; any two compiled). The milestones change least,
    // so theirs is the one left loose: the site checks every save against the whole schema anyway
    // (card.ts), and a save that fails is not kept and the coach is told to send it again.
    strict: name !== "save_milestones",
    input_schema: forTheTool(SAVE_SCHEMAS[name]) as Anthropic.Tool["input_schema"],
  })),
];

export function practiceTools(groupId: GroupId): Anthropic.Tool[] {
  return [
    {
      name: "start_practice",
      description:
        "Tell the website that the practice conversation is beginning. Call it once, in your first turn, after you have set the scene and given the member's first line. " +
        "It changes nothing they hear.",
      strict: true,
      input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    },
    {
      name: "answer_last_words",
      description:
        "Hand the website the member's answer to their last words, FIRST in the turn the conversation ends, and alone: the website asks for check_point once it has it. " +
        "The website says it at once, in his marks, with his goodbye. Say nothing yourself in that turn.",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          reply: {
            type: "string",
            description: "His answer to the point they made in their last words, in one sentence, whether or not it was a question. Leave it empty only if their last words were only a goodbye. " +
              "The website says his goodbye itself, so give no thanks, no goodbye and no reason for leaving, and name nothing in the scene.",
          },
        },
        required: ["reply"],
        additionalProperties: false,
      },
    },
    {
      name: "check_point",
      description:
        "Hand the website how the talk went, in the turn the conversation ends, after answer_last_words and before end_practice: the one moment that stalled, with the response bank's answer to it, " +
        "and, where one moved him, the line of theirs that did. " + STALLED_MOMENT + " " +
        "Say nothing yourself in that turn. The website looks in their lines for that answer, and tells them they left it out only if it is in none and at least two of their turns came after the moment; " +
        "a pair of lines that is not theirs and his, or a row it cannot find your words in, it asks for once more, and then leaves out. " +
        "Where no row answers the moment, give row 0 and an answer of your own in own_answer, from the bank's nearest rows and from Scripture first, and name what it rests on in rests_on; " +
        "give a verse only by its reference, since the website says its words itself. An answer that rests on nothing, or on what is not there, it asks for once more, and then leaves out.",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          moved: { type: "string", description: "One line of theirs that moved him: after it he gave ground, softened, asked a real question or granted a point. Copied exactly as they said it, never the words of a hint. Empty when no line moved him." },
          moved_then: { type: "string", description: "His words straight after that line, copied exactly from the very next line of his, which show what it did. Empty when moved is empty." },
          claim: {
            type: "string",
            description: "The moment that stalled: a claim he made for his side, or a question, not an answer to it, copied word for word from the line of his where it stalled, " +
              "at least six words in a row as he said them. Never words of theirs, and never words joined from two of his lines.",
          },
          row: { type: "integer", description: "The number of the row of the group's response bank that answers that moment: a row whose member's words make that same claim, never a row on another point of his, nor one whose answer tells them to give an argument without giving it. 0 when no row answers it." },
          row_says: { type: "string", description: "What the member says in that row, the bank's first cell, copied word for word: at least six words in a row, or all of it when it is shorter. Those words make the claim you quoted; if they make another point of his, choose the row whose words make it, or another moment that a row makes." },
          next_words: { type: "string", description: "A few of their next words to him after that moment, copied exactly as they said them from their first turn after it. Empty when they said none." },
          answer: { type: "string", description: "That row's answer, in one or two plain spoken sentences to them, adding nothing to the row. Do not say whether they gave it. Empty when no row answers the moment and you give your own in own_answer." },
          own_answer: { type: "string", description: "When no row of the bank answers the moment, your own answer to it from the bank's nearest rows and from Scripture first, and from their answers only where it fits, in one or two plain spoken sentences to them. It meets the very point he made, and each verse it rests on, read where it stands, bears on that point. Say whose words a verse is: one from a letter of Paul's is Paul's, not from one of the four Gospels. Use no quotation marks and write no chapter and verse: name each verse in rests_on, and the website says its words. Empty when a row answers it." },
          rests_on: { type: "string", description: "What your own answer rests on, at least one, one to a line: a row of the response bank as \"row 12\", a row of their answers as \"their answers\" and the words of its first cell copied exactly, a verse by its reference with the full book name as the group's materials give it, such as \"Isaiah 53:5\" or \"1 Corinthians 15:3\". A verse must be one the materials cite; the website says its words from the Berean Standard Bible's text in its list. Empty when a row answers the moment." },
          try_saying: { type: "string", description: "Better words they could say to him next time, as a line they could say." },
        },
        required: ["moved", "moved_then", "claim", "row", "row_says", "next_words", "answer", "own_answer", "rests_on", "try_saying"],
        additionalProperties: false,
      },
    },
    {
      name: "end_practice",
      description:
        "Hand the website the parts of the ending, after check_point has been answered. The website checks them and says the whole ending itself: " +
        "his goodbye and then the coaching. Say nothing yourself in that turn.",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          worked: { type: "string", description: "One line of theirs that worked, a sentence or two, copied exactly as they said it in one of their lines, never the words of a hint." },
          next_topic: {
            type: "string",
            enum: PRACTICE_TOPICS[groupId].map((t) => t.id),
            description: "The next practice's topic, by its id, one of the group's topics: " + PRACTICE_TOPICS[groupId].map((t) => `${t.id} (${t.name})`).join(", ") + ".",
          },
          next_member: { type: "string", enum: practiceMembers(groupId), description: "The next practice's kind of member: one of the group's personas, by name." },
        },
        required: ["worked", "next_topic", "next_member"],
        additionalProperties: false,
      },
    },
  ];
}

export const CARD_AND_THINKING_ROOM_TOKENS = 16000;

const cachedForAnHour = (text: string): Anthropic.TextBlockParam => ({ type: "text", text, cache_control: { type: "ephemeral", ttl: "1h" } });

/** more: the rows of the group's second file that this practice is given (src/practice.ts, moreFor). */
export function coachRequest(groupId: string, mode: Mode = "training", part: Part = "member", coach: Coach = coachFor(mode), more?: More) {
  const blocks: string[] = mode === "practice" ? practiceSystem(groupId, part, more) : coachSystem(groupId, isHaiku(coach) ? GATHERED_FOR_PRACTICE[groupId as GroupId] : undefined);
  if (coach.helps) blocks[0] += "\n\nThe rules in this system prompt hold for the whole conversation.";
  return {
    model: coach.model,
    max_tokens: CARD_AND_THINKING_ROOM_TOKENS,
    output_config: { effort: coach.effort },
    thinking: { type: coach.thinking ? ("adaptive" as const) : ("disabled" as const) },
    // With the cache on the conversation (makeModels), the last three make four, the most the API takes. The first of the
    // coach's four needs no mark of its own: the second's cache holds it too.
    system: blocks.map((text, i): Anthropic.TextBlockParam => (i < blocks.length - 3 ? { type: "text", text } : cachedForAnHour(text))),
    tools: mode === "practice" ? practiceTools(groupId as GroupId) : TOOLS,
  };
}

/** The tools that hand the website the parts of a practice's ending. */
export const ENDING_TOOLS = ["answer_last_words", "check_point", "end_practice"];

/** Whether to give the coach his tools' results and ask him again: after a tool call with nothing said, and after a
 *  part of the ending (check_point, or an end that went back), since the ending waits on the next part. */
export function askAgain(stop: string | null, toolCalls: number, content: Anthropic.ContentBlock[]): boolean {
  if (stop !== "tool_use" || toolCalls === 0) return false;
  if (content.some((b) => b.type === "tool_use" && ENDING_TOOLS.includes(b.name))) return true;
  return !content.some((b) => b.type === "text" && b.text.trim() !== "");
}

/** The site's note when a tool came before any word of his: nothing was heard, so he says the whole reply now, from its
 *  start, beginning with his answer to the trainee's last words, which it quotes. A static "Say now what he is to hear"
 *  let him go on from where he had meant to be: in the release run of Dec 22, 2026 (51202183594), the coach saved
 *  before speaking, then said only "Whenever you're ready, give me those three", leaving the trainee's question
 *  unanswered and the three never set up. */
export const unheard = (then: string, last = "") =>
  note(`he has heard nothing from you in this turn, because the tool was called before you spoke. ${then}` +
    (last ? ` Start from the beginning of your reply, with your answer to his last words: "${last.replace(/"/g, "'")}"` : ""));

/** The website's answers to the parts of the ending (src/ending-parts.mjs judges them). */
export const CHECKED = {
  taken: "Noted." + note("now call end_practice with the parts of the ending. Say nothing yourself: the website says the ending."),
  notHis: "Those words are not in one line of his." + note("copy one claim of his word for word from one of his lines, at least six words in a row, and call check_point again with it. Say nothing yourself."),
  notTheirs: "One of the pairs of lines is not theirs and his, side by side." + note("copy moved word for word from one of their lines, and moved_then from the very next line of his after it; copy next_words word for word from their first turn after the claim, with none of his lines between. Or leave moved and moved_then empty, or next_words empty. Then call check_point again with the same claim, row and answer. Say nothing yourself."),
  saidBefore: "Those words to try say again what they or your hint already said." + note("call check_point again with the same claim, row and answer, and try_saying as new words they could say next. Say nothing yourself."),
  notThatRow: "Those words are not what the member says in that row." + note("find the row whose member's words make the claim you quoted, or choose another claim of his that a row makes, and call check_point again with the claim, that row, its member's words copied word for word, its answer and words to try. Say nothing yourself."),
  notSaid: "Those words tell them he said what he never said." + note("call check_point again with the same claim and row, and an answer and words to try that give the row's words only as the bank's, never as something he said. Say nothing yourself."),
  noBasis: "That answer names nothing it rests on, or a row that is not there." + note("call check_point again with the same moment and own_answer, and in rests_on the bank rows, rows of their answers and verses it rests on, each one there; or choose another moment of his that a row of the bank answers. Say nothing yourself."),
  noVerse: "A verse you named is not in the list of verses." + note("call check_point again with the same moment, and in rests_on only references that are in the group's materials, written with the full book name, as in the list: for example Isaiah 53:5. Say nothing yourself."),
  ownWords: "That answer holds quotation marks or a chapter and verse." + note("call check_point again with the same moment, and own_answer and try_saying in plain words: no quotation marks in either, and no chapter and verse that is not in rests_on, since the website says each verse's words itself. Say nothing yourself."),
  anotherClaims: "That answer is to another claim, not to the words you quoted." + note("choose again, and call check_point. If a row's member makes the claim in those words, and its answer does not just tell them to give an argument, give that row, its member's words copied word for word, and its answer. If no row does, give row 0, an own_answer to those very words, and what it rests on in rests_on. Or quote instead the line of his that your answer does take up. With a new answer give new words to try that go with it. Say nothing yourself."),
  noRow: "That row is not in the group's response bank." + note("call check_point again with the same claim and the number of the row that answers it, that row's member's words copied word for word, and its answer; if no row answers it, choose another claim of his that a row answers. Say nothing yourself."),
  noClaim: "That claim can't be used either, so the coaching goes on without one." + note("now call end_practice with the parts of the ending. Say nothing yourself: the website says the ending."),
  answerFirst: "Not yet." + note("call answer_last_words first, alone, with his answer to the point they made in their last words, in one sentence. Say nothing yourself: the website asks for the rest once it has it."),
  early: "Not yet." + note("call check_point first, with one claim of his, and then end_practice. Say nothing yourself."),
  notHisToSay: "His answer to their last words holds a thanks, a goodbye, a reason for leaving, his name or a thing from the scene." +
    note("call answer_last_words again, with reply only his answer to the point they made, in one sentence; the website says his goodbye. Say nothing yourself."),
  noAnswer: "That is no answer to their last words." + note("call answer_last_words again, with reply his answer to the point they made in their last words, in one sentence, whether or not it was a question. Say nothing yourself."),
  noAnswerYet: "His answer to their last words has not been handed over." + note("call answer_last_words with his answer to the point they made in their last words, in one sentence, then call end_practice again. Say nothing yourself."),
  answered: "Noted." + note("now call check_point with one claim of his. Say nothing yourself: the website has said his answer and his goodbye."),
  notHers: "That line is not one of theirs word for word." + note("call end_practice again, with worked copied exactly from one of their lines. Say nothing yourself."),
  hints: "That line holds the words of your own hint." + note("call end_practice again, with worked copied exactly from another turn of theirs. Say nothing yourself."),
  ended: "Noted. The website says the ending now.",
};

/** Told to the coach with last words that only part from him: the website has already said the member's goodbye. */
export const GOODBYE_SAID = note("they have said goodbye, and the website has said his goodbye, so the conversation is over and answer_last_words is not needed. Call check_point now with one claim of his, and then end_practice. Say nothing yourself.");

/** The same once the website has said his answer to her last words, which is his last line. */
export const answerSaid = (reply: string) =>
  note(`the website has said ${reply ? `his answer to their last words, "${reply.replace(/["[\]]/g, "'")}", and ` : ""}his goodbye, so the conversation is over and answer_last_words is not needed. Call check_point now with one claim of his, and then end_practice. Say nothing yourself.`);

const COACH_IT_NOW = "The website says his goodbye, so answer_last_words is not needed. Call check_point now with one claim of his, and then end_practice. Say nothing yourself.";
/** Asked of the coach once the member has taken his leave, before she answers him, so that the coaching is ready by her
 *  goodbye (src/prepared.ts). */
export const HE_LEAVES = note(`he has taken his leave, so the conversation is at its end. ${COACH_IT_NOW}`).trim();
/** The same where he has not taken his leave, but the talk is so near its end that her next words may well close it. */
export const NEAR_ITS_END = note(`the conversation is near its end, and their next words may close it, so coach it as it stands. ${COACH_IT_NOW}`).trim();

/** After a training round he coached and saved nothing of: in run 52613491021 he ended the round, marked the next one's
 *  start and stopped, and the one coached round the live site then held was on no card either. He is asked in the same
 *  turn, since a trainee may leave after it. */
/** The longest the turn stays open for it, as nothing of the turn is kept until then. An estimate, not measured. */
const SAVE_WITHIN_MS = 45_000;
export const SAVE_THE_ROUND = note("the practice conversation you just ended is not on his card, because you did not save it with save_round in that turn. If you have coached it, save it now as you coached it: save_round, save_card and save_progress, all in this one reply. " +
  "If its coaching is still to come, as when you first asked him what he saw in it, save nothing yet. He hears nothing of this, and what you said stands: call no other tool, and add no coaching.").trim();

/** Which of her words were the coach's own hint, told him before he names a line that worked. */
export const hintNote = (words: string[]) =>
  words.length ? note(`these words of theirs were your own hint, so none of them is the line that worked: ${words.map((w) => `"${w.replace(/"/g, "'")}"`).join(" ")}`) : "";

export interface CoachResponse {
  model: string;
  usage: Usage;
  requests?: Usage[];
  stop_reason: string | null;
  content: Anthropic.ContentBlock[];
  /** From the local bridge, which answers the ending's tools within its run: the ending it took, and what the search
   *  found. */
  ended?: Ended;
  found?: Asked;
}

/** The parts of an ending as they were taken. */
type Taken = { claim: Claim | null; end: Ended["end"] };

/** part: whom a practice's call is for, and so what it is given; none in the training. The rest is for the local bridge,
 *  which answers the ending's tools within the call. answered: his answer to their last words was taken; closing: so were
 *  the claim and the end, and the search still runs. aside: the coach is asked before their last words. answer: his answer
 *  to them, when it was taken before this call. signal: ends a call that the turn is not to wait long for. */
export type Within = { signal?: AbortSignal; part?: Part; answered: (reply: string) => void; closing: (taken: Taken) => void; aside: boolean; answer: string | null };
export type CallCoach = (messages: Anthropic.MessageParam[], onText: (delta: string) => void, replies: ReturnType<typeof toolReplies>, within: Within) => Promise<CoachResponse>;

const offered = (request: ReturnType<typeof coachRequest>) => new Set(request.tools.map((t) => t.name));

export function makeModels(apiKey: string, groupId: string, record: Record, mode: Mode = "training", findAnswer?: AnswerCheck, fits?: FitCheck, wanted: () => boolean = () => true, coach: Coach = coachFor(mode), more?: More): Models {
  const client = new Anthropic({ apiKey });
  const request = coachRequest(groupId, mode, "member", coach, more), coaching = coachRequest(groupId, mode, "coach", coach, more);
  const models = coachWith(record, offered(request), practiceGroup(groupId, mode), async (messages, onText, _replies, { part, signal }) => {
    // A reply that has been thrown away asks him for nothing further.
    if (!wanted()) throw new Error("The reply was thrown away.");
    const stream = client.messages.stream({
      ...(part === "coach" ? coaching : request),
      // The conversation so far is cached as well, for five minutes, up to its last message, so each
      // turn pays full price only for what is new. (A one-hour entry must come before a five-minute one.)
      cache_control: { type: "ephemeral" },
      messages,
    }, signal && { signal, maxRetries: 0 });
    stream.on("text", onText);
    return stream.finalMessage();
  }, findAnswer, false, fits);
  models.helps = coach.helps;
  if (mode !== "practice") return models;
  // No answer is asked for: the API reads the request, keeps its system blocks in the cache, and stops.
  const warm = async () => {
    const res = await client.messages.create({ ...coaching, max_tokens: 0, messages: [{ role: "user", content: "Ready." }] });
    record("coach", res.model, res.usage);
  };
  return { ...models, warm };
}

/** The site's answers to the tools that change nothing he hears, for a turn whose trainee last said `last`; underWay
 *  says whether a practice conversation was already running when that turn began. A training round's start is answered
 *  for both cases, since there the coach may forget to mark a round's opening, or its end. */
export const toolReplies = (last = "", underWay = false) => {
  const saved = "Saved." + unheard("Say now, in full, all he is to hear in this turn, and nothing about the card.", last);
  return {
    start_round: "Noted." + unheard(
      "If you are beginning a practice conversation, give its setup and the member's first line now, in full. " +
        "If you have already said them for the one you are in, do not say them again: take your turn in it now, in full, and do what any site note with his last words asks.", last),
    end_round: "Noted." + unheard("Close the conversation and coach it now, in full.", last),
    save_card: saved,
    save_progress: saved,
    save_round: saved,
    save_milestones: saved,
    start_practice: "Noted." + unheard(underWay
      ? "The practice conversation is already under way, and its scene and first line have been said: do not say them again. Take your turn in it now, in full, and do what any site note with his last words asks."
      : "Set the scene and give the member's first line now, in full.", last),
  };
};

/** What the trainee said last, as one line, without the site's notes. */
const lastWords = (history: { role: string; content: string }[]) =>
  traineeLines(history.filter((m) => m.role === "user").slice(-1) as ChatMessage[]).join(" ").replace(/\s+/g, " ").trim();

/** The coach through the local bridge (local/coach-bridge.mjs), which runs it in Claude Code and answers the
 *  ending's tools itself, within the run. findAnswer is asked only for a coaching made ready (src/prepared.ts). */
export function makeBridgeModels(url: string, sessionId: string, groupId: string, record: Record, mode: Mode = "training", findAnswer?: AnswerCheck, coach: Coach = coachFor(mode),
  ready: (startedMs: number) => void = () => {}, more?: More): Models {
  const request = coachRequest(groupId, mode, "member", coach, more), coaching = coachRequest(groupId, mode, "coach", coach, more);
  const { model, tools } = request;
  const models = coachWith(record, offered(request), practiceGroup(groupId, mode), async (messages, onText, replies, { part, answered, closing, aside, answer, signal }) => {
    const checkLines = conversationLines(messages.map((m) => ({
      role: m.role === "user" ? "user" : "assistant", content: typeof m.content === "string" ? m.content : "" })));
    const res = await fetch(url.replace(/\/$/, "") + "/coach", {
      method: "POST",
      signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        session: sessionId, model, effort: coach.effort, thinking: coach.thinking, system: (part === "coach" ? coaching : request).system.map((s) => s.text), tools,
        replies, checked: CHECKED,
        // The bridge judges the ending's parts and runs the check itself, within the run: this request, with the
        // answer and the conversation put in their places, the conversation's lines, and the bank's row numbers.
        check: mode === "practice" ? answerCheckRequest(ANSWER_SLOT, [LINES_SLOT]) : null,
        fit: mode === "practice" ? fitRequests() : null,
        checkLines: mode === "practice" ? checkLines : null,
        rows: practiceGroup(groupId, mode) ? bankClaims(groupId as GroupId) : [],
        own: practiceGroup(groupId, mode) ? ownMaterial(groupId as GroupId) : {},
        member: mode === "practice" ? memberName(String(messages.find((m) => m.role === "assistant")?.content ?? "")) ?? "" : "",
        scene: mode === "practice" ? sceneOf(String(messages.find((m) => m.role === "assistant")?.content ?? "")) : "",
        messages, aside, part, answer,
      }),
    }).catch((error: unknown) => {
      throw new Error(`The local coach bridge at ${url} could not be reached (${String(error)}). Start it with "npm run local".`);
    });
    if (!res.ok || !res.body) throw new Error(`The local coach bridge answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let held = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      held += value;
      let at: number;
      while ((at = held.indexOf("\n")) >= 0) {
        const line = held.slice(0, at).trim();
        held = held.slice(at + 1);
        if (!line) continue;
        const m = JSON.parse(line) as { ready?: number; text?: string; answered?: string; closing?: Taken; done?: CoachResponse; error?: string };
        if (m.error) throw new Error("The local coach failed: " + m.error);
        if (typeof m.ready === "number") ready(m.ready);
        if (typeof m.answered === "string") answered(m.answered);
        if (m.closing) closing(m.closing);
        if (typeof m.text === "string") onText(m.text);
        if (m.done) return m.done;
      }
    }
    throw new Error("The local coach bridge closed before the coach finished.");
  }, findAnswer, true);
  models.helps = coach.helps;
  return models;
}

/** An answer of his own as it is kept for the owner (src/own-answers.ts): what it rests on, one to a line. */
const ownKept = (claim: Claim): OwnKept => ({
  member_line: claim.quote,
  answer: claim.answer,
  try_saying: claim.trySaying,
  rests_on: [...(claim.rests?.rows ?? []).map((r) => `row ${r}`), ...(claim.rests?.theirs ?? []).map((t) => `their answers: ${t}`), ...(claim.verses ?? []).map((v) => v.ref)].join("\n"),
});

/** The words that set the scene: the site's first reply in a practice, outside the member's marks. */
const sceneOf = (opening: string) => opening.replace(/<member>[\s\S]*?(?:<\/member>|$)/g, " ").trim();

const practiceGroup = (groupId: string, mode: Mode): GroupId | undefined =>
  mode === "practice" && groupId in PRACTICE_TOPICS ? (groupId as GroupId) : undefined;

/** The first of two searches to say something of her lines, or [] when neither does. */
const firstToFind = (searches: Promise<Asked | null>[]) => new Promise<Asked>((give) => {
  void Promise.allSettled(searches.map((s) => s.then((asked) => { if (asked?.some(Boolean)) give(asked); }))).then(() => give([]));
});

/** The coach's turn: what he says, passed on to say, and his tools' calls carried out, asking him again while a tool
 *  waits on his next call. findAnswer looks for her lines that give an answer; within: the tools were answered within the call (the local
 *  bridge), so the ending comes from the call's own ended. */
export function coachWith(record: Record, tools: Set<string>, group: GroupId | undefined, call: CallCoach, findAnswer?: AnswerCheck, within = false, fits?: FitCheck): Models {
  type Asking = { say?: Say; underWay?: boolean; canTry?: () => boolean; ready?: Ready; heard?: string; leaving?: (coaching: Prepared) => void };
  // Every asking begun, for a turn that ends before all of them are back (Models, settled).
  const begun: Promise<unknown>[] = [];
  const coach = {
    /** One turn of the coach's. leaving: the member has taken his leave and the trainee has not answered yet, so nothing
     *  is said, and it is told of the coaching (Models, prepare). */
    async turn(history: ChatMessage[], { say = () => {}, underWay = false, canTry = () => false, ready, heard, leaving }: Asking): Promise<CoachReply> {
      const reply: CoachReply = { text: "" };
      const said: string[] = [];
      const lines = group ? conversationLines(history) : [];
      const opening = history.find((m) => m.role === "assistant")?.content ?? "";
      const ending = newEnding(memberName(opening) ?? "", sceneOf(opening), group ? bankClaims(group) : [], hintsIn(history), group ? ownMaterial(group) : {});
      let found: Promise<Asked> = Promise.resolve([]);
      const search = (claim: Claim): Promise<Asked> => {
        const asked = claim.answer && !claim.own && findAnswer ? findAnswer(claim.answer, lines) : Promise.resolve([]);
        begun.push(asked);
        return asked;
      };
      // His answer and goodbye, said as soon as his answer is taken, before the coaching; and whether any part of the
      // ending was handed over, so that the ending is said though the coach never ends it.
      let member = "";
      let touched = false;
      const sayMember = (answer: string) => {
        if (member) return;
        touched = true;
        member = memberSays(answer);
        if (said.length) say("\n\n");
        // The space lets the filters after this pass on his last sentence now, and not with the coaching.
        say(member + " ");
        said.push(member);
      };

      // The coaching goes by the first parts taken, and its first words are said at once, while the search for the answer
      // still runs.
      let taken: (Taken & { found: Promise<Asked>; outcome?: Outcome | null }) | undefined;
      let opened = "";
      let settle = () => {};
      const isTaken = new Promise<void>((resolve) => (settle = resolve));
      const take = (parts: NonNullable<typeof taken>) => {
        // It is waited for at the end of the turn, if these are the parts it goes by: one that fails before then is no failure.
        parts.found.catch(() => {});
        if (taken || !group) return;
        const { claim } = parts;
        // Made before her last words, an answer of his would be no answer to them.
        const end = leaving ? { ...parts.end, reply_to_them: "" } : parts.end;
        taken = { ...parts, end };
        settle();
        leaving?.({ claim, end, found: null });
        sayMember(end.reply_to_them ?? "");
        if (said[said.length - 1] !== member) {
          say("\n\n");
          said.push("");
        }
        opened = claim ? openingToSay(group, claim, end) : "";
        if (opened) say(opened + " ");
      };

      // Once his goodbye is said only the coaching is left. What was made of it when he took his leave is taken if it is
      // there; if not, the coach is asked now as ever, and the first of the two to have the parts is said. So a coaching
      // that is late, or never comes, holds up nothing.
      let over = false;
      let coming: Promise<void> = Promise.resolve();
      const takeReady = (made: Prepared | null) => {
        if (!made || taken) return;
        const claim = made.claim && claimNow(made.claim, lines, ending.hints);
        // What was found before her last words does not show that she left the answer out, when they say more than goodbye.
        const stands = (asked: Asked | null | undefined) => (claim && asked && (parted || outcomeOf(asked, claim.turnsAfter) !== "left") ? asked : null);
        const known = !claim || !claim.answer || claim.own ? [] : stands(made.found);
        take({ claim, end: made.end, found: known || !claim ? Promise.resolve(known ?? [])
          : firstToFind([search(claim), ready!((m) => over || Boolean(m?.found)).then((m) => stands(m?.found))]) });
      };
      let parting: Promise<void> | undefined;
      const takesHisLeave = (answer: string) => (parting ??= (async () => {
        sayMember(answer);
        if (!ready) return;
        takeReady(await ready(() => true));
        if (!taken) coming = ready((m) => over || Boolean(m || taken)).then(takeReady);
      })());
      const takeHis = async (parts: NonNullable<typeof taken>) => {
        await takesHisLeave(parts.end.reply_to_them ?? "");
        take(parts);
      };

      const replies = toolReplies(heard ?? lastWords(history), underWay);
      // Her goodbye needs no answer of his, and his goodbye is the website's own words, so it is said before the coach is
      // asked anything: waiting for him took from 1.3 to 10.7 seconds.
      const parted = Boolean(group) && (Boolean(leaving) || partsFromHim(lines, ending.member));
      const hinted = hintNote(hintedWords(lines, ending.hints));
      // The replies are given to the coach alone. So a turn is the member's until his answer to her last words is taken,
      // unless the site knows before it asks that the coach is to speak: at a time-out, at her goodbye and at his leave.
      let part: Part | undefined = !group ? undefined : parted || history.slice(-1).some(calledTimeOut) ? "coach" : "member";
      let messages: Anthropic.MessageParam[] = part === "member" ? membersTalk(history) : part === "coach" ? coachsTalk(history) : [...history];
      const askForTheRest = (then: string) => {
        const talk = coachsTalk(history), newest = talk[talk.length - 1];
        messages = leaving ? [...talk, { role: "user", content: (takesLeave(lines) ? HE_LEAVES : NEAR_ITS_END) + hinted }]
          : newest?.role === "user" ? [...talk.slice(0, -1), { role: "user", content: newest.content + then + hinted }] : talk;
        part = "coach";
      };
      if (parted) {
        askForTheRest(GOODBYE_SAID);
        ending.answer = { reply: "" };
        await takesHisLeave("");
      }

      let refused = false;
      // How the training round that this turn coached ended, though the coach then marks the next one's start.
      let coached: string | undefined;
      const roundSaved = () => Boolean(reply.save?.fields.last_round);
      const saveTheRound = async () => {
        // The space lets the filters after this pass on his last sentence now, and not once the card is saved.
        say(" ");
        const asked: Anthropic.MessageParam[] = [...history, { role: "assistant", content: said.join("\n\n").trim() }, { role: "user", content: SAVE_THE_ROUND }];
        const res = await call(asked, () => {}, replies, { answer: null, answered: () => {}, closing: () => {}, aside: false, signal: AbortSignal.timeout(SAVE_WITHIN_MS) });
        record("coach", res.model, res.usage, res.requests);
        if (res.stop_reason === "max_tokens") reply.cardCutOff = true;
        else for (const block of res.content) if (block.type === "tool_use") keepSave(block);
      };
      const keepSave = (block: Anthropic.ToolUseBlock): boolean => {
        if (!(SAVE_TOOLS as string[]).includes(block.name)) return false;
        const save = saveFrom(block.name as SaveTool, (block.input ?? {}) as { [key: string]: unknown });
        if (save) reply.save = reply.save ? combineSaves(reply.save, save) : save;
        return Boolean(save);
      };
      const askCoach = async () => {
        // The steps the member's answer to her last words took, and how often the ending went back to him for it.
        let hisSteps = 0, back = 0;
        // One more where his answer went back as another claim's (judgeFit), so that the end still has its step.
        for (let step = 0; step < 6 + Number(ending.fitBack) + hisSteps; step++) {
          let heard = "", at = -1;
          const emit = (text: string) => {
            if (!text || taken) return;
            if (!heard) {
              if (said.length) say("\n\n");
              at = said.push("") - 1;
            }
            heard += text;
            said[at] = heard;
            say(text);
          };
          // In practice the coach says nothing in the turn that ends it, and the website cannot know in advance that a
          // turn ends: so his own words are held until the call ends, and dropped if it called a part of the ending. A
          // time-out's hint is heard as it comes, from its fixed first words: a time-out can also end the practice.
          const hint = part === "coach" && !ending.answer && !touched && !history.at(-1)?.content.includes(LAST_REPLY);
          const hold = group ? heldWords(emit) : null;
          let opening = "", live = false;
          const hear = (text: string) => {
            if (live) return emit(text);
            opening += text;
            if (/^\s*Time out\. Coach here\b/i.test(opening)) { live = true; emit(opening); }
          };
          const spoken = toolMarkupFilter(ending.answer ? () => {} : hint ? hear : hold ? hold.push : emit);
          const calling: Promise<CoachResponse> = call(messages, (delta) => spoken.push(delta), replies, {
            part,
            answer: ending.answer?.reply ?? null,
            answered: (answer) => { ending.answer = { reply: answer }; void takesHisLeave(answer); },
            closing: (parts) => void takeHis({ ...parts, found: calling.then((r) => r.found ?? []) }),
            aside: Boolean(leaving),
          });
          const res = await calling;
          record("coach", res.model, res.usage, res.requests);
          if (taken) return;
          spoken.flush();
          if (hint && !live) hold?.push(opening);
          hold?.end(!res.content.some((b) => b.type === "tool_use" && ENDING_TOOLS.includes(b.name)));
          if (res.stop_reason === "refusal") {
            refused = !member;
            reply.refusedWords = true;
            return;
          }
          const cutOff = res.stop_reason === "max_tokens";
          if (cutOff) reply.cutOff = true;
          if (res.ended) return takeHis({ ...res.ended, found: Promise.resolve(res.found ?? []) });

          let end: Taken["end"] | null = null;
          const results: Anthropic.ToolResultBlockParam[] = [];
          for (const block of res.content) {
            if (block.type !== "tool_use") continue;
            if (cutOff) {
              if ((SAVE_TOOLS as string[]).includes(block.name)) reply.cardCutOff = true;
              continue;
            }
            if (!tools.has(block.name)) {
              results.push({ type: "tool_result", tool_use_id: block.id, content: "Unknown tool." });
              continue;
            }
            const input = block.input as { drill?: string; how?: string; member?: unknown };
            let content = "Unknown tool.";
            if (ENDING_TOOLS.includes(block.name)) touched = true;
            if (block.name === "start_round") {
              reply.roundStarted = true;
              reply.endedFirst = reply.roundEnded ?? reply.endedFirst;
              reply.roundEnded = undefined;
              if (typeof input.drill === "string") reply.drill = input.drill.toLowerCase();
              reply.member = input.member === 1 || input.member === 2 || input.member === 3 ? input.member : null;
              content = replies.start_round;
            } else if (block.name === "end_round") {
              reply.roundEnded = typeof input.how === "string" ? input.how : "other";
              reply.roundStarted = undefined;
              if (!group) coached = reply.roundEnded;
              content = replies.end_round;
            } else if (block.name === "start_practice") {
              reply.roundStarted = true;
              reply.roundEnded = undefined;
              content = replies.start_practice;
            } else if (part === "member" && block.name !== "answer_last_words" && ENDING_TOOLS.includes(block.name)) {
              content = CHECKED.answerFirst;
            } else if (within && ENDING_TOOLS.includes(block.name)) {
              content = "Noted.";
            } else if (block.name === "answer_last_words") {
              const verdict = judgeAnswer(ending, block.input as object, lines);
              if (verdict === "taken") await takesHisLeave(ending.answer?.reply ?? "");
              content = answerReply(ending, verdict, CHECKED);
            } else if (block.name === "check_point") {
              let verdict: ReturnType<typeof judgeClaim> | ReturnType<typeof judgeFit> = judgeClaim(ending, block.input as object, lines);
              // The answer is looked for in her lines while it is asked whether it is one to the words he quoted, and
              // while the coach goes on to end_practice: neither waits on the other, and what was found of an answer
              // that goes back is dropped.
              const claim = verdict === "taken" && ending.claim ? ending.claim : null;
              const searched = claim ? search(claim) : Promise.resolve([]);
              if (claim && claim.answer && fits) verdict = judgeFit(ending, await fits(claim.quote, claim.answer, leadUp(lines, claim.at), rowClaim(ending)));
              if (verdict === "taken") found = ending.claim && ending.claim.answer ? searched : Promise.resolve([]);
              content = backReply(ending, verdict, CHECKED, CLAIM_REPLIES);
            } else if (block.name === "end_practice") {
              const verdict = judgeEnd(ending, block.input as object, lines);
              if (verdict === "taken") end = ending.end;
              content = backReply(ending, verdict, CHECKED, END_REPLIES);
            } else if ((SAVE_TOOLS as string[]).includes(block.name)) {
              content = keepSave(block) ? replies[block.name as SaveTool] : "The card was empty, so nothing was saved.";
            }
            if (taken) return;
            results.push({ type: "tool_result", tool_use_id: block.id, content });
          }
          if (end) return takeHis({ claim: ending.claim || null, end, found });
          if (part === "member" && touched) {
            // He is asked for his answer once more, and again when the one that went back never came.
            const stands = !within && askAgain(res.stop_reason, results.length, res.content) && back++ < (ending.answerWaits ? 2 : 1);
            if (ending.answer || !stands) {
              ending.answer ??= { reply: "" };
              await takesHisLeave(ending.answer.reply);
              if (taken) return;
              askForTheRest(answerSaid(ending.answer.reply));
              hisSteps = step + 1;
              continue;
            }
          }
          if (!askAgain(res.stop_reason, results.length, res.content)) return;
          messages.push({ role: "assistant", content: res.content });
          messages.push({ role: "user", content: results });
        }
      };

      let failed: { error: unknown } | undefined;
      if (!taken) {
        const asking = askCoach().catch((error: unknown) => { failed = { error }; });
        begun.push(asking);
        await Promise.race([asking, isTaken]);
      }
      if (refused) return { text: "", refused: true };
      if (coached && coached !== LEFT_PART_WAY && said.length && !failed && !roundSaved() && !reply.cutOff && !reply.refusedWords) {
        // He has been heard, so a save that fails is no failure of the turn.
        await saveTheRound().catch((error: unknown) => console.warn(JSON.stringify({ event: "round not saved", error: String(error) })));
        reply.roundUnsaved = !roundSaved() && !reply.cardCutOff;
      }
      // The coach stopped before the end. His goodbye is said if it was not, and the coaching made ready stands in for
      // his; with none there yet, the parts of his that were taken are said, and it is waited for only when there are none.
      if (!taken && !failed && touched) await takesHisLeave(ending.answer?.reply ?? "");
      if (!taken && (failed || !ending.claim)) await coming;
      if (!taken && failed) throw failed.error;

      if (leaving) {
        if (taken) leaving({ claim: taken.claim, end: taken.end, found: await taken.found });
        return reply;
      }

      // Whatever was sent back, the trainee hears the goodbye and the coaching made of the parts that were taken
      // (blueprint #511, C13): a coach that never ended, or ran out of steps, leaves the rest out.
      if (touched && !taken) take({ claim: ending.claim || null, end: endFrom(ending), found });

      if (taken && group) {
        const text = (v: unknown) => (typeof v === "string" ? v : "");
        const { claim, end } = taken;
        const ended: Ended = { claim, end, outcome: taken.outcome !== undefined ? taken.outcome : claim && outcomeOf(await taken.found, claim.turnsAfter) };
        // A second try is offered only when the sitting has the turn and the money for it, and the ending gives an answer
        // and a line to say (blueprint #511, C25, C30).
        const again = canTry() ? secondTryOf(ended) : null;
        const words = coachingToSay(group, ended, again);
        say(words.slice(opened.length).trimStart());
        said[said.length - 1] = `${said[said.length - 1]} ${words}`.trim();
        reply.roundEnded = "practice";
        reply.roundStarted = undefined;
        reply.practiceEnd = { worked: ended.end.worked, try_saying: triedWords(ended, again), next_topic: text(ended.end.next_topic), next_member: text(ended.end.next_member),
          ...(again ? { again } : {}),
          ...(ended.claim?.own && ended.claim.answer ? { own: ownKept(ended.claim) } : {}) };
      }
      over = true;
      reply.text = said.join("\n\n").trim();
      return reply;
    },
  };
  return {
    coach: (history, say, underWay, canTry, ready, heard) => coach.turn(history, { say, underWay, canTry, ready, heard }),
    prepare: async (history, made) => void (await coach.turn(history, { leaving: made })),
    settled: () => Promise.allSettled(begun),
  };
}
