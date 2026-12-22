export function withoutSentenceMarks(text) {
  return text.replace(/<\/?member>/gi, "").replace(/[*_#`<>\[\]]/g, "").replace(/[.!?…\s]/g, "");
}

export function saysEnd(reply) {
  return !reply || /^\W*\[END\]\W*$/i.test(reply);
}

/** The first reply whose opening was not heard, as { turn, reply } (turn counted from 1), or null when every reply's
 *  first 40 marks were. "Every reply was spoken" failed three times in runs 51051093906 and 51065757865 and named no
 *  reply, so the cause could not be read from the round. spokenForm: the page's own (public/index.html), which says
 *  "Isaiah 53:12" as "Isaiah 53, verse 12" and drops brackets, so that a reply heard whole is not counted unheard. */
export function unheardReply(replies, spoken, spokenForm = (text) => text) {
  const heard = withoutSentenceMarks(spoken.join(" "));
  const at = replies.findIndex((r) => r.trim() && !heard.includes(withoutSentenceMarks(spokenForm(r)).slice(0, 40)));
  return at < 0 ? null : { turn: at + 1, reply: replies[at] };
}
