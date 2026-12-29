const SENTENCE_END = /[.!?…]+["')”’]*\s/;
const MEMBER_MARK = /<\/?member>/i;

export function holdsWholeSentence(said: string): boolean {
  return said.split(MEMBER_MARK).some((part, i, parts) => {
    const words = part.replace(/[*_#`<>[\]]/g, "");
    return /[\p{L}\p{N}]/u.test(words) && (i < parts.length - 1 || SENTENCE_END.test(words));
  });
}
