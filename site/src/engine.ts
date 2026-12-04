// One turn of a session: the coach answers, and the session is kept as it was said.
// One model holds the whole conversation and the whole skill, and speaks every turn: it teaches,
// plays the member in a practice conversation, pauses with a hint, and coaches the round, as the
// skill has one coach do. The model is passed in, so this file can be tested without it.

import { coachMessages } from "./round";
import type { ChatMessage, SessionState } from "./round";

export interface CoachReply {
  text: string;
  /** Set when the coach marked a practice conversation as begun in this turn. */
  roundStarted?: boolean;
  /** Set when the coach marked the practice conversation as over: how it ended. */
  roundEnded?: string;
  /** Set when the coach saved the trainee's card. */
  card?: string;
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
  card?: string;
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
 * for one.
 */
export function resumeTurn(session: SessionState): string {
  const wasInRound = session.roundStart !== null;
  session.roundStart = null;
  return note(
    "he has come back to this session after a break, so carry on from where you left off. " +
      "Say at most one short sentence to bring him back, with no greeting and no recap, and go on with the step you were on. " +
      "If your last words asked him something he did not answer, ask it again in other words. " +
      (wasInRound
        ? "A practice conversation was running when he stopped, and it is over: do not go back into it. Start a new one for the same drill, with a new member, and mark its start. "
        : "") +
      "He has not said anything yet.",
  ).trim();
}

export interface Session extends SessionState {
  header: string;
  /** Notes waiting to go to the coach with the trainee's next line. */
  pending?: string[];
}

export function newSession(card: string | null, today: string): Session {
  const cardText = card ? `His newest card for this group:\n\n${card}` : "He has no card for this group yet.";
  return {
    lines: [],
    roundStart: null,
    header: `[Site note, not said by the trainee: today is ${today}. He is training by voice: he speaks, and your words are read aloud to him. ${cardText}]\n\n`,
  };
}

function messagesFor(session: Session): ChatMessage[] {
  const messages = coachMessages(session);
  if (messages[0]?.role === "user") messages[0].content = session.header + messages[0].content;
  return messages;
}

/**
 * The card the coach saved is not otherwise in what he reads back: only his spoken words are kept.
 * Without it he would count "two in a row" from the card the session began with.
 */
export const SAVED = (card: string) =>
  `in your last turn you saved the card below. It is now his newest card, in place of any earlier one:\n\n${card}`;

export const NOT_SAVED =
  "in your last turn the card you began to save was cut off, so nothing was saved. " +
  "Save the whole card again in this turn, and do not tell him it was lost.";

export async function takeTurn(session: Session, text: string, models: Models, say: Say = () => {}): Promise<TurnResult> {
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
    round = "started";
  }
  if (coach.roundEnded) {
    session.roundStart = null;
    round = "ended: " + coach.roundEnded;
  }

  if (coach.card) session.pending.push(SAVED(coach.card));
  else if (coach.cardCutOff) session.pending.push(NOT_SAVED);

  return { reply: said || REFUSED, card: coach.card, round, cutOff: coach.cutOff || coach.cardCutOff || undefined };
}
