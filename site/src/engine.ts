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

export interface Models {
  coach(messages: ChatMessage[]): Promise<CoachReply>;
  router(roundSoFar: string, card: string | null): Promise<string>;
  member(roundSoFar: string, route: Route): Promise<string>;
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
  "Say only his first words, as he would say them aloud: no notes on the persona, the bank or a row, no reasoning, no name before the line.";

// Words that only the member's private notes carry: the persona, the bank, a row, the plan for the line.
const NOTES = /\b(persona|bank|rows?\s*\d*|opening line|opening row|I'll use|I will use|I open as|I'll open|no name prefix|the setup)\b/i;

/** Take a name label ("Yusuf:") and wrapping quotes off the member's line. */
export function cleanLine(text: string): string {
  const t = text.trim().replace(/^[A-Z][\w' -]{0,30}:\s*(?=["“'])/, "");
  return t.replace(/^["“]([\s\S]*)["”]$/, "$1").trim();
}

/** The member's opening, or null when it still reads as notes after one more try. */
async function memberOpens(session: Session, models: Models): Promise<string | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const line = cleanLine(await models.member(roundTranscript(session), { route: "member", note: OPENING_NOTE }));
    if (line && !NOTES.test(line)) return line;
  }
  return null;
}

async function coachSpeaks(session: Session, models: Models, card: string | null): Promise<TurnResult> {
  const coach = await models.coach(messagesFor(session));
  if (coach.refused) return { reply: REFUSED };

  const said: string[] = [];
  if (coach.text.trim()) {
    session.lines.push({ speaker: "coach", text: coach.text.trim() });
    said.push(coach.text.trim());
  }
  if (coach.startRound) {
    const setup = coach.startRound.trim();
    session.lines.push({ speaker: "coach", text: setup });
    session.roundStart = session.lines.length - 1;
    const opening = await memberOpens(session, models);
    if (opening === null) {
      session.roundStart = null;
      session.lines.pop();
      return { reply: [...said, setup].join("\n\n"), card: coach.card ?? card ?? undefined };
    }
    session.lines.push({ speaker: "member", text: opening });
    said.push(setup, opening);
  }
  return { reply: said.join("\n\n") || REFUSED, card: coach.card ?? card ?? undefined };
}

export async function takeTurn(
  session: Session,
  text: string,
  models: Models,
  card: string | null,
): Promise<TurnResult> {
  session.lines.push({ speaker: "trainee", text });
  const trainee = session.lines[session.lines.length - 1];

  if (session.roundStart === null) return coachSpeaks(session, models, card);

  const route = parseRoute(await models.router(roundTranscript(session), card));

  if (route.route === "hint") {
    trainee.text += note(
      `a hint is due now${route.asked ? ", because he asked for one" : ""}. ${route.note ?? ""} ` +
        "Give only the hint, as the skill's rules for hints direct, and send him back in. The round goes on.",
    );
    return { ...(await coachSpeaks(session, models, card)), route };
  }

  const line = (await models.member(roundTranscript(session), route)).trim();

  if (route.route === "close") {
    trainee.text += note(
      `the round is over (${route.kind ?? "closed"}). ${route.note ?? ""} The member has already answered him: ` +
        `"${line}". Step out as coach now, coach the round as after any round, and save his card.`,
    );
    session.roundStart = null;
    const coach = await models.coach(messagesFor(session));
    session.lines.push({ speaker: "member", text: line });
    if (coach.refused) return { reply: line, route };
    session.lines.push({ speaker: "coach", text: coach.text.trim() });
    return { reply: `${line}\n\n${coach.text.trim()}`, card: coach.card ?? card ?? undefined, route };
  }

  session.lines.push({ speaker: "member", text: line });
  return { reply: line, route };
}
