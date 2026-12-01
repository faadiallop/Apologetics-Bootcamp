// The shape of a session's conversation.

// "member" is kept for sessions stored before one coach answered every turn, when another model
// played the member. The coach now speaks the member's lines himself, so new lines are "coach".
export type Speaker = "trainee" | "coach" | "member";

export interface Line {
  speaker: Speaker;
  text: string;
}

export interface SessionState {
  lines: Line[];
  /** Index in `lines` of the coach's turn that began the round in progress, or null between rounds. */
  roundStart: number | null;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/**
 * The whole session as the coach's model sees it: the trainee is the user, and
 * everything else is the assistant. Neighbouring lines by one side are joined,
 * because the API wants the two sides to alternate.
 */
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
