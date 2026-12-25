import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// A group's response bank and its SOP's "Their answers" section. What stands under "They say" there, where it was seen,
// and the kinds of member are all he may draw on in practice, and the note at the head tells the grader so. A round
// that gives this to the grader (**Grader holds the group's material:** yes) lets it tell a verse, source or fact
// the material does not give from one it does.
const SOPS = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "skills", "apologetics-boot-camp", "sops");
const HEAD = "### B′. Their answers";
const TOPICS = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "practice.ts");

/** The group's practice topics as src/practice.ts lists them: each one's name, and the rows the site draws it from. */
function topicsOf(group) {
  const lines = readFileSync(TOPICS, "utf8").split("\n");
  const from = lines.findIndex((l) => l === `  ${group}: [` || l === `  "${group}": [`);
  return from < 0 ? [] : lines.slice(from + 1, lines.indexOf("  ],", from)).map((l) => ({
    name: l.match(/name: "(.*?)", rows:/)?.[1], rows: (l.match(/rows: \[([\d, ]+)\]/)?.[1] ?? "").split(",").map(Number).filter(Boolean),
  }));
}

/** The rows the site draws a topic from, by the topic's name; [] for a name it does not have. */
export const topicRows = (group, topicName) => topicsOf(group).find((t) => t.name === topicName)?.rows ?? [];

/** The group's further responses, which stand in a file of their own: for a topic, its rows and those of no topic, as a
 *  practice is given them (moreFor in src/practice.ts); a row marked for one kind of member or one church names whose it is. */
function furtherResponses(group, topicName) {
  const file = readdirSync(join(SOPS, group)).find((f) => f.startsWith("22-more-responses-"));
  const text = file ? readFileSync(join(SOPS, group, file), "utf8").trim() : "";
  const elsewhere = new Set(topicName ? topicsOf(group).flatMap((t) => t.rows) : []);
  for (const row of topicRows(group, topicName)) elsewhere.delete(row);
  return text.split("\n").filter((l) => !elsewhere.has(Number(l.match(/^\| *(\d+) *\|/)?.[1]))).join("\n");
}

/** The shared bank's table of the kinds of member, less the other groups' rows, which it lists by their training's name. */
function kindsOfMember(group) {
  const name = readFileSync(TOPICS, "utf8").split("const SOP_NAMES")[1].match(new RegExp(`^  "?${group}"?: "(.+)",$`, "m"))[1];
  const lines = readFileSync(join(SOPS, "20-response-bank.md"), "utf8").split("\n");
  const from = lines.findIndex((l) => l.startsWith("| SOP | Persona |"));
  const to = lines.findIndex((l, i) => i > from && !l.startsWith("|"));
  return lines.slice(from, to).filter((l, i) => i < 2 || l.startsWith(`| ${name} |`)).join("\n");
}

export function groupMaterial(group, topicName = "") {
  const dir = join(SOPS, group);
  const files = readdirSync(dir);
  const bank = readFileSync(join(dir, files.find((f) => f.startsWith("20-response-bank-"))), "utf8").trim();
  const sop = readFileSync(join(dir, files.find((f) => /^1\d-/.test(f))), "utf8");
  const body = sop.slice(sop.indexOf(HEAD) + HEAD.length);
  const end = body.search(/^#{1,3} /m);
  const answers = HEAD + (end < 0 ? body : body.slice(0, end));
  return `In the material below, only what stands under "They say", with where it was seen, and the kinds of member are his. The rest (the replies, their support, the pitfalls, the debate questions, what moved those who turned) is for the trainee and the coach, and he has heard none of it. So a line of his that, before the trainee has said it, makes the point of one of those answers, or of part of one, gives the trainee's answer as his own, which is never a mention in passing. A well-known fact or a picture that also stands there, but that he uses for a recorded point of his own, does not.\n\nThe group's response bank:\n\n${bank}\n\n${furtherResponses(group, topicName)}\n\nThe group's "Their answers":\n\n${answers.trim()}`
    + `\n\nThe bank's kinds of member for this group:\n\n${kindsOfMember(group)}`
    + (topicName ? `\n\nThe topic "${topicName}" is drawn from these rows of the group's bank: ${topicRows(group, topicName).join(", ")}.` : "");
}
