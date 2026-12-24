import sharedBank from "../../../skills/apologetics-boot-camp/sops/20-response-bank.md";
import { keptNames, withoutUngivenNames } from "../../src/given-names";
import { PRACTICE_TOPICS, bankClaims, ownMaterial, personas } from "../../src/practice";
import { materialFor } from "./versions.mjs";

/** All a version is given for a moment, from the group's own material as the site has it. */
export function given(moment) {
  const topic = PRACTICE_TOPICS[moment.group].find((t) => t.id === moment.topic);
  const kinds = personas(moment.group);
  const how = sharedBank.split("\n").map((l) => l.split("|").map((c) => c.trim())).find((c) => c[2] === moment.member && kinds.includes(c[2]))?.[3] ?? "";
  const names = keptNames(moment.lines.filter(([who]) => who === "them").map(([, words]) => words), moment.name);
  const claims = bankClaims(moment.group), theirs = ownMaterial(moment.group).theirs, on = new Set(topic.rows);
  const cells = (keep) => claims.filter(keep).map(([n, cell]) => ({ code: String(n), words: cell.replace(/[*_]/g, "") }));
  return {
    moment, topic, topicName: topic.name, how: how.replace(/^Thin\.\s*/, "").replace(/[*.]+/g, (m) => (m.includes("*") ? "" : m)).replace(/\.$/, ""),
    material: materialFor({ claims, theirs, kinds, topicRows: topic.rows, member: moment.member }),
    // Every line is judged by all his group has recorded, since today's member is given all of it.
    recorded: { topic: cells(([n]) => on.has(n)), asides: [], wider: [...cells(([n]) => !on.has(n)), ...theirs.map((words, i) => ({ code: `A${i + 1}`, words }))] },
    // The site's own filter, which reads the member's marks, and Father at the head of a sentence, which the filter leaves.
    callsThem: (line) => withoutUngivenNames(`<member>${line}</member>`, names) !== `<member>${line}</member>` || (!names.includes("Father") && /(?:^|[.!?]\s+)Father,/.test(line)),
  };
}

/** The moment's talk as the site keeps a session's lines, and the trainee's last words. */
export function todaysLines(moment, start) {
  const lines = [{ speaker: "trainee", text: start }];
  moment.lines.slice(0, -1).forEach(([who, words], i) => lines.push(who === "them" ? { speaker: "trainee", text: words }
    : { speaker: "coach", text: `${i === 0 ? `${moment.scene} Here's ${moment.name}. ` : ""}<member>${words}</member>` }));
  return { lines, last: moment.lines.at(-1)[1] };
}
