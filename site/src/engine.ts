// One turn of a session: the coach answers, and the session is kept as it was said.
// One model holds the whole conversation and the whole skill, and speaks every turn: it teaches,
// plays the member in a practice conversation, pauses with a hint, and coaches the round, as the
// skill has one coach do. The model is passed in, so this file can be tested without it.

import type { Language } from "./materials";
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
const REFUSED_IN: Record<Language, string> = { en: REFUSED, es: "No pude responder a eso. Por favor, dilo de otra manera." };

/** What the site tells the coach. He follows it and never mentions it (prompts/coach-on-the-site.md). */
export const note = (text: string) => `\n\n[Site note, not said by the trainee: ${text}]`;

export interface Session extends SessionState {
  header: string;
  /** The language he chose on the screen. Missing in sessions stored before there was a choice: English. */
  language?: Language;
  /** Notes waiting to go to the coach with the trainee's next line. */
  pending?: string[];
}

/**
 * What the site tells the coach of the language chosen on the screen. The page's voice and hearing
 * are set to it, so the coach keeps to it even where a card names another.
 */
const LANGUAGE_NOTE: Record<Language, string> = {
  en: "He chose English on the screen, so train him in English, even if his card names another language.",
  es:
    "He chose Spanish on the screen, so give the whole training in Spanish, as the skill's section on training in Spanish says, " +
    "quoting Scripture only from the Reina-Valera 1909 files given with the materials (scripture/es.md and the group's own).",
};

export function newSession(card: string | null, today: string, language: Language = "en"): Session {
  const cardText = card ? `His newest card for this group:\n\n${card}` : "He has no card for this group yet.";
  return {
    lines: [],
    roundStart: null,
    language,
    header: `[Site note, not said by the trainee: today is ${today}. He is training by voice: he speaks, and your words are read aloud to him. ${LANGUAGE_NOTE[language]} ${cardText}]\n\n`,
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

  const refused = REFUSED_IN[session.language ?? "en"];
  const coach = await models.coach(messagesFor(session), say);
  if (coach.refused) {
    say("\n\n" + refused);
    return { reply: refused };
  }

  const said = coach.text.trim();
  if (said) session.lines.push({ speaker: "coach", text: said });
  else say(refused);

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

  return { reply: said || refused, card: coach.card, round, cutOff: coach.cutOff || coach.cardCutOff || undefined };
}
