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

/**
 * A round's transcript as one who reads it is given it, with the names it calls the two by. A line that is neither's,
 * the one at the break, stands as it is.
 */
export function heardTranscript(transcript, trainee, site) {
  return transcript.map((l) => (l.speaker === "trainee" ? `${trainee}: ${l.text}` : l.speaker === "break" ? l.text : heardLines(site, l.text))).join("\n\n");
}

export function heardLines(who, reply) {
  return byVoice(reply).map((p) => `${who}${p.member ? ", in the member's voice" : ""}: ${p.text}`).join("\n\n");
}
