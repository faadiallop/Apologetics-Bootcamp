const UNAMBIGUOUS_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const UNBIASED_BYTE_LIMIT = 256 - (256 % UNAMBIGUOUS_ALPHABET.length);

export function generateCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const chars: string[] = [];
  let i = 0;
  while (chars.length < 16) {
    if (i === bytes.length) {
      crypto.getRandomValues(bytes);
      i = 0;
    }
    const b = bytes[i++];
    if (b < UNBIASED_BYTE_LIMIT) chars.push(UNAMBIGUOUS_ALPHABET[b % UNAMBIGUOUS_ALPHABET.length]);
  }
  return chars.join("").replace(/(.{4})(?=.)/g, "$1-");
}

export const normalizeCode = (typed: string): string => typed.toUpperCase().replace(/[^A-Z0-9]/g, "");

export async function hashCode(typed: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalizeCode(typed)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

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

export async function sealCode(code: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await sealKey(secret), new TextEncoder().encode(code));
  return toHex(iv) + ":" + toHex(new Uint8Array(body));
}

export async function openCode(sealed: string, secret: string): Promise<string | null> {
  try {
    const [iv, body] = sealed.split(":");
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromHex(iv) }, await sealKey(secret), fromHex(body));
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}
