// One turn of a session: the coach answers, and the session is kept as it was said.
// One model holds the whole conversation and the whole skill, and speaks every turn: it teaches,
// plays the member in a practice conversation, pauses with a hint, and coaches the round, as the
// skill has one coach do. The model is passed in, so this file can be tested without it.

import type { CardSave } from "./card";
import { coachMessages } from "./round";
import type { ChatMessage, SessionState } from "./round";

export interface CoachReply {
  text: string;
  /** Set when the coach marked a practice conversation as begun in this turn. */
  roundStarted?: boolean;
  /** Set when the coach marked the practice conversation as over: how it ended. */
  roundEnded?: string;
  /** Set when the coach marked a practice conversation as begun: the drill he named. */
  drill?: string;
  /** Set when the coach saved the trainee's card: its words if they changed, and the fields that changed. */
  save?: CardSave;
  /** Set when the coach began to save a card and ran out of room: nothing was saved. */
  cardCutOff?: boolean;
  /** Set when the reply itself ran out of room and stops short. */
  cutOff?: boolean;
  refused?: boolean;
}

/** Takes each piece of a reply as soon as it is ready to be spoken. The pieces, joined, are the reply. */
export type Say = (text: string) => void;

export interface Models {
  /** `say` is given the coach's words as they are written, before the whole reply is back. */
  coach(messages: ChatMessage[], say?: Say): Promise<CoachReply>;
}

export interface TurnResult {
  reply: string;
  /** The card as kept, when the coach saved one in this turn: its words. */
  card?: string;
  /** How the save was kept, when the coach saved one. */
  kept?: Kept;
  /** What this turn did to a practice conversation, for the log: it began, or how it ended. */
  round?: string;
  /** The reply ran out of room, or a card did: for the log. */
  cutOff?: boolean;
}

export const REFUSED = "I couldn't answer that. Please say it another way.";

/** What the site tells the coach. He follows it and never mentions it (prompts/coach-on-the-site.md). */
export const note = (text: string) => `\n\n[Site note, not said by the trainee: ${text}]`;

/**
 * What the coach is told when the trainee comes back to a session that stopped, in place of a line of
 * his own. A session here never ends: he carries on from where he left off. A practice conversation that
 * was running is over, since he was not there to finish it, and a new one is started if the skill calls
 * for one. Back the same day (in his own time zone), the coach brings him back in a sentence; on a
 * later day, a short spoken review comes first.
 */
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

/** What the coach is told when, after a round, the trainee asks on the screen for the same drill again. */
export function sameDrillTurn(session: Session): string {
  session.roundStart = null;
  const drill = session.drill ? `the drill ${session.drill}` : "the same drill";
  return note(`he asked for the same drill again; set up a new round for ${drill}, with a new member, and mark its start. He has not said anything yet.`).trim();
}

export interface Session extends SessionState {
  header: string;
  /** What the latest round drilled, as the coach named it at its start. */
  drill?: string | null;
  /** Notes waiting to go to the coach with the trainee's next line. */
  pending?: string[];
}

export function newSession(card: string | null, today: string, fields: Record<string, unknown> | null = null): Session {
  const cardText = card ? `His newest card for this group:\n\n${card}` : "He has no card for this group yet.";
  const fieldsText = fields
    ? `\n\nIts fields, as the website holds them:\n${JSON.stringify(fields)}`
    : " There are no fields for this group yet, so your first save sends at least stage, beginner and next.";
  return {
    lines: [],
    roundStart: null,
    header: `[Site note, not said by the trainee: today is ${today}. He is training by voice: he speaks, and your words are read aloud to him. ${cardText}${fieldsText}]\n\n`,
  };
}

function messagesFor(session: Session): ChatMessage[] {
  const messages = coachMessages(session);
  if (messages[0]?.role === "user") messages[0].content = session.header + messages[0].content;
  return messages;
}

/** How a save was kept: the written card as it now stands, the fields as merged, and any problems with them. */
export interface Kept {
  card: string;
  /** The fields as now kept; null when none are. */
  fields: Record<string, unknown> | null;
  /** Why the fields sent could not be kept; empty when they were. */
  problems: string[];
}

/** Keeps a save. The site merges and checks it against the trainee's newest card (index.ts); the tests keep it as sent. */
export type Keep = (save: CardSave) => Promise<Kept>;
const keepAsSent: Keep = async (save) => ({ card: save.card ?? "", fields: save.fields, problems: [] });

/**
 * The card the coach saved is not otherwise in what he reads back: only his spoken words are kept.
 * Without it he would count "two in a row" from the card the session began with, and send changes
 * against fields that are no longer his newest.
 */
export const SAVED = (card: string, fields: Record<string, unknown> | null = null, wordsChanged = true) =>
  "in your last turn you saved his card. It is now his newest card, in place of any earlier one." +
  (wordsChanged ? `\n\nThe written card:\n\n${card}` : " Its written card is unchanged.") +
  (fields ? `\n\nIts fields, as the website now holds them:\n${JSON.stringify(fields)}` : "");

/** Said when the fields of a save break the card's schema. Their words, if sent, are kept; the fields are not. */
export const INVALID = (problems: string[], wordsKept: boolean) =>
  `in your last turn the fields were invalid: ${problems.slice(0, 12).join("; ")}. ` +
  (wordsKept ? "The written card was saved; none of the fields were. " : "None of the fields were saved. ") +
  "Save the card again, with the fields put right, and do not tell him.";

export const NOT_SAVED =
  "in your last turn the card you began to save was cut off, so nothing was saved. " +
  "Save the whole card again in this turn, and do not tell him it was lost.";

export async function takeTurn(session: Session, text: string, models: Models, say: Say = () => {}, keep: Keep = keepAsSent): Promise<TurnResult> {
  // What the site learned on the last turn goes to the coach with this one. Once it is part of the
  // line it is kept there, so every later request begins with the same words as this one.
  const notes = (session.pending ?? []).map(note).join("");
  session.pending = [];
  session.lines.push({ speaker: "trainee", text: text + notes });

  const coach = await models.coach(messagesFor(session), say);
  if (coach.refused) {
    say("\n\n" + REFUSED);
    return { reply: REFUSED };
  }

  const said = coach.text.trim();
  if (said) session.lines.push({ speaker: "coach", text: said });
  else say(REFUSED);

  // The round is marked for the page and the log only. Who speaks never turns on it.
  let round: string | undefined;
  if (coach.roundStarted) {
    session.roundStart = session.lines.length - 1;
    if (coach.drill) session.drill = coach.drill;
    round = "started";
  }
  if (coach.roundEnded) {
    session.roundStart = null;
    round = "ended: " + coach.roundEnded;
  }

  let kept: Kept | undefined;
  if (coach.save) {
    kept = await keep(coach.save);
    // One note a turn, whatever was saved in it.
    session.pending.push(kept.problems.length ? INVALID(kept.problems, Boolean(coach.save.card)) : SAVED(kept.card, kept.fields, Boolean(coach.save.card)));
  } else if (coach.cardCutOff) session.pending.push(NOT_SAVED);

  return { reply: said || REFUSED, card: kept?.card, kept, round, cutOff: coach.cutOff || coach.cardCutOff || undefined };
}
