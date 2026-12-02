// How long a reply is, in words and in sentences, for the turn's log line.
// The skill's own rule: a full stop, question mark or exclamation mark ends a sentence.
// A run of them ("?!", "...") ends one sentence, and a closing quote or bracket after it
// belongs to that sentence. A full stop inside a number ("3.5") ends nothing, since a
// sentence ends only before a space or the end of the reply. "…" marks a pause, not an end.
// Words left after the last mark count as one more sentence.
// The marks round the member's words (prompts/coach-on-the-site.md) are never heard, so they are
// taken out first: they are not words, and a sentence that ends just before one still ends.

export interface Length {
  words: number;
  sentences: number;
}

const END = /[.?!]+["'”’)\]]*(?=\s|$)/g;

export function lengthOf(reply: string): Length {
  const text = reply.replace(/<\/?member>/gi, " ");
  const words = (text.match(/\S+/g) ?? []).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  let sentences = 0;
  let last = 0;
  for (const m of text.matchAll(END)) {
    if (/[\p{L}\p{N}]/u.test(text.slice(last, m.index))) sentences++;
    last = m.index + m[0].length;
  }
  if (/[\p{L}\p{N}]/u.test(text.slice(last))) sentences++;
  return { words, sentences };
}
