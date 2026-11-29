// Invite codes. The site checks a code against its hash. It also keeps each new code sealed
// (AES-GCM, keyed from the owner's token), so the owner's page can show it again. The database
// alone never holds a code that works; reading one needs the owner's token as well.

// No 0, O, 1, I or L, which are easily confused when a code is read out or copied by hand.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** A new code such as "K7MP-2QXR-9TDN-4HVC": 16 characters, about 79 bits. */
export function generateCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  // 248 is the largest multiple of 31 below 256, so no letter is likelier than another.
  const chars: string[] = [];
  let i = 0;
  while (chars.length < 16) {
    if (i === bytes.length) {
      crypto.getRandomValues(bytes);
      i = 0;
    }
    const b = bytes[i++];
    if (b < 248) chars.push(ALPHABET[b % ALPHABET.length]);
  }
  return chars.join("").replace(/(.{4})(?=.)/g, "$1-");
}

/** A code as typed: any case, with or without its hyphens or spaces. */
export const normalizeCode = (typed: string): string => typed.toUpperCase().replace(/[^A-Z0-9]/g, "");

export async function hashCode(typed: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalizeCode(typed)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compare two strings without stopping at the first difference. */
export function same(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sealKey(secret: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("invite-codes|" + secret));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

const toHex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const fromHex = (h: string) => new Uint8Array(h.match(/../g)?.map((x) => parseInt(x, 16)) ?? []);

/** A code sealed for storage: a fresh 12-byte nonce, a colon, then the encrypted code, all in hex. */
export async function sealCode(code: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await sealKey(secret), new TextEncoder().encode(code));
  return toHex(iv) + ":" + toHex(new Uint8Array(body));
}

/** The code inside a sealed one, or null when it cannot be opened (the owner's token changed, or the text is damaged). */
export async function openCode(sealed: string, secret: string): Promise<string | null> {
  try {
    const [iv, body] = sealed.split(":");
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromHex(iv) }, await sealKey(secret), fromHex(body));
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}
