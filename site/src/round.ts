type SpeakerOfSessionsStoredBeforeOneCoach = "member";
export type Speaker = "trainee" | "coach" | SpeakerOfSessionsStoredBeforeOneCoach;

export interface Line {
  speaker: Speaker;
  text: string;
  // The coach's reply that his written card was saved with.
  saved?: true;
  // His words that the coach refused: they stay saved, and no request holds them again (blueprint #391, D5).
  refused?: true;
}

export interface SessionState {
  lines: Line[];
  roundStart: number | null;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const SITE_NOTE = /\s*\[Site note, not said by the trainee:[^\]]*\]/g;

/** Their words in a saved line of theirs, less the site's notes folded into it, which may quote the member. */
export const withoutSiteNotes = (line: string): string => line.replace(SITE_NOTE, "");

export function coachMessages(state: SessionState): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const line of state.lines) {
    if (line.refused) continue;
    const role = line.speaker === "trainee" ? "user" : "assistant";
    const last = out[out.length - 1];
    if (last && last.role === role) last.content += "\n\n" + line.text;
    else out.push({ role, content: line.text });
  }
  return out;
}
