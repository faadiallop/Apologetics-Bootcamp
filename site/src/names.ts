const SKIP = new Set(["owner (you)", "site round"]);
const MAX_WORDS = 5;
const DIGITS = 16;
const WORD = /\p{L}+(?:'\p{L}+)*/gu;
const BRACKETS = /\([^)]*\)|\[[^\]]*\]/g;

export function words(text: string): string[] {
  const plain = text.replace(/’/g, "'").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  return (plain.match(WORD) ?? []).map((w) => (w.endsWith("'s") ? w.slice(0, -2) : w));
}

async function digest(salt: string, phrase: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(salt), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(phrase)));
  return [...mac].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, DIGITS);
}

export async function nameHashes(names: string[], salt?: string): Promise<{ salt: string; hashes: string[] }> {
  salt ??= [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const hashes = new Set<string>();
  for (const name of names) {
    if (SKIP.has(name.trim().toLowerCase())) continue;
    const w = words(name.replace(BRACKETS, " "));
    if (w.length) hashes.add(await digest(salt, w.slice(0, MAX_WORDS).join(" ")));
  }
  return { salt, hashes: [...hashes].sort() };
}
