import type { GroupId } from "./card";
import { GROUPS, theirAnswers } from "./materials";
import verseList from "../verses/bsb.json";
import { chooseMemberName } from "./member-name";
import sharedBank from "../../skills/apologetics-boot-camp/sops/20-response-bank.md";

export interface Topic {
  id: string;
  name: string;
  rows: number[];
}

export const PRACTICE_TOPICS: Record<GroupId, Topic[]> = {
  islam: [
    { id: "bible-changed", name: "Was the Bible changed?", rows: [4, 8, 10, 15, 18, 20, 26, 31, 32, 33, 34, 41, 42, 46] },
    { id: "quran-confirms-gospel", name: "Does the Qur'an confirm the Gospel?", rows: [1, 2, 3, 5, 6, 7, 9, 13, 14, 17, 19, 23, 24, 25, 27, 28, 38] },
    { id: "crucifixion", name: "Was Jesus crucified?", rows: [16, 35, 36, 37, 52, 56, 62] },
    { id: "bear-sins", name: "Can Jesus pay for my sins?", rows: [44, 55, 57, 58, 73] },
    { id: "jesus-god", name: "Is Jesus God, the Son of God?", rows: [43, 60, 63, 64, 65, 66, 67, 68] },
    { id: "paul", name: "Did Paul change Jesus' message?", rows: [39, 51, 69, 70, 71, 72] },
    { id: "jesus-muslim", name: "Was Jesus a Muslim?", rows: [74, 75, 76, 77, 78] },
  ],
  "jehovahs-witnesses": [
    { id: "memorial", name: "The Memorial bread and wine", rows: [1, 2, 8, 11, 12, 15, 20, 21, 22, 24] },
    { id: "john-6", name: "Eating his flesh (John 6)", rows: [3, 5, 25] },
    { id: "anointed", name: "Who are the anointed?", rows: [4, 6, 7, 9, 10, 13, 16, 19, 23, 30, 31, 32, 33] },
    { id: "jesus-michael", name: "Is Jesus Almighty God, or Michael?", rows: [35, 41, 42, 45, 46, 59, 60] },
    { id: "organization", name: "Trust the organization or the Bible?", rows: [17, 34, 47, 48, 55, 56, 57, 58] },
    { id: "soul-hell", name: "Is there a soul and a hell?", rows: [49, 50, 51, 52, 53, 54, 61, 62, 63, 64, 65, 66] },
  ],
  "jewish-people": [
    { id: "isaiah-53", name: "Who is the servant of Isaiah 53?", rows: [1, 2, 3, 4, 5, 8, 12, 13, 14, 15, 16, 17, 19, 23, 24, 25, 26] },
    { id: "messiah", name: "Is Jesus the Messiah?", rows: [6, 9, 10, 11, 18, 20, 36, 37, 39, 42] },
    { id: "jewish-believer", name: "Can a Jew believe in Jesus?", rows: [34, 35, 40, 41, 43, 50, 51] },
    { id: "shema", name: "Does the Trinity break the Shema?", rows: [36, 42, 44, 45, 46, 47, 48, 49] },
    { id: "rabbis-forbid", name: "My rabbi says not to read it", rows: [7, 21, 22, 32] },
  ],
  atheism: [
    { id: "logic", name: "Logic and reason", rows: [2, 3, 4, 5, 6, 7, 10, 11, 23, 29, 34, 42, 43] },
    { id: "morality", name: "Right and wrong", rows: [17, 20, 24, 25, 32, 33, 39, 40, 41, 45, 53, 54, 60, 61, 62] },
    { id: "order-of-nature", name: "The order of nature", rows: [8, 12, 29, 31] },
    { id: "burden-of-proof", name: "Lack of belief and the burden of proof", rows: [1, 13, 14, 15, 19, 35, 48] },
    { id: "cross-immoral", name: "Is the cross immoral? Sacrifice and hell", rows: [49, 69, 70, 71, 72, 80] },
    { id: "evil", name: "Why does God allow evil?", rows: [18, 66, 74, 75, 76, 77, 78, 79] },
  ],
  "icon-veneration": [
    { id: "veneration-or-worship", name: "Veneration or worship?", rows: [1, 2, 3, 7, 8, 10, 19, 20, 24, 26, 27, 31, 32, 35, 36, 37, 38, 41] },
    { id: "councils", name: "What the councils command", rows: [11, 15, 29, 30, 39, 40] },
    { id: "exodus-20", name: "Exodus 20 and images", rows: [4, 5, 6, 9, 12, 13, 16, 18, 21, 22, 28, 33] },
    { id: "crosses-relics", name: "You have crosses and relics too", rows: [14, 23, 25, 34] },
    { id: "incarnation", name: "Does God becoming man allow images of Christ?", rows: [9, 47, 48, 49, 50, 51] },
    { id: "wonder-icons", name: "Do weeping and wonder-working icons prove God approves?", rows: [6, 52, 53, 54, 55] },
    { id: "books-unlearned", name: "Are images books for the unlearned?", rows: [16, 31, 56, 57, 58, 59] },
  ],
  "latter-day-saints": [
    { id: "church-lost", name: "Was Christ's church lost?", rows: [1, 2, 3, 4, 5, 6, 9, 11, 14, 20] },
    { id: "restoring", name: "Did the church need restoring?", rows: [7, 8, 10, 12, 17] },
    { id: "many-churches", name: "So many churches", rows: [13, 15, 16] },
  ],
};

/** The numbers of the rows a bank keeps for what the group's members say. */
function memberRows(bank: string): Set<number> {
  const first = bank.split(/^## /m).slice(0, 2).join("## ");
  return new Set([...first.matchAll(/^\| *(\d+) *\|/gm)].map((m) => Number(m[1])));
}

/** The numbers of a group's response-bank rows, each a claim with the reply the owner approved. */
export const bankRows = (group: GroupId): number[] => [...memberRows(GROUPS[group].bank)];

/** Each member row of a group's bank with what the member says there, its first cell: [row, his words]. The ending
 *  shows the coach the words of the row he named, so that he can see whether they make the claim he quoted (release
 *  run 51334558064: "Those were angels" was given row 46, on "God is not a man"). */
export function bankClaims(group: GroupId): [number, string][] {
  const first = GROUPS[group].bank.split(/^## /m).slice(0, 2).join("## ");
  return [...first.matchAll(/^\| *(\d+) *\| *(.*?) *\|/gm)].map((m) => [Number(m[1]), m[2]]);
}

/** What an answer of the coach's own may rest on beside the bank's rows (blueprint #511, C18, C19): the Berean Standard
 *  Bible's text of every verse the group's and the shared materials cite, by reference, and the first cell of each row
 *  of the group's "Their answers" table, as written there less its marks. */
export function ownMaterial(group: GroupId): { verses: Record<string, string>; theirs: string[] } {
  const lists = verseList as { shared: Record<string, string>; groups: Record<string, Record<string, string>> };
  const theirs = theirAnswers(GROUPS[group].sop).split("\n")
    .filter((l) => /^\| /.test(l) && !/^\| (?:They say|---)/.test(l))
    .map((l) => (l.split("|")[1] ?? "").replace(/[*_]/g, "").trim()).filter(Boolean);
  return { verses: { ...lists.shared, ...lists.groups[group] }, theirs };
}

export function topicProblems(topics: Record<string, Topic[]>): string[] {
  const problems: string[] = [];
  for (const [g, list] of Object.entries(topics)) {
    const rows = memberRows(GROUPS[g].bank);
    for (const t of list) for (const r of t.rows) if (!rows.has(r)) problems.push(`${g}, "${t.name}": row ${r} is not in its response bank`);
  }
  return problems;
}

const SOP_NAMES: Record<GroupId, string> = {
  islam: "Islamic Dilemma",
  "jehovahs-witnesses": "Bread of Life",
  "jewish-people": "Suffering Servant",
  atheism: "Borrowed Ground",
  "icon-veneration": "Icon Veneration",
  "latter-day-saints": "Promise Kept",
};

export function personas(group: GroupId): string[] {
  return [...sharedBank.matchAll(/^\| ([^|]+?) \| ([^|]+?) \| [^|]+\|$/gm)].filter((m) => m[1] === SOP_NAMES[group]).map((m) => m[2]);
}

/** Personas the group's material says its practice topics cannot run with. The Witness bank says the
 *  Bread of Life cannot run with the former Witness who is done with religion (row 28), and no Witness
 *  topic draws on his rows (26 to 28). He stays in the bank and the training plan. */
const NOT_FOR_PRACTICE: Partial<Record<GroupId, string[]>> = {
  "jehovahs-witnesses": ["Ex-Witness, done with religion"],
  // Release run 51076284982: a Coptic member on the councils topic held only the first three councils and argued
  // from the councils. For now the icon group's practice is with Eastern Orthodox and Catholic members (the owner,
  // Dec 22, 2026: "Eastern Orthodox and Catholic ... adding Oriental or Coptic can wait for later").
  "icon-veneration": ["Oriental Orthodox"],
};

/** The personas a practice conversation can use: the group's, less those its topics cannot run with. */
export function practiceMembers(group: GroupId): string[] {
  const out = NOT_FOR_PRACTICE[group] ?? [];
  return personas(group).filter((m) => !out.includes(m));
}

export type Start = { topic: Topic; member: string; name: string } | { error: string };

export function practiceStart(group: GroupId, asked: { topic?: unknown; member?: unknown }, pick = (n: number) => Math.floor(Math.random() * n), traineeName = ""): Start {
  const topics = PRACTICE_TOPICS[group];
  const topic = asked.topic === undefined || asked.topic === "any" ? topics[pick(topics.length)] : topics.find((t) => t.id === asked.topic);
  if (!topic) return { error: "That topic is not one of this group's practice topics." };
  const members = practiceMembers(group);
  const member = asked.member === undefined ? members[pick(members.length)] : members.find((m) => m === asked.member);
  if (!member) return { error: "That kind of member is not one of this group's." };
  return { topic, member, name: chooseMemberName(group, traineeName, pick) };
}

export interface NextPractice {
  topic: string;
  topic_name: string;
  member: string;
}

export function nextPractice(group: GroupId, topicId: string, member: string): NextPractice | null {
  const topic = PRACTICE_TOPICS[group].find((t) => t.id === topicId);
  return topic && practiceMembers(group).includes(member) ? { topic: topic.id, topic_name: topic.name, member } : null;
}
