import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// A group's response bank and its SOP's "Their answers" section: all the member may draw on in practice. A round
// that gives this to the grader (**Grader holds the group's material:** yes) lets it tell a verse, source or fact
// the material does not give from one it does.
const SOPS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "apologetics-boot-camp", "sops");
const HEAD = "### B′. Their answers";

export function groupMaterial(group) {
  const dir = join(SOPS, group);
  const files = readdirSync(dir);
  const bank = readFileSync(join(dir, files.find((f) => f.startsWith("20-response-bank-"))), "utf8").trim();
  const sop = readFileSync(join(dir, files.find((f) => /^1\d-/.test(f))), "utf8");
  const body = sop.slice(sop.indexOf(HEAD) + HEAD.length);
  const end = body.search(/^#{1,3} /m);
  const answers = HEAD + (end < 0 ? body : body.slice(0, end));
  return `The group's response bank:\n\n${bank}\n\nThe group's "Their answers":\n\n${answers.trim()}`;
}
