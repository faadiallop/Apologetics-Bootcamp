// Whether a reply so far holds a whole sentence, when the page's voice can begin. It is cut where the page cuts a reply
// to speak it (public/index.html, SENTENCE_END and MEMBER_MARK): at the mark that ends a sentence and the space after
// it, or where the member's words begin or end.
const SENTENCE_END = /[.!?…]+["')”’]*\s/;
const MEMBER_MARK = /<\/?member>/i;

export function holdsWholeSentence(said: string): boolean {
  return said.split(MEMBER_MARK).some((part, i, parts) => {
    const words = part.replace(/[*_#`<>[\]]/g, "");
    return /[\p{L}\p{N}]/u.test(words) && (i < parts.length - 1 || SENTENCE_END.test(words));
  });
}
