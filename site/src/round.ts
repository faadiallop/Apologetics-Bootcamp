type SpeakerOfSessionsStoredBeforeOneCoach = "member";
export type Speaker = "trainee" | "coach" | SpeakerOfSessionsStoredBeforeOneCoach;

export interface Line {
  speaker: Speaker;
  text: string;
}

export interface SessionState {
  lines: Line[];
  roundStart: number | null;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export function coachMessages(state: SessionState): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const line of state.lines) {
    const role = line.speaker === "trainee" ? "user" : "assistant";
    const last = out[out.length - 1];
    if (last && last.role === role) last.content += "\n\n" + line.text;
    else out.push({ role, content: line.text });
  }
  return out;
}
