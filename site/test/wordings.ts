import { WORDINGS } from "../src/ending";
import type { Frame } from "../src/ending";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A pattern for any of a frame's wordings, said with these parts (src/ending.ts picks one). */
export function oneOf(frame: Frame, ...args: string[]): string {
  const ways = WORDINGS[frame] as ((...a: string[]) => string)[];
  return `(?:${ways.map((w) => escape(w(...args))).join("|")})`;
}

export const said = (...pieces: string[]) => new RegExp(pieces.join(" "));
