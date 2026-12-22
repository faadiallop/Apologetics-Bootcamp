export function withoutSentenceMarks(text: string): string;
export function saysEnd(reply: string | null | undefined): boolean;
export function unheardReply(replies: string[], spoken: string[], spokenForm?: (text: string) => string): { turn: number; reply: string } | null;
