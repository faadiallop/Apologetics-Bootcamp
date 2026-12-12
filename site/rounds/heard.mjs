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

export function heardLines(who, reply) {
  return byVoice(reply).map((p) => `${who}${p.member ? ", in the member's voice" : ""}: ${p.text}`).join("\n\n");
}
