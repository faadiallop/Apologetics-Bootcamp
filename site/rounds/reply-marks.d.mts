export function withoutSentenceMarks(text: string): string;
export function saysEnd(reply: string | null | undefined): boolean;
export function unheardReply(replies: string[], spoken: string[]): { turn: number; reply: string } | null;
