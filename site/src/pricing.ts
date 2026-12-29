export interface Price {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  cacheWriteHour: number;
}

// ahead: what a reply cost that was begun before the end of his answer and then thrown away (blueprint #554, D2).
export const USAGE_ROLES = ["coach", "listen", "ahead"] as const;
export type UsageRole = (typeof USAGE_ROLES)[number];
export const LEGACY_USAGE_ROLES = ["router", "member"] as const;

const PRICES: Record<string, Price> = {
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5, cacheWriteHour: 4 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, cacheWriteHour: 0.2 },
};

const DEAREST_PRICE_FOR_AN_UNKNOWN_MODEL: Price = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5, cacheWriteHour: 8 };

export interface Usage {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_creation?: { ephemeral_1h_input_tokens?: number | null } | null;
}

export const HEAR_USD_PER_MINUTE = 0.000513 + 0.000338;

export function hearCostMicros(seconds: number): number {
  return Math.ceil((seconds / 60) * HEAR_USD_PER_MINUTE * 1_000_000);
}

export const STREAM_USD_PER_MINUTE = 0.0077;
const STREAM_BYTES_PER_SECOND = 32_000;

export function streamCostMicros(bytes: number): number {
  return Math.ceil(((bytes / STREAM_BYTES_PER_SECOND) * STREAM_USD_PER_MINUTE * 1_000_000) / 60);
}

export function costMicros(model: string, usage: Usage): number {
  // Claude Code may add a date to a model's name, so a model is priced by how its name begins.
  const p = Object.entries(PRICES).find(([name]) => model === name || model.startsWith(name + "-"))?.[1] ?? DEAREST_PRICE_FOR_AN_UNKNOWN_MODEL;
  const written = usage.cache_creation_input_tokens ?? 0;
  const writtenForAnHour = Math.min(written, usage.cache_creation?.ephemeral_1h_input_tokens ?? 0);
  return Math.ceil(
    (usage.input_tokens ?? 0) * p.input +
      (usage.output_tokens ?? 0) * p.output +
      (usage.cache_read_input_tokens ?? 0) * p.cacheRead +
      (written - writtenForAnHour) * p.cacheWrite +
      writtenForAnHour * p.cacheWriteHour,
  );
}
