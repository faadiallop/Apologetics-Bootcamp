// What a call cost, in micro-dollars, from the token counts the API reports.
// Prices are USD per million tokens (list prices, Nov 2026). Check them against
// https://platform.claude.com/docs/en/about-claude/pricing when a model changes.

export interface Price {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  /** Writing to the one-hour cache, which the coach's materials are kept in (anthropic.ts). */
  cacheWriteHour: number;
}

// One model answers every turn (engine.ts). Haiku is priced below so that the coach can be moved
// to it by changing this one line, once the conversation tests show it coaches as well.
export const COACH_MODEL = "claude-sonnet-5-5";

const PRICES: Record<string, Price> = {
  // Cache writes are 1.25x input for the 5-minute cache and 2x for the one-hour cache.
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5, cacheWriteHour: 4 },
  // Haiku's cache prices are assumed at the usual ratios (0.1x read, 1.25x and 2x write).
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, cacheWriteHour: 0.2 },
};

// A model this table doesn't know (a fallback model, say) is charged at the dearest
// rate here, so the quotas err on the side of stopping early.
const UNKNOWN: Price = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5, cacheWriteHour: 8 };

export interface Usage {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  /** The same writes split by how long they are kept. Without it, every write is priced as a 5-minute one. */
  cache_creation?: { ephemeral_1h_input_tokens?: number | null } | null;
}

// Hearing is paid for by the minute of sound heard, by two models on Workers AI at once (list prices,
// Nov 2026): Whisper large-v3-turbo, $0.000513, and Smart Turn v2, $0.000338. The first 10,000
// "neurons" a day are free, which this leaves out, so the limits err on the side of stopping early.
// Check them against https://developers.cloudflare.com/workers-ai/platform/pricing/ when a model changes.
export const HEAR_USD_PER_MINUTE = 0.000513 + 0.000338;

/** What hearing this many seconds of the trainee's voice cost, in micro-dollars. */
export function hearCostMicros(seconds: number): number {
  return Math.ceil((seconds / 60) * HEAR_USD_PER_MINUTE * 1_000_000);
}

// Streamed hearing (HEARING = "flux", src/stream.ts) is paid for by the minute of audio streamed to
// Deepgram Flux on Workers AI, silence included: $0.0077 a minute over a WebSocket (list price, read
// Dec 1, 2026 at https://developers.cloudflare.com/workers-ai/models/flux/).
export const STREAM_USD_PER_MINUTE = 0.0077;
/** Bytes of 16-bit audio at 16 kHz in one second. */
const STREAM_BYTES_PER_SECOND = 32_000;

/** What streaming this many bytes of the trainee's voice cost, in micro-dollars. */
export function streamCostMicros(bytes: number): number {
  return Math.ceil(((bytes / STREAM_BYTES_PER_SECOND) * STREAM_USD_PER_MINUTE * 1_000_000) / 60);
}

export function costMicros(model: string, usage: Usage): number {
  const p = PRICES[model] ?? UNKNOWN;
  const written = usage.cache_creation_input_tokens ?? 0;
  const writtenForAnHour = Math.min(written, usage.cache_creation?.ephemeral_1h_input_tokens ?? 0);
  // tokens x (USD per million tokens) = micro-dollars
  return Math.ceil(
    (usage.input_tokens ?? 0) * p.input +
      (usage.output_tokens ?? 0) * p.output +
      (usage.cache_read_input_tokens ?? 0) * p.cacheRead +
      (written - writtenForAnHour) * p.cacheWrite +
      writtenForAnHour * p.cacheWriteHour,
  );
}
