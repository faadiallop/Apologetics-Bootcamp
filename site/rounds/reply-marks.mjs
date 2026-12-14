export function withoutSentenceMarks(text) {
  return text.replace(/<\/?member>/gi, "").replace(/[*_#`<>\[\]]/g, "").replace(/[.!?…\s]/g, "");
}

export function saysEnd(reply) {
  return !reply || /^\W*\[END\]\W*$/i.test(reply);
}
