// The member never says his own name (prompts/practice-on-the-site.md, step 3). Told so, the member of the icon
// veneration practice still called the trainee by it in every reply of two tries ("I'd look to the Church for that,
// Tom", run 50942009594), and spoke of himself by it ("Andriy's wife is waiting with the car", run 50939845821). So
// the website takes his own name out of his lines: as a word of address it goes, and as "Tom's" it becomes "my".
// The reply is passed on as it streams, holding back only a tail that could still become his name.

const MARK_OPEN = "<member>";
const MARK_CLOSE = "</member>";
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The member's name, from the first reply's "Here's Tom". */
export function memberName(firstReply: string): string | null {
  return firstReply.match(/\bHere's ([A-Z][a-z'\u2019-]{1,20})\b/)?.[1] ?? null;
}

function cleanLine(line: string, name: string): string {
  const n = escape(name);
  let out = line
    .replace(new RegExp(`\\b${n}['\u2019]s\\b`, "g"), "my")
    .replace(new RegExp(`,\\s*${n}\\b(?=\\s*[.,!?…;:])`, "g"), "")
    .replace(new RegExp(`\\s+${n}(?=\\.\\.\\.|…)`, "g"), "")
    .replace(new RegExp(`(^|[.!?…]\\s+)${n},\\s*(\\p{Ll})?`, "gu"), (_, before: string, c?: string) => before + (c ? c.toUpperCase() : ""));
  return out;
}

/** The reply with the member's own name taken out of his lines. */
export function withoutOwnName(text: string, name: string | null): string {
  if (!name) return text;
  let out = "", at = 0;
  for (;;) {
    const open = text.indexOf(MARK_OPEN, at);
    if (open < 0) return out + text.slice(at);
    const start = open + MARK_OPEN.length;
    const close = text.indexOf(MARK_CLOSE, start);
    const end = close < 0 ? text.length : close;
    out += text.slice(at, start) + cleanLine(text.slice(start, end), name);
    if (close < 0) return out;
    at = close;
  }
}

/** Where the tail of the text might still become his name, or a mark: held back until it is known. */
function heldFrom(text: string, name: string): number {
  const window = name.length + 12;
  for (let p = Math.max(0, text.length - window); p < text.length; p++) {
    const tail = text.slice(p);
    const prefixOf = (whole: string) => whole.startsWith(tail);
    const words = tail.replace(/^,?\s*/, "");
    const couldBeName = (name + "'s ").startsWith(words) || (name + "\u2019s ").startsWith(words) || (name + "...").startsWith(words)
      || new RegExp(`^${escape(name)},\\s*$`).test(words) || (name + ",").startsWith(words);
    if ((/^[,\s<]/.test(tail) && (couldBeName || prefixOf(MARK_OPEN) || prefixOf(MARK_CLOSE))) || (p > 0 && /[\s>]/.test(text[p - 1]) && couldBeName))
      return backOverName(text, p, name);
  }
  return text.length;
}

/** A held tail that starts just after his name (", T…") holds the name too, since what follows decides it. */
function backOverName(text: string, p: number, name: string): number {
  const pattern = new RegExp(`(?:,?\\s*)${escape(name)}\\s*$`);
  for (let before = text.slice(0, p).match(pattern); before; before = text.slice(0, p).match(pattern)) p -= before[0].length;
  return p;
}

/** Passes the reply on as it comes, with the member's own name taken out of his lines. */
export function ownNameFilter(say: (text: string) => void, name: string | null) {
  let all = "", sent = 0;
  return {
    push(delta: string) {
      if (!name) return say(delta);
      all += delta;
      const safe = withoutOwnName(all.slice(0, heldFrom(all, name)), name);
      if (safe.length > sent) {
        say(safe.slice(sent));
        sent = safe.length;
      }
    },
    flush() {
      if (!name) return;
      const out = withoutOwnName(all, name);
      if (out.length > sent) say(out.slice(sent));
      sent = out.length;
    },
  };
}
