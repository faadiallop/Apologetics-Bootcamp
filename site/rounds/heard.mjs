const MARK = /<(\/?)member>/gi;

export function byVoice(reply) {
  const parts = [];
  let member = false, from = 0;
  const push = (text) => { if (text.trim()) parts.push({ member, text: text.trim() }); };
  for (const m of reply.matchAll(MARK)) {
    push(reply.slice(from, m.index));
    member = !m[1];
    from = m.index + m[0].length;
  }
  push(reply.slice(from));
  return parts;
}

/** How long a trainee takes to hear a reply out and then say a line: three words a second, and a second for the hearing to
 *  be sure that the line is over. */
export const talkMs = (reply, line) => ((`${reply.replace(MARK, " ")} ${line}`.match(/\S+/g) ?? []).length / 3 + 1) * 1000;

export function heardLines(who, reply) {
  return byVoice(reply).map((p) => `${who}${p.member ? ", in the member's voice" : ""}: ${p.text}`).join("\n\n");
}
