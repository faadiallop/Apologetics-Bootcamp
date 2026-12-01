// One turn of a session: who speaks, and what the session looks like afterwards.
// The models and the materials are passed in, so this file can be tested without either.

import { coachMessages, parseRoute, roundTranscript } from "./round";
import type { ChatMessage, Route, SessionState } from "./round";

export interface CoachReply {
  text: string;
  /** Set when the coach handed a round to the member: the setup the trainee hears. */
  startRound?: string;
  /** Set when the coach saved the trainee's card. */
  card?: string;
  refused?: boolean;
}

/** The member answers in two parts. Only `line` is spoken; `note` is never heard or kept. */
export interface MemberReply {
  note: string;
  line: string;
}

/** Takes each piece of a reply as soon as it is ready to be spoken. The pieces, joined, are the reply. */
export type Say = (text: string) => void;

export interface Models {
  /** `say` is given the coach's words as they are written, before the whole reply is back. */
  coach(messages: ChatMessage[], say?: Say): Promise<CoachReply>;
  router(roundSoFar: string, card: string | null): Promise<string>;
  /** The member's reply in two parts, or null when it does not fit that shape (a bad try). */
  member(roundSoFar: string, route: Route): Promise<MemberReply | null>;
}

export interface TurnResult {
  reply: string;
  card?: string;
  route?: Route;
}

export const REFUSED = "I couldn't answer that. Please say it another way.";

const note = (text: string) => `\n\n[Site note, not said by the trainee: ${text}]`;

export function newSession(card: string | null, today: string): SessionState & { header: string } {
  const cardText = card ? `His newest card for this group:\n\n${card}` : "He has no card for this group yet.";
  return {
    lines: [],
    roundStart: null,
    header: `[Site note, not said by the trainee: today is ${today}. He is training by voice: he speaks, and your words are read aloud to him. ${cardText}]\n\n`,
  };
}

export type Session = ReturnType<typeof newSession>;

function messagesFor(session: Session): ChatMessage[] {
  const messages = coachMessages(session);
  if (messages[0]?.role === "user") messages[0].content = session.header + messages[0].content;
  return messages;
}

const OPENING_NOTE =
  "The round has just been set up. Open the conversation as the person the setup names. " +
  "Put your notes in `note` and his first words, as he would say them aloud, in `line`: no name before the line.";

// Words that only the member's private notes carry: the persona, the bank, a row, the plan for the line.
const NOTES = /\b(persona|bank|rows?\s*\d*|opening line|opening row|I'll use|I will use|I open as|I'll open|no name prefix|the setup)\b/i;

/** Take a name label ("Yusuf:") and wrapping quotes off the member's line. */
export function cleanLine(text: string): string {
  const t = text.trim().replace(/^[A-Z][\w' -]{0,30}:\s*(?=["“'])/, "");
  return t.replace(/^["“]([\s\S]*)["”]$/, "$1").trim();
}

/** The line of a member reply, or "" when there is none. Only the line is ever used. */
const lineOf = (reply: MemberReply | null) => (reply && typeof reply.line === "string" ? cleanLine(reply.line) : "");

/** The member's opening, or null when it has no usable line after one more try. */
async function memberOpens(session: Session, models: Models): Promise<string | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const line = lineOf(await models.member(roundTranscript(session), { route: "member", note: OPENING_NOTE }));
    if (line && !NOTES.test(line)) return line;
  }
  return null;
}

/** The member's line in a later turn; one more try when there is none. */
async function memberSpeaks(session: Session, models: Models, route: Route): Promise<string> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const line = lineOf(await models.member(roundTranscript(session), route));
    if (line) return line;
  }
  throw new Error("The member gave no line.");
}

async function coachSpeaks(session: Session, models: Models, card: string | null, say: Say): Promise<TurnResult> {
  const coach = await models.coach(messagesFor(session), say);
  if (coach.refused) {
    say("\n\n" + REFUSED);
    return { reply: REFUSED };
  }

  const said: string[] = [];
  if (coach.text.trim()) {
    session.lines.push({ speaker: "coach", text: coach.text.trim() });
    said.push(coach.text.trim());
  }
  if (coach.startRound) {
    const setup = coach.startRound.trim();
    session.lines.push({ speaker: "coach", text: setup });
    session.roundStart = session.lines.length - 1;
    // The break after it lets the setup be spoken while the member writes his opening.
    say("\n\n" + setup + "\n\n");
    const opening = await memberOpens(session, models);
    if (opening === null) {
      session.roundStart = null;
      session.lines.pop();
      return { reply: [...said, setup].join("\n\n"), card: coach.card };
    }
    session.lines.push({ speaker: "member", text: opening });
    said.push(setup, opening);
    say(opening);
  }
  if (!said.length) say(REFUSED);
  return { reply: said.join("\n\n") || REFUSED, card: coach.card };
}

/**
 * The skill's rule for a round closed because he crossed to Christ early ("If he crosses
 * to Christ early"), given again at the close, where the coach writes the debrief: with
 * only "as after any round", the coach quoted his words about Christ back and scored them.
 */
export const CROSSED_EARLY =
  " He crossed to Christ before the round's goal was met. Leave how he told the gospel out of the coaching " +
  "and the scores: do not quote or sum up what he said about Christ, do not say that he told the gospel, " +
  "went to Jesus or crossed over, and give no praise, correction or score for it, character included, " +
  "beyond what the skill itself lets you say about why the gospel waits. The chance he passed over still " +
  "counts: name it as any other miss, by the member's line he passed over and a wording that asks for the " +
  "member's reasons.";

export async function takeTurn(
  session: Session,
  text: string,
  models: Models,
  card: string | null,
  say: Say = () => {},
): Promise<TurnResult> {
  session.lines.push({ speaker: "trainee", text });
  const trainee = session.lines[session.lines.length - 1];

  if (session.roundStart === null) return coachSpeaks(session, models, card, say);

  const route = parseRoute(await models.router(roundTranscript(session), card));

  if (route.route === "hint") {
    trainee.text += note(
      `a hint is due now${route.asked ? ", because he asked for one" : ""}. ${route.note ?? ""} ` +
        "Give only the hint, as the skill's rules for hints direct, and send him back in. The round goes on.",
    );
    return { ...(await coachSpeaks(session, models, card, say)), route };
  }

  const line = await memberSpeaks(session, models, route);
  // The member's line is spoken at once, while the coach writes what follows a close.
  say(line);

  if (route.route === "close") {
    trainee.text += note(
      `the round is over (${route.kind ?? "closed"}). ${route.note ?? ""} The member has already answered him: ` +
        `"${line}". Step out as coach now, coach the round as after any round, and save his card.` +
        (route.kind === "crossed-early" ? CROSSED_EARLY : ""),
    );
    session.roundStart = null;
    say("\n\n");
    const coach = await models.coach(messagesFor(session), say);
    session.lines.push({ speaker: "member", text: line });
    if (coach.refused) return { reply: line, route };
    session.lines.push({ speaker: "coach", text: coach.text.trim() });
    return { reply: `${line}\n\n${coach.text.trim()}`, card: coach.card, route };
  }

  session.lines.push({ speaker: "member", text: line });
  return { reply: line, route };
}
