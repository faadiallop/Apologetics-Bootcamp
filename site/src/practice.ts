import type { GroupId } from "./card";
import { GROUPS } from "./materials";
import sharedBank from "../../skills/apologetics-boot-camp/sops/20-response-bank.md";

// A practice conversation is held on one topic its group's recorded material covers, drawn from the
// rows of the members' answers in the group's response bank (sops/20-response-bank-<group>.md).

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
  ],
  "jehovahs-witnesses": [
    { id: "memorial", name: "The Memorial bread and wine", rows: [1, 2, 8, 11, 12, 15, 20, 21, 22, 24] },
    { id: "john-6", name: "Eating his flesh (John 6)", rows: [3, 5, 25] },
    { id: "anointed", name: "Who are the anointed?", rows: [4, 6, 7, 9, 10, 13, 16, 19, 23, 30, 31, 32, 33] },
  ],
  "jewish-people": [
    { id: "isaiah-53", name: "Who is the servant of Isaiah 53?", rows: [1, 2, 3, 4, 5, 8, 12, 13, 14, 15, 16, 17, 19, 23, 24, 25, 26] },
    { id: "messiah", name: "Is Jesus the Messiah?", rows: [6, 9, 10, 11, 18, 20, 36, 37, 39, 42] },
  ],
  atheism: [
    { id: "logic", name: "Logic and reason", rows: [2, 3, 4, 5, 6, 7, 10, 11, 23, 29, 34, 42, 43] },
    { id: "morality", name: "Right and wrong", rows: [17, 20, 24, 25, 32, 33, 39, 40, 41, 45, 53, 54, 60, 61, 62] },
    { id: "order-of-nature", name: "The order of nature", rows: [8, 12, 29, 31] },
  ],
  "icon-veneration": [
    { id: "veneration-or-worship", name: "Veneration or worship?", rows: [1, 2, 3, 7, 8, 10, 19, 20, 24, 26, 27, 31, 32, 35, 36, 37, 38, 41] },
    { id: "councils", name: "What the councils command", rows: [11, 15, 29, 30, 39, 40] },
    { id: "exodus-20", name: "Exodus 20 and images", rows: [4, 5, 6, 9, 12, 13, 16, 18, 21, 22, 28, 33] },
  ],
};

// The rows of the bank's first table, the members' own answers; a later table holds other things.
function memberRows(bank: string): Set<number> {
  const first = bank.split(/^## /m).slice(0, 2).join("## ");
  return new Set([...first.matchAll(/^\| *(\d+) *\|/gm)].map((m) => Number(m[1])));
}

export function topicProblems(topics: Record<string, Topic[]>): string[] {
  const problems: string[] = [];
  for (const [g, list] of Object.entries(topics)) {
    const rows = memberRows(GROUPS[g].bank);
    for (const t of list) for (const r of t.rows) if (!rows.has(r)) problems.push(`${g}, "${t.name}": row ${r} is not in its response bank`);
  }
  return problems;
}

// Each group's members are the personas the response bank lists under its SOP's name.
const SOP_NAMES: Record<GroupId, string> = {
  islam: "Islamic Dilemma",
  "jehovahs-witnesses": "Bread of Life",
  "jewish-people": "Suffering Servant",
  atheism: "Borrowed Ground",
  "icon-veneration": "Icon Veneration",
};

export function personas(group: GroupId): string[] {
  return [...sharedBank.matchAll(/^\| ([^|]+?) \| ([^|]+?) \| [^|]+\|$/gm)].filter((m) => m[1] === SOP_NAMES[group]).map((m) => m[2]);
}

export type Start = { topic: Topic; member: string } | { error: string };

// A start names a topic from the group's list, or any, and may name a kind of member; what it leaves open is picked at random.
export function practiceStart(group: GroupId, asked: { topic?: unknown; member?: unknown }, pick = (n: number) => Math.floor(Math.random() * n)): Start {
  const topics = PRACTICE_TOPICS[group];
  const topic = asked.topic === undefined || asked.topic === "any" ? topics[pick(topics.length)] : topics.find((t) => t.id === asked.topic);
  if (!topic) return { error: "That topic is not one of this group's practice topics." };
  const members = personas(group);
  const member = asked.member === undefined ? members[pick(members.length)] : members.find((m) => m === asked.member);
  if (!member) return { error: "That kind of member is not one of this group's." };
  return { topic, member };
}

export interface NextPractice {
  topic: string;
  topic_name: string;
  member: string;
}

export function nextPractice(group: GroupId, topicId: string, member: string): NextPractice | null {
  const topic = PRACTICE_TOPICS[group].find((t) => t.id === topicId);
  return topic && personas(group).includes(member) ? { topic: topic.id, topic_name: topic.name, member } : null;
}
