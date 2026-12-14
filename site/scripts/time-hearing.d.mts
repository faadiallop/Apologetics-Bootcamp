export const PAUSE_MS: number;
export const MORE_MS: number;
export function speechSpans(pcm: Int16Array): [number, number][];
export interface Server { base: string; token: string }
export interface Timing { waitMs: number | null; text: string; cut: boolean }
export function whisper(pcm: Int16Array, server: Server): Promise<Timing>;
export function streamed(pcm: Int16Array, server: Server, aheadMs?: number): Promise<Timing>;
