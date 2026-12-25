import type { GroupId } from "./card";
import { GROUPS, theirAnswers } from "./materials";
import type { More } from "./materials";
import verseList from "../verses/bsb.json";
import { chooseMemberName } from "./member-name";
import sharedBank from "../../skills/apologetics-boot-camp/sops/20-response-bank.md";

export interface Topic {
  id: string;
  name: string;
  rows: number[];
  /** Of a practice under way: the rows of the group's second file that it is given. One begun before those files came has none. */
  more?: More;
}

export const PRACTICE_TOPICS: Record<GroupId, Topic[]> = {
  islam: [
    { id: "bible-changed", name: "Was the Bible changed?", rows: [4, 8, 10, 15, 18, 20, 26, 31, 32, 33, 34, 41, 42, 46, 79, 80, 83, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 205, 206, 207, 208, 209, 210, 211, 237, 241] },
    { id: "quran-confirms-gospel", name: "Does the Qur'an confirm the Gospel?", rows: [1, 2, 3, 5, 6, 7, 9, 13, 14, 17, 19, 23, 24, 25, 27, 28, 38, 81, 82, 83, 117, 122, 124, 125, 126, 127, 131, 132, 133, 134, 209, 210, 211, 236, 237] },
    { id: "crucifixion", name: "Was Jesus crucified?", rows: [16, 35, 36, 37, 52, 56, 62, 84, 85, 86, 87, 88, 89, 90, 129, 135, 136, 137, 138, 139, 140, 141, 142, 206, 212, 213, 238, 239] },
    { id: "bear-sins", name: "Can Jesus pay for my sins?", rows: [44, 55, 57, 58, 73, 91, 92, 93, 94, 95, 96, 97, 98, 99, 138, 141, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 214, 215] },
    { id: "jesus-god", name: "Is Jesus God, the Son of God?", rows: [43, 60, 63, 64, 65, 66, 67, 68, 99, 100, 101, 102, 103, 104, 105, 123, 128, 157, 158, 159, 160, 161, 162, 163, 164, 165, 166, 167, 168, 169, 170, 171, 172, 173, 174, 175, 176, 205, 207, 216, 217, 218, 219, 220, 221, 222, 223, 224, 225, 226, 227, 228, 229, 232, 235, 240, 245, 246] },
    { id: "paul", name: "Did Paul change Jesus' message?", rows: [39, 51, 69, 70, 71, 72, 90, 106, 107, 108, 109, 177, 178, 179, 180, 212, 227, 228, 234, 243, 244] },
    { id: "jesus-muslim", name: "Was Jesus a Muslim?", rows: [74, 75, 76, 77, 78, 99, 101, 110, 111, 112, 123, 165, 176, 188, 189, 220, 230, 233, 242, 246] },
  ],
  "jehovahs-witnesses": [
    { id: "memorial", name: "The Memorial bread and wine", rows: [1, 2, 8, 11, 12, 15, 20, 21, 22, 24, 30, 31, 32, 67, 68, 69, 70, 93, 94, 95, 96, 97, 98, 99, 100, 101, 104, 161, 162, 163, 164] },
    { id: "john-6", name: "Eating his flesh (John 6)", rows: [3, 4, 5, 25, 70, 94, 96, 98, 102, 103, 201] },
    { id: "anointed", name: "Who are the anointed?", rows: [2, 4, 6, 7, 9, 10, 13, 16, 19, 23, 30, 31, 32, 33, 68, 70, 71, 72, 73, 74, 99, 100, 101, 103, 104, 105, 106, 107, 108, 109, 161, 162, 164, 165, 166, 167, 168, 169, 193, 199] },
    { id: "jesus-michael", name: "Is Jesus Almighty God, or Michael?", rows: [35, 41, 42, 45, 46, 59, 60, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 170, 171, 172, 173, 174, 175, 176, 177, 178, 179, 180, 181, 182, 192] },
    { id: "organization", name: "Trust the organization or the Bible?", rows: [17, 34, 47, 48, 55, 56, 57, 58, 74, 88, 89, 90, 91, 127, 128, 129, 130, 183, 184, 194, 195, 202] },
    { id: "soul-hell", name: "Is there a soul and a hell?", rows: [49, 50, 51, 52, 53, 54, 61, 62, 63, 64, 65, 66, 92, 131, 132, 133, 134, 135, 136, 185, 186, 196, 197] },
  ],
  "jewish-people": [
    { id: "isaiah-53", name: "Who is the servant of Isaiah 53?", rows: [1, 2, 3, 4, 5, 6, 8, 10, 12, 13, 14, 15, 16, 17, 19, 23, 24, 25, 26, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96] },
    { id: "messiah", name: "Is Jesus the Messiah?", rows: [6, 9, 10, 11, 18, 20, 36, 37, 39, 42, 63, 64, 65, 66, 67, 68, 69, 77, 78, 79, 86, 92, 93, 94, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 171, 172, 173, 174, 175, 176, 177, 178, 179, 180, 181, 182, 183, 184, 185, 186, 189, 190, 191, 193, 194, 196] },
    { id: "jewish-believer", name: "Can a Jew believe in Jesus?", rows: [34, 35, 40, 41, 43, 50, 51, 70, 71, 72, 73, 74, 121, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 185, 187, 188, 189, 193, 194, 195] },
    { id: "shema", name: "Does the Trinity break the Shema?", rows: [36, 42, 44, 45, 46, 47, 48, 49, 75, 76, 77, 78, 79, 80, 112, 120, 133, 136, 139, 142, 143, 144, 145, 146, 147, 173, 175, 192] },
    { id: "rabbis-forbid", name: "My rabbi says not to read it", rows: [7, 21, 22, 32, 38, 41, 62, 69, 70, 81, 82, 95, 96, 122, 124, 126, 134, 148, 149, 190, 197] },
  ],
  atheism: [
    { id: "logic", name: "Logic and reason", rows: [2, 3, 4, 5, 6, 7, 10, 11, 23, 29, 34, 42, 43, 81, 82, 83, 88, 105, 106, 107, 108, 192] },
    { id: "morality", name: "Right and wrong", rows: [17, 20, 24, 25, 32, 33, 39, 40, 41, 45, 52, 53, 54, 60, 61, 62, 84, 85, 86, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 193, 214] },
    { id: "order-of-nature", name: "The order of nature", rows: [8, 12, 29, 30, 31, 87, 88, 89, 90, 91, 122, 123, 124, 125, 126, 194, 216] },
    { id: "burden-of-proof", name: "Lack of belief and the burden of proof", rows: [1, 13, 14, 15, 19, 35, 44, 48, 82, 87, 92, 93, 94, 95, 105, 124, 125, 127, 128, 129, 130, 131, 132, 133, 134, 135, 136, 137, 138, 195, 196, 197, 198, 199, 212] },
    { id: "cross-immoral", name: "Is the cross immoral? Sacrifice and hell", rows: [49, 69, 70, 71, 72, 80, 96, 97, 98, 99, 100, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 193, 200, 215, 219] },
    { id: "evil", name: "Why does God allow evil?", rows: [18, 45, 61, 66, 74, 75, 76, 77, 78, 79, 101, 102, 103, 104, 119, 120, 139, 141, 154, 155, 156, 157, 211, 213] },
  ],
  "icon-veneration": [
    { id: "veneration-or-worship", name: "Veneration or worship?", rows: [1, 2, 3, 7, 8, 10, 19, 20, 24, 26, 27, 31, 32, 35, 36, 37, 38, 41, 60, 61, 62, 63, 64, 65, 67, 69, 70, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 157, 158, 159, 160, 172] },
    { id: "councils", name: "What the councils command", rows: [11, 15, 29, 30, 39, 40, 65, 66, 73, 81, 84, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 161, 162, 163, 164, 165, 166, 167, 168, 178] },
    { id: "exodus-20", name: "Exodus 20 and images", rows: [3, 4, 5, 6, 9, 12, 13, 16, 18, 19, 21, 22, 28, 33, 67, 68, 69, 70, 73, 82, 83, 86, 87, 103, 104, 105, 106, 107, 169, 176] },
    { id: "crosses-relics", name: "You have crosses and relics too", rows: [14, 21, 23, 25, 31, 34, 71, 72, 88, 108, 109, 110, 111, 173] },
    { id: "incarnation", name: "Does God becoming man allow images of Christ?", rows: [9, 28, 47, 48, 49, 50, 51, 65, 70, 73, 74, 75, 77, 93, 105, 106, 112, 160, 168, 170, 176, 177, 179] },
    { id: "wonder-icons", name: "Do weeping and wonder-working icons prove God approves?", rows: [6, 21, 52, 53, 54, 55, 69, 73, 76, 112, 113, 114, 115, 116] },
    { id: "books-unlearned", name: "Are images books for the unlearned?", rows: [16, 31, 56, 57, 58, 59, 62, 63, 65, 77, 78, 79, 111, 112, 117, 174] },
  ],
  "latter-day-saints": [
    { id: "church-lost", name: "Was Christ's church lost?", rows: [1, 2, 3, 4, 5, 6, 8, 9, 11, 14, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 32, 34, 35, 38, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 142, 143, 171, 172, 173, 174] },
    { id: "restoring", name: "Did the church need restoring?", rows: [7, 8, 10, 12, 17, 29, 30, 31, 32, 33, 34, 37, 38, 42, 43, 44, 49, 53, 54, 61, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 142, 144, 145, 146, 147, 148, 149, 150, 151, 171, 173, 174, 176] },
    { id: "many-churches", name: "So many churches", rows: [8, 13, 15, 16, 17, 21, 34, 35, 36, 37, 38, 39, 40, 41, 60, 62, 66, 70, 74, 78, 83, 84, 86, 87, 88, 89, 145, 150, 151, 174, 175] },
  ],
};

/** The numbers of the rows a bank keeps for what the group's members say. */
function memberRows(bank: string): Set<number> {
  const first = bank.split(/^## /m).slice(0, 2).join("## ");
  return new Set([...first.matchAll(/^\| *(\d+) *\|/gm)].map((m) => Number(m[1])));
}

/** The numbers of a group's response-bank rows, each a claim with the reply the owner approved: its bank's, and then its
 *  second file's. */
export const bankRows = (group: GroupId): number[] => [...memberRows(GROUPS[group].bank), ...furtherRows(group)];

/** The numbers of the rows in a group's second file, which its bank's run on into. */
export const furtherRows = (group: string): number[] => [...memberRows(GROUPS[group].more ?? "")];

/** Each member row of a group's two files with what the member says there, its first cell: [row, his words]. The ending
 *  shows the coach the words of the row he named, so that he can see whether they make the claim he quoted (release
 *  run 51334558064: "Those were angels" was given row 46, on "God is not a man"). */
export function bankClaims(group: GroupId): [number, string][] {
  const { bank, more = "" } = GROUPS[group];
  return [bank, more].map((text) => text.split(/^## /m).slice(0, 2).join("## "))
    .flatMap((first) => [...first.matchAll(/^\| *(\d+) *\| *(.*?) *\|/gm)].map((m): [number, string] => [Number(m[1]), m[2]]));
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
    const rows = new Set([...memberRows(GROUPS[g].bank), ...furtherRows(g)]);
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

const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim();

/** The church of each kind of member whose name tells it. A convert or a priest may be of either, and an Anglo-Catholic is of neither. */
const CHURCH: Record<string, string> = { "Cradle Orthodox": "Orthodox", "Cradle Catholic": "Catholic", "Eastern Catholic": "Catholic", "Anglo-Catholic": "Anglican" };

/** The rows marked as one kind of member's or one church's, and whose: "*Ahmadi:* ...", "*Leaving line, mosque elder:* ...",
 *  "*Opening, Orthodox* (at the icon corner): ...". */
function marks(group: GroupId): Map<number, { kind?: string; church?: string }> {
  const kinds = personas(group), marked = new Map<number, { kind?: string; church?: string }>();
  for (const [row, says] of bankClaims(group)) {
    const mark = says.match(/^\*([^*]+)\*/)?.[1];
    if (!mark) continue; // most rows have none, and looking for a kind in those would take most of a practice's start
    const kind = kinds.find((k) => ` ${flat(mark)}`.endsWith(` ${flat(k)}`));
    const church = kind ? undefined : mark.match(/(?:^|, )(Orthodox|Catholic)\b/)?.[1];
    if (kind || church) marked.set(row, { kind, church });
  }
  return marked;
}

/** Whether a kind of member says a row: not when it is marked as another kind's, or the other church's. Every kind was once
 *  given them all, and a Sunni layperson who had said that another man was crucified in Jesus' place went on to say that
 *  Jesus himself swooned on the cross, which is the Ahmadi's (release run 51723506915). */
export function saidBy(group: GroupId, member: string): (row: number) => boolean {
  const marked = marks(group);
  return (row) => {
    const { kind, church } = marked.get(row) ?? {};
    return kind ? kind === member : !church || !(member in CHURCH) || CHURCH[member] === church;
  };
}

/** A topic's rows, less those that this kind of member does not say. */
export const topicRowsFor = (group: GroupId, topic: Topic, member: string): number[] => topic.rows.filter(saidBy(group, member));

/** The rows of the group's second file that a practice is given (practiceSystem in src/materials.ts). Those in no topic that
 *  any member says, such as openings and partings, are every practice's. For this one alone there are its topic's, and those in
 *  no topic that only his kind or his church says. */
export function moreFor(group: GroupId, topic: Topic, member: string): More {
  const marked = marks(group), inTopics = new Set(PRACTICE_TOPICS[group].flatMap((t) => t.rows));
  const his = furtherRows(group).filter(saidBy(group, member)), free = (row: number) => !inTopics.has(row);
  return {
    every: his.filter((row) => free(row) && !marked.has(row)),
    here: his.filter((row) => topic.rows.includes(row) || (free(row) && marked.has(row))),
  };
}

export type Start = { topic: Topic; member: string; name: string } | { error: string };

export function practiceStart(group: GroupId, asked: { topic?: unknown; member?: unknown }, pick = (n: number) => Math.floor(Math.random() * n), traineeName = ""): Start {
  const topics = PRACTICE_TOPICS[group];
  const topic = asked.topic === undefined || asked.topic === "any" ? topics[pick(topics.length)] : topics.find((t) => t.id === asked.topic);
  if (!topic) return { error: "That topic is not one of this group's practice topics." };
  const members = practiceMembers(group);
  const member = asked.member === undefined ? members[pick(members.length)] : members.find((m) => m === asked.member);
  if (!member) return { error: "That kind of member is not one of this group's." };
  return { topic: { ...topic, rows: topicRowsFor(group, topic, member), more: moreFor(group, topic, member) }, member, name: chooseMemberName(group, traineeName, pick) };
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
