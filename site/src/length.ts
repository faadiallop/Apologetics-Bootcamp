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
