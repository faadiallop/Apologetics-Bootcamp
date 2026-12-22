export type CheckRead = { answer: boolean | null; his: string | null; theirs: string | null };
export const REPLY_SLOT: string;
export function readCheck(text: string | null | undefined): CheckRead;
export function confirmedReply(check: CheckRead | null | undefined, point: string, lines: string[]): string | null;
export function pointIsJoined(point: string, lines: string[]): boolean;
