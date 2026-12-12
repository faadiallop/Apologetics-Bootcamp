// A reply as the trainee hears it. On the site the coach puts the member's words between <member>
// and </member>, and the page speaks them in a voice of their own (speaker() in public/index.html).
// A transcript shows each voice on its own line, so that whoever reads it hears what he heard.

const MARK = /<(\/?)member>/gi;

/** The reply in the order it is spoken: [{ member, text }], with the marks gone and empty parts left out. */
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

/** One transcript line for each voice: `who` names the speaker in the coach's voice. */
export function heardLines(who, reply) {
  return byVoice(reply).map((p) => `${who}${p.member ? ", in the member's voice" : ""}: ${p.text}`).join("\n\n");
}
