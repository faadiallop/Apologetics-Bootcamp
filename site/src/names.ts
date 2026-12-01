// The trainees' names as salted hashes, for the privacy check on the public repo
// (measure/PLAN.md, section 3B, "Privacy"). The check knows names only this way: it asks
// GET /api/name-hashes each time it runs, and looks for a listed name in what a pull
// request adds. measure/names.py hashes the text it reads the same way, and the two are
// kept in step by one shared test vector, measure/name-vector.json.
//
// A name is hashed whole, as its words in order: accents and case dropped, text in
// brackets left out ("Sam (from church)"), a possessive 's dropped, at most five words.

/** The site's own rows, never a trainee's name: the owner's row and the site round's invites. */
const SKIP = new Set(["owner (you)", "site round"]);
const MAX_WORDS = 5;
const DIGITS = 16;
const WORD = /\p{L}+(?:'\p{L}+)*/gu;
const BRACKETS = /\([^)]*\)|\[[^\]]*\]/g;

/** The words of a text, in lower case, with accents and a possessive 's removed. */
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

/** A fresh salt, unless one is given, and one hash per listed name, sorted. */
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
