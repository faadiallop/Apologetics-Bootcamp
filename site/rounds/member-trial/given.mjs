import sharedBank from "../../../skills/apologetics-boot-camp/sops/20-response-bank.md";
import { keptNames, withoutUngivenNames } from "../../src/given-names";
import { withoutOwnName } from "../../src/member-name";
import { PRACTICE_TOPICS, bankClaims, furtherRows, moreFor, ownMaterial, personas, saidBy } from "../../src/practice";
import { materialFor } from "./versions.mjs";

/** All a version is given for a moment, from the group's own material as the site has it. */
export function given(moment) {
  const listed = PRACTICE_TOPICS[moment.group].find((t) => t.id === moment.topic);
  const topic = { ...listed, more: moreFor(moment.group, listed, moment.member) };
  const kinds = personas(moment.group);
  const how = sharedBank.split("\n").map((l) => l.split("|").map((c) => c.trim())).find((c) => c[2] === moment.member && kinds.includes(c[2]))?.[3] ?? "";
  const names = keptNames(moment.lines.filter(([who]) => who === "them").map(([, words]) => words), moment.name);
  // As the site gives them to today's member: his group's bank, and of its further responses those for this practice.
  const more = Object.values(topic.more).flat(), left = new Set(furtherRows(moment.group).filter((n) => !more.includes(n)));
  const claims = bankClaims(moment.group).filter(([n]) => !left.has(n)), theirs = ownMaterial(moment.group).theirs, on = new Set(topic.rows);
  const says = saidBy(moment.group, moment.member);
  const cells = (keep) => claims.filter(keep).map(([n, cell]) => ({ code: String(n), words: cell.replace(/[*_]/g, "") }));
  return {
    moment, topic, topicName: topic.name, how: how.replace(/^Thin\.\s*/, "").replace(/[*.]+/g, (m) => (m.includes("*") ? "" : m)).replace(/\.$/, ""),
    material: materialFor({ mine: claims.filter(([n]) => says(n)), theirs, topicRows: topic.rows }),
    // Every line is judged by all his group has recorded, since today's member is given all of it.
    recorded: { topic: cells(([n]) => on.has(n)), asides: [], wider: [...cells(([n]) => !on.has(n)), ...theirs.map((words, i) => ({ code: `A${i + 1}`, words }))] },
    // A line as the site lets it be heard, and whether it calls them by a name or title not given: the site's own filters, which
    // read the member's marks, and Father at the head of a sentence, which they leave.
    heard: (line) => { const said = withoutUngivenNames(withoutOwnName(`<member>${line}</member>`, moment.name), names); return said.slice(8, -9).trim(); },
    callsThem: (line) => withoutUngivenNames(`<member>${line}</member>`, names) !== `<member>${line}</member>` || (!names.includes("Father") && /(?:^|[.!?]\s+)Father,/.test(line)),
  };
}

/** The moment's talk as the site has it said: his lines as written, each played as a coach's reply through the site's own
 *  turns, so that the session holds the notes and marks a live talk holds; then the trainee's last words. */
export async function playTalk(session, moment, start, takeTurn) {
  let asked = start;
  for (const [i, [who, words]] of moment.lines.slice(0, -1).entries()) {
    if (who === "them") { asked = words; continue; }
    const reply = { text: `${i === 0 ? `${moment.scene} Here's ${moment.name}. ` : ""}<member>${words}</member>`, ...(i === 0 ? { roundStarted: true } : {}) };
    await takeTurn(session, asked, { coach: async () => reply });
  }
  return moment.lines.at(-1)[1];
}
