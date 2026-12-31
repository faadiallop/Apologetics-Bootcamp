import { oneAskFilter, withOneAsk } from "./hint";
import { labelFilter, withoutLabel } from "./markup";
import { memberName, ownNameFilter, withoutOwnName } from "./member-name";
import { keptNames, ungivenNamesFilter, withoutUngivenNames } from "./given-names";
import { returnFilter, withoutReturn } from "./ending-parts.mjs";
import { CROSSINGS_COUNTED, CROSSINGS_NEEDED, TACTIC_NAMES, changedFields, memberInHand } from "./card";
import type { CardSave } from "./card";
import { callingRules, pressedRules, topicRule } from "./materials";
import type { Topic } from "./practice";
import { coachMessages } from "./round";
import type { OwnKept } from "./own-answers";
import type { GroupId } from "./card";
import type { AnswerCheck } from "./point-check";
import { tryFinish } from "./ending";
import type { SecondTry } from "./ending";
import type { Prepared, Ready } from "./ending-parts.mjs";
import type { Mode, Plan } from "./sittings";
import type { ChatMessage, Line, SessionState } from "./round";

export interface CoachReply {
  text: string;
  roundStarted?: boolean;
  roundEnded?: string;
  /** How a round ended in the same turn, before the start that roundStarted, drill and member tell of. */
  endedFirst?: string;
  /** He ended a round and its result is not saved, though he was asked for it. */
  roundUnsaved?: boolean;
  drill?: string;
  // Which of the first three personas the round is played against, as its start named it; null for none.
  member?: number | null;
  save?: CardSave;
  practiceEnd?: PracticeEnd;
  cardCutOff?: boolean;
  cutOff?: boolean;
  refused?: boolean;
  /** The coach refused what he was sent, whether or not the trainee hears the fixed line for it. */
  refusedWords?: boolean;
}

export interface PracticeEnd {
  worked: string;
  try_saying: string;
  next_topic: string;
  next_member: string;
  /** The answer of the coach's own that the ending gave, to be kept for the owner (src/own-answers.ts). */
  own?: OwnKept;
  /** The second try the ending offered, which the website holds until the trainee tries or skips (src/ending.ts). */
  again?: SecondTry;
}

export type Say = (text: string) => void;

export interface Models {
  /** The coach asked has the helps on (blueprint #391, D3). */
  helps?: boolean;
  /** underWay: a practice conversation is already running as this turn begins. canTry: whether the sitting has a turn and
   *  the money left for a second try, asked when the ending is said (blueprint #511, C30). ready: asks for the
   *  coaching made when the member took his leave, once his goodbye is said (src/prepared.ts). heard: what the trainee
   *  said in this turn, without the site's notes or the message that opens the session. */
  coach(messages: ChatMessage[], say?: Say, underWay?: boolean, canTry?: () => boolean, ready?: Ready, heard?: string): Promise<CoachReply>;
  /** Makes the coaching of a practice whose member has just taken his leave, or whose end is near, before the trainee's last words. made is
   *  told of it when its parts are taken, and again when the search is done. */
  prepare?(messages: ChatMessage[], made: (coaching: Prepared) => void): Promise<void>;
  /** Has the coach's own materials ready in the API's cache, once a practice has begun, so that its first time-out waits
   *  no longer than a line of the member's. */
  warm?(): Promise<void>;
  /** Waits for what a turn asked and did not wait for: its reply may be whole before all it asked is back. */
  settled?(): Promise<unknown>;
}

export interface TurnResult {
  reply: string;
  card?: string;
  kept?: Kept;
  round?: string;
  practiceEnd?: PracticeEnd;
  cutOff?: boolean;
}

export const REFUSED = "I couldn't answer that. Please say it another way.";

export const note = (text: string) => `\n\n[Site note, not said by the trainee: ${text}]`;

/** The note that goes with his words when they are his first on a later day. It is made from the date of the turn
 *  before, so on refused words it waits for his next, like any note that waited (blueprint #391, D5). */
export const cameBack = (today: string) => `today is ${today}. He has come back to this session after a break.`;
const CAME_BACK = /today is [\d-]+\. He has come back to this session after a break\./;

export function resumeTurn(session: SessionState, laterDay = false, today?: string): string {
  const wasInRound = session.roundStart !== null;
  session.roundStart = null;
  const round = wasInRound
    ? "A practice conversation was running when he stopped, and it is over: do not go back into it. Start a new one for the same drill, with a new member, and mark its start. "
    : "";
  if (laterDay)
    return note(
      `he has come back to this session on a later day${today ? `; today is ${today}` : ""}. ` +
        "Begin with a short spoken review, with no greeting and no recap: two or three recall questions, one a turn, chiefly on what the key passages say. " +
        "Then go on with the step you were on. " +
        (wasInRound ? "A practice conversation was running when he stopped, and it is over: after the review, start a new one for the same drill, with a new member, and mark its start. " : "") +
        "He has not said anything yet.",
    ).trim();
  return note(
    "he has come back to this session after a break, so carry on from where you left off. " +
      "Say at most one short sentence to bring him back, with no greeting and no recap, and go on with the step you were on. " +
      "If your last words asked him something he did not answer, ask it again in other words. " +
      round +
      "He has not said anything yet.",
  ).trim();
}

export function sameDrillTurn(session: Session): string {
  session.roundStart = null;
  const drill = session.drill ? `the drill ${session.drill}` : "the same drill";
  return note(`he asked for the same drill again; set up a new round for ${drill}, with a new member, and mark its start. He has not said anything yet.`).trim();
}

export interface Session extends SessionState {
  header: string;
  drill?: string | null;
  member?: number | null;
  pending?: string[];
  // Kept in the saved state, so that no table changes: training, or later practice.
  mode?: Mode;
  // A practice conversation's topic, for the note at each line of the member's. One begun before this was kept has none.
  topic?: Topic;
  // The second try the ending offered and the trainee has not yet made or skipped (blueprint #511, D6).
  second?: SecondTry | null;
  // When the coaching began to be made ready, what came of it, and how often that was done at his leave (src/prepared.ts).
  preparing?: number;
  prepared?: string;
  preparations?: number;
  // Whether it was also done near the talk's end, with no leave of his.
  preparedNearEnd?: boolean;
  // The first session of its training, where an earlier one is: each later sitting is a session of its own.
  first?: string;
  // What was brought over from the earlier sittings, for the next to bring on.
  carried?: Exchange[];
  // The words of his written card as the coach was last given them, in the opening message or a note.
  told?: string;
}

/** One reply of the coach's, with the trainee's line before it if he said one. saved: his written card was saved in it. */
export interface Exchange {
  trainee?: string;
  coach: string;
  saved?: true;
}

const AT_LEAST = 2, AT_MOST = 20;
// The site's notes follow his words, so his line is cut at the first. A card's fields hold brackets of their own, so no
// closing one is looked for.
const saidIn = (line: string): string => line.split("[Site note, not said by the trainee:")[0]!.replace(/\s+/g, " ").trim();

function exchangesOf(lines: Line[]): Exchange[] {
  const out: Exchange[] = [];
  let trainee: string[] = [], saved = false;
  for (const line of lines) {
    if (line.refused) continue;
    if (line.saved) saved = true;
    if (line.speaker === "trainee") {
      const said = saidIn(line.text);
      if (said) trainee.push(said);
      continue;
    }
    out.push({ ...(trainee.length ? { trainee: trainee.join(" ") } : {}), coach: line.text.replace(/\s+/g, " "), ...(saved ? { saved: true as const } : {}) });
    trainee = [];
    saved = false;
  }
  return out;
}

/** His last exchanges with the coach: from the one his written card was last saved in, at least two, at most twenty. */
function broughtOver(previous: Session): Exchange[] {
  const all = [...(previous.carried ?? []), ...exchangesOf(previous.lines)];
  let saved = all.length - 1;
  while (saved >= 0 && !all[saved]!.saved) saved--;
  const from = saved < 0 ? 0 : Math.min(saved, all.length - AT_LEAST);
  return all.slice(Math.max(0, from, all.length - AT_MOST));
}

const trainingHeader = (today: string, about: string) =>
  `[Site note, not said by the trainee: today is ${today}. He is training by voice: he speaks, and your words are read aloud to him. ${about}]\n\n`;
const writtenCard = (card: string | null, fields: Record<string, unknown> | null) =>
  card ? `His newest card for this group:\n\n${card}` : fields ? "His card for this group has no written part." : "";
const cardFields = (fields: Record<string, unknown> | null) =>
  fields
    ? `\n\nIts fields, as the website holds them:\n${JSON.stringify(fields)}`
    : " There are no fields for this group yet, so your first save sends at least stage, beginner and next.";

export function newSession(card: string | null, today: string, fields: Record<string, unknown> | null = null): Session {
  return {
    lines: [],
    roundStart: null,
    mode: "training",
    ...(card ? { told: card } : {}),
    header: trainingHeader(today, (writtenCard(card, fields) || "He has no card for this group yet.") + cardFields(fields)),
  };
}

const UNDER_WAY = "This is a new sitting of a training already under way: go on from what was said, and do not open the training or introduce it again.";

/** A later sitting of a training: a session of its own, which starts from his card and his last exchanges. first: the
 *  first session of the training, where this one follows it; none for one begun apart, on a device that held none. */
export function nextSitting(previous: Session, card: string | null, fields: Record<string, unknown> | null, today: string, first?: string): Session {
  const carried = broughtOver(previous);
  const written = writtenCard(card, fields);
  const said = carried.flatMap((e) => [...(e.trainee ? [`Trainee: ${e.trainee}`] : []), `Coach: ${e.coach}`]).join("\n");
  const round = previous.roundStart === null ? "" :
    "\n\nA practice conversation was running when he stopped, and it is over: do not go back into it." +
    (previous.drill ? ` Its drill was ${previous.drill}.` : "");
  return {
    lines: [],
    roundStart: null,
    mode: "training",
    drill: previous.drill,
    // A note that his card was saved says nothing the card itself does not.
    pending: previous.pending?.filter((n) => !n.startsWith(CARD_SAVED)),
    carried,
    ...(card ? { told: card } : {}),
    ...(first ? { first } : {}),
    header: trainingHeader(today, UNDER_WAY + (written ? ` ${written}` : "") + cardFields(fields) + countsNote(fields) +
      (said ? `\n\nWhat was last said between you, before this sitting:\n${said}` : "") + round),
  };
}

// He sees every older row of the bank, so leaving one off his list does not keep him from it: he is also told what his kind denies.
const neverSays = ({ denies }: Topic) => (denies ? ` His kind of member denies ${denies}, so he never says so as his own belief.` : "");

export function newPracticeSession(today: string, topic: Topic, member: string, name?: string): Session {
  return {
    lines: [],
    roundStart: null,
    mode: "practice",
    topic,
    header:
      `[Site note, not said by the trainee: today is ${today}. This is a practice conversation, by voice: they speak, and your words are read aloud to them. ` +
      `Its topic: ${topic.name}, drawn from rows ${topic.rows.join(", ")} of the group's response bank. The kind of member you play: ${member}.${neverSays(topic)}` +
      (name ? ` His name is ${name}: bring him in with "Here's ${name}".` : "") + "]\n\n",
  };
}

export const PRACTICE_START = note(
  "they have started the practice conversation. Set the scene in a sentence, bring the member in, and give his first line on the topic. They have not said anything yet.",
).trim();

export function messagesFor(session: Session): ChatMessage[] {
  const messages = coachMessages(session);
  if (messages[0]?.role === "user") messages[0].content = session.header + messages[0].content;
  return messages;
}

export interface Kept {
  card: string;
  fields: Record<string, unknown> | null;
  problems: string[];
  // The fields the site held before this save; none, and the coach has been given none.
  before?: Record<string, unknown> | null;
}

export type Keep = (save: CardSave, ended?: string, member?: number | null) => Promise<Kept>;
const keepAsSent: Keep = async (save) => ({ card: save.card ?? "", fields: save.fields, problems: [] });

const CARD_SAVED = "in your last turn you saved his card.";
/** What a save changed: newWords, the written card's words are new to the coach; before, the fields he was given. */
export const SAVED = (card: string, fields: Record<string, unknown> | null = null, newWords = true, before: Record<string, unknown> | null = null) => {
  const words = newWords ? `\n\nThe written card:\n\n${card}` : "";
  const changed = fields && before ? changedFields(before, fields) : fields;
  const given = changed && Object.keys(changed).length
    ? `\n\n${before ? "The fields that changed" : "Its fields"}, as the website now holds them:\n${JSON.stringify(changed)}`
    : "";
  return CARD_SAVED + (words || given
    ? " Below is what changed in it, and the rest stands as you were last told it: that is now his newest card."
    : " Nothing in it changed: all of it stands as you were last told it.") + words + given + countsNote(fields);
};

// The count the site worked out from his round results, to tell him in place of any of the coach's own.
function countsNote(fields: Record<string, unknown> | null): string {
  const tactics = Array.isArray(fields?.tactics) ? (fields!.tactics as Record<string, unknown>[]) : [];
  const lines = tactics
    .filter((t) => Array.isArray(t.results) && t.results.length > 0 && t.status !== "cleared")
    .map((t) => `${TACTIC_NAMES[t.id as keyof typeof TACTIC_NAMES] ?? t.id}: ` + (t.sets_in_row === null || t.sets_in_row === undefined ? `${t.passes_in_row} of ${t.passes_needed} in a row` : `${t.sets_in_row} of 3 passing sets in a row`));
  const crossings = crossingsLine(fields);
  if (crossings) lines.push(crossings);
  const members = membersLine(fields);
  if (members) lines.push(members);
  return lines.length ? `\n\nThe website counts his rounds itself, from each round's result, and its count is the one to tell him, never a count of your own. Now: ${lines.join("; ")}.` : "";
}

// His crossings, after a crossing round: how many of his last five such rounds he passed, and whether that is enough.
function crossingsLine(fields: Record<string, unknown> | null): string {
  const last = fields?.last_round as Record<string, unknown> | null | undefined;
  const bridge = fields?.bridge as Record<string, unknown> | undefined;
  if (last?.drill !== "bridge" || !Array.isArray(bridge?.crossing_results)) return "";
  const counted = (bridge!.crossing_results as unknown[]).slice(-CROSSINGS_COUNTED);
  const hits = counted.filter((r) => r === true).length;
  const rounds = counted.length === 1 ? "his one crossing round" : `his last ${counted.length} crossing rounds`;
  return `crossing to Christ: ${hits} of ${rounds}, where ${CROSSINGS_NEEDED} of the last ${CROSSINGS_COUNTED} are needed` +
    (hits >= CROSSINGS_NEEDED ? ", so the crossing is done and no more crossing rounds are needed" : "");
}

// The member in hand, after a full conversation in the last stage: the coach had passed him against a gentler one.
const ORDINAL = ["first", "second", "third"];
function membersLine(fields: Record<string, unknown> | null): string {
  const last = fields?.last_round as Record<string, unknown> | null | undefined;
  if (last?.drill !== "full_conversation" || fields?.stage !== "turn_to_christ") return "";
  const level = memberInHand(fields);
  if (level === null) return "full conversations: all three members are passed, so he is street ready";
  const passed = level - 1;
  return `full conversations: ${passed} of the 3 members passed, one passing conversation each, in order. The member in hand is the ${ORDINAL[level - 1]} of his group's personas, at that persona's full difficulty: ` +
    "run every full conversation against that kind of member until he passes one, never against an easier or a different kind, and tell him which member he is on. " +
    `Name that member, ${level}, when you mark the round's start: the website marks a member passed itself, and only from a passed round whose start named the member in hand`;
}

export const INVALID = (problems: string[], wordsKept: boolean) =>
  `in your last turn the fields were invalid: ${problems.slice(0, 12).join("; ")}. ` +
  (wordsKept ? "The written card was saved; none of the fields were. " : "None of the fields were saved. ") +
  "Save the card again, with the fields put right, and do not tell him.";

export const NOT_SAVED =
  "in your last turn the card you began to save was cut off, so nothing was saved. " +
  "Save the whole card again in this turn, and do not tell him it was lost.";

export const ROUND_NOT_SAVED =
  "the practice conversation you ended in your last turn is not on his card yet. If you have coached it, save it now with save_round, and his card with it; if not, save it so in the turn you coach it. Do not tell him that it was not saved.";

// What the website tells the coach of the sitting: to close the round as its caps near, to end the sitting with the
// next part he finishes once it has run long enough, and when a reply is its last. The second goes with every turn from
// then on. While it said "the part in hand", the coach ended sittings that stayed open, at the first of two passes or
// just after it, and told a beginner who was ready to go on, "The site says this sitting ends with the part we just
// finished" (release run 51769552166). With words that said only to go on as usual until a part's end, the coach offered
// and began new rounds in the sitting's last turns, though WIND_DOWN says to begin nothing that cannot be finished.
export const WIND_DOWN =
  "this sitting is near its end, a few of his turns from now. If a practice conversation is running, bring the round to its close now: let the member, raising nothing new, come to his parting in this turn or the next, then coach the round. If a lesson is under way, finish it. Begin nothing that cannot be finished in those turns.";
export const CLOSE_AT_PART_END =
  "this sitting ends with the next part he finishes, not with one he finished before now. Go on as usual until then, but once the sitting is near its end, neither offer nor begin a new round: leave that for next time. In the turn that he passes a lesson or clears a tactic, with the last pass it needs, tell him that the part is done, that it is a good place to stop, and what comes next time; do not begin another part, even if he is ready for it.";
export const LAST_REPLY =
  "this reply is the last of this sitting. If a practice conversation is running, end it now: give the member's parting, then coach the round, and mark its end. Then tell him this sitting is done and what comes next time. Begin nothing new.";

export function sittingNotes(p: Plan | undefined): string[] {
  if (!p) return [];
  if (p.closing) return [LAST_REPLY];
  return [...(p.windDown ? [WIND_DOWN] : []), ...(p.closeAtPartEnd ? [CLOSE_AT_PART_END] : [])];
}

// A practice time-out: the hint's shape, given at the turn it applies. Its material lists questions in pairs, and
// with the rule only among the practice prompt's steps the hint went on asking two things (Dec 21, 2026).
export const TIME_OUT_HINT =
  'they called time out. Say "Time out. Coach here.", then give one hint, a few words leading into one question that asks one thing ' +
  '(Try asking him, "What makes you sure of that?"), with no second question joined to it by "and". Where the group\'s material ' +
  'puts two or more questions together, give only the first: they will ask the next once the member has answered. ' +
  'Then say "Back to" and the member\'s name, and nothing more.';

const CALLS_TIME_OUT = /\btime[\s-]?out\b/i;

/** Whether a message of theirs ends in a time-out, as the site told the coach of it when they said it. */
export const calledTimeOut = (message: ChatMessage): boolean => message.role === "user" && message.content.endsWith(note(TIME_OUT_HINT));

// The member's own rules, given at each line of his. The coach is told them at the start (materials.ts, memberRules), and
// pressed over a dozen turns he still went on with a point that had been answered and brought in verses and facts of
// his own: five of the six groups' practices failed for it, twice each (release run 51577871752). The hint above was
// put right the same way. His last two lines are quoted, since what he may say next turns on them.
const MEMBER_NOTE = "for the member's next line, if he has one.";
export function memberNote(session: Session): string {
  const his = session.lines
    .filter((l) => l.speaker === "coach")
    .map((l) => [...l.text.matchAll(/<member>([\s\S]*?)<\/member>/g)].map((m) => m[1]).join(" ").replace(/[[\]"]/g, "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(-2);
  if (!his.length) return "";
  // Told to draw "another argument from the bank" or go back to "a point the rows do give him", he took rows of other
  // topics: Isaiah 53 in a talk on whether Jesus is the Messiah, the council's command to venerate in one on the
  // incarnation (site rounds 51592197311 and 51593639350).
  const topic = session.topic;
  const kept = topic
    ? `${topicRule()} The topic is "${topic.name}", and its rows are ${topic.rows.join(", ")}: another argument, or a point he turns to unasked, comes from one of these.${neverSays(topic)} He speaks of going back to a point only if he has already made it. `
    : "";
  return `${MEMBER_NOTE} ${pressedRules(Boolean(topic))} ` +
    // Told here too to make no argument that no row makes, and what to do with a row that answers words the trainee has not
    // said, he spoke of his rows and rules aloud ("what row 104 gets at"; "Wait, that row isn't among mine"; "Wait, I should
    // not name them") in four of the six groups' practices, as in none before (release run 52377467052). So neither is told him here.
    "An explanation of their verse that no row gives is a reading of his own, so he gives none. Asked for a verse, a source, a fact or a reason the material does not give, he makes none up, and each time he says he has none, he says it in new words. " +
    kept +
    `${callingRules()} ` +
    (his.length < 2 ? `His last line was "${his[0]}"`
      : `His last two lines were "${his[0]}" and "${his[1]}" If the last of them only said again, with nothing new behind it, a point they had already answered, he does not say it again now: he tries a recorded escape for it that he has not used, draws another argument from ${topic ? "the topic's rows" : "the bank"}, or gives ground.`);
}

export function practiceNotes(session: Session, text: string, closing = false): string[] {
  if (session.mode !== "practice") return [];
  if (CALLS_TIME_OUT.test(text)) return [TIME_OUT_HINT];
  const note = closing ? "" : memberNote(session);
  return note ? [note] : [];
}

// The conversation as each part of a practice is given it (materials.ts, Part). The member is given what is said to him
// and what he says: a time-out and its hint, which comes from the trainee's replies, are no part of it.
const steppedOut = (theirs: ChatMessage, reply: ChatMessage | undefined) =>
  reply?.role === "assistant" && !reply.content.includes("<member>") && (calledTimeOut(theirs) || /\bcoach here\b/i.test(reply.content));

export function membersTalk(messages: ChatMessage[]): ChatMessage[] {
  return messages.filter((m, i) => !(m.role === "user" ? steppedOut(m, messages[i + 1]) : i > 0 && steppedOut(messages[i - 1], m)));
}

const MEMBER_NOTES = new RegExp(`\\n\\n\\[Site note, not said by the trainee: ${MEMBER_NOTE}[^\\]]*\\]`, "g");

/** The whole of it, less the member's rules at each line of his, which are most of its length. */
export const coachsTalk = (messages: ChatMessage[]): ChatMessage[] =>
  messages.map((m) => (m.role === "user" ? { ...m, content: m.content.replace(MEMBER_NOTES, "") } : m));

export const START_MARKED = "the start of this practice conversation is marked, and it is under way. Do not mark its start again.";

function startNotes(session: Session): string[] {
  // In a practice a time-out is no part of the member's talk (membersTalk), so the note waits for their first words to him.
  const heardSinceStart = session.roundStart === null ? [] : session.lines.slice(session.roundStart + 1).filter((l) => !l.refused);
  const openedLastTurn = session.roundStart !== null &&
    (heardSinceStart.length === 0 || (session.mode === "practice" && heardSinceStart.every((l) => l.speaker !== "trainee" || CALLS_TIME_OUT.test(l.text))));
  return openedLastTurn ? [START_MARKED] : [];
}

const DRILL_NOTE = (tactic: string) =>
  `he is drilling ${tactic}. If his last words were a chance for it and he missed it, call a time-out if the skill's rules for one allow it now. ` +
  "If the round's goal is now met, let the member take his leave, then coach the round. Otherwise the member answers him.";

function drillNotes(session: Session, text: string, sitting?: Plan): string[] {
  const tactic = TACTIC_NAMES[session.drill as keyof typeof TACTIC_NAMES];
  if (session.mode === "practice" || session.roundStart === null || !tactic) return [];
  return CALLS_TIME_OUT.test(text) || sitting?.closing || sitting?.windDown ? [] : [DRILL_NOTE(tactic)];
}

function foldNotesIntoLine(text: string, notes: string[]): string {
  return text + notes.map(note).join("");
}

export async function takeTurn(session: Session, text: string, models: Models, say: Say = () => {}, keep: Keep = keepAsSent, sitting?: Plan, canTry?: () => boolean, ready?: Ready): Promise<TurnResult> {
  const forPractice = practiceNotes(session, text, sitting?.closing);
  const underWay = session.roundStart !== null;
  const opensPractice = session.mode === "practice" && !session.lines.some((l) => l.speaker === "coach");
  const waiting = (session.pending ?? []).filter((n) => !(CAME_BACK.test(n) && /\[Site note[^\]]*today is /.test(text)));
  const line: Line = { speaker: "trainee", text: foldNotesIntoLine(text, [...startNotes(session), ...waiting, ...sittingNotes(sitting), ...forPractice,
    ...(models.helps ? drillNotes(session, text, sitting) : [])]) };
  session.lines.push(line);
  session.pending = [];

  // A practice time-out's hint is cut to its first ask as it is passed on (hint.ts), and in practice the member's
  // own name is taken out of his lines (member-name.ts).
  const label = opensPractice ? labelFilter(say) : null;
  const spoken: Say = label ? (t) => label.push(t) : say;
  const hint = forPractice.includes(TIME_OUT_HINT) ? oneAskFilter(spoken) : null;
  const opening = session.mode === "practice" ? session.lines.find((l) => l.speaker === "coach")?.text ?? "" : "";
  const name = session.mode === "practice" ? memberName(opening) : null;
  // So are names the trainee never gave, and the title they call him by, where the member uses them as words of address (given-names.ts).
  const given = session.mode === "practice" ? keptNames(session.lines.filter((l) => l.speaker === "trainee").map((l) => l.text), name) : null;
  // And where he says he must get back to something the scene names, the website says his leave (ending-parts.mjs).
  const onward: Say = hint ? (t) => hint.push(t) : spoken;
  const scened = opening ? returnFilter(onward, opening) : null;
  const toScene: Say = scened ? (t) => scened.push(t) : onward;
  const ungiven = given ? ungivenNamesFilter(toScene, given) : null;
  const own = ownNameFilter(ungiven ? (t) => ungiven.push(t) : toScene, name);
  const coach = await models.coach(messagesFor(session), (t) => own.push(t), underWay, canTry, ready, saidIn(text));
  own.flush();
  ungiven?.flush();
  scened?.flush();
  hint?.flush();
  label?.flush();
  const hisWords = saidIn(text);
  if ((coach.refused || coach.refusedWords) && hisWords) {
    line.refused = true;
    const back = CAME_BACK.exec(text);
    session.pending = back ? [...waiting, back[0]] : [...waiting];
  }
  if (coach.refused) {
    say("\n\n" + REFUSED);
    return { reply: REFUSED };
  }

  const owned = withoutOwnName(coach.text, name);
  const named = given ? withoutUngivenNames(owned, given) : owned;
  const inScene = opening ? withoutReturn(named, opening) : named;
  const asked = hint ? withOneAsk(inScene) : inScene;
  const said = (opensPractice ? withoutLabel(asked) : asked).trim();
  if (said) session.lines.push({ speaker: "coach", text: said });
  else say(REFUSED);

  const memberOfTheEnded = session.member ?? null;
  let round: string | undefined;
  if (said && (coach.roundStarted || opensPractice)) {
    session.roundStart = session.lines.length - 1;
    if (coach.drill) session.drill = coach.drill;
    session.member = coach.member ?? null;
    round = "started";
  }
  if (coach.roundEnded) {
    session.roundStart = null;
    round = "ended: " + coach.roundEnded;
  }

  let kept: Kept | undefined;
  if (coach.save) {
    // A round only just started can't have been coached, so what is saved beside its start is of the one before.
    kept = await (coach.roundStarted ? keep(coach.save, coach.endedFirst, memberOfTheEnded) : keep(coach.save, coach.roundEnded, session.member ?? null));
    if (coach.save.card) session.lines.at(-1)!.saved = true;
    if (kept.problems.length) session.pending.push(INVALID(kept.problems, Boolean(coach.save.card)));
    else {
      const newWords = Boolean(kept.card) && kept.card !== session.told;
      session.pending.push(SAVED(kept.card, kept.fields, newWords, kept.before));
      if (newWords) session.told = kept.card;
    }
  } else if (coach.cardCutOff) session.pending.push(NOT_SAVED);
  if (coach.roundUnsaved) session.pending.push(ROUND_NOT_SAVED);

  session.second = coach.practiceEnd?.again ?? null;

  return { reply: said || REFUSED, card: kept?.card, kept, round, practiceEnd: coach.practiceEnd, cutOff: coach.cutOff || coach.cardCutOff || undefined };
}

/** The second try, made in words (text) or skipped (no text): the website says what follows from the parts it held at the
 *  ending, with no call to the coach. The search for the answer in her try is asked by find, twice (src/point-check.ts).
 *  No further try is taken after it (blueprint #511, C26, C28). */
export async function takeTry(session: Session, group: GroupId, text: string, find: AnswerCheck | undefined, say: Say = () => {}): Promise<TurnResult> {
  const second = session.second!;
  session.second = null;
  const asked = text && find ? await find(second.answer, [`Trainee: ${text}`]) : [];
  const reply = tryFinish(group, second, text ? { said: text, asked } : undefined);
  if (text) session.lines.push({ speaker: "trainee", text });
  session.lines.push({ speaker: "coach", text: reply });
  say(reply);
  return { reply, practiceEnd: { worked: second.worked, try_saying: second.line, next_topic: second.next_topic, next_member: second.next_member } };
}
