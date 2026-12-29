import type { GroupId } from "./card";
import { GROUPS, theirAnswers } from "./materials";
import verseList from "../verses/bsb.json";
import { chooseMemberName } from "./member-name";
import sharedBank from "../../skills/apologetics-boot-camp/sops/20-response-bank.md";

export interface Topic {
  id: string;
  name: string;
  rows: number[];
  /** In a practice, what the kind of member denies that others of his group hold (NOT_HELD). */
  denies?: string;
}

/** The first and last numbers of the rows that pull request #552 added to the end of each bank's first table, which say
 *  what members answer to the bank's own replies. Haiku's training leaves them out, to keep its requests short
 *  (blueprint #391, D13). Rows added since then stay in, so the range is closed. The Hebrew Israelites' bank came with
 *  such rows of its own. */
export const GATHERED_FOR_PRACTICE: Record<GroupId, [number, number]> = {
  islam: [79, 112],
  "jehovahs-witnesses": [67, 92],
  "jewish-people": [52, 82],
  atheism: [81, 104],
  "icon-veneration": [60, 79],
  "latter-day-saints": [21, 41],
  "hebrew-israelites": [112, 146],
};

export const PRACTICE_TOPICS: Record<GroupId, Topic[]> = {
  islam: [
    { id: "bible-changed", name: "Was the Bible changed?", rows: [4, 8, 10, 15, 18, 20, 26, 31, 32, 33, 34, 41, 42, 46, 79, 80, 83] },
    { id: "quran-confirms-gospel", name: "Does the Qur'an confirm the Gospel?", rows: [1, 2, 3, 5, 6, 7, 9, 13, 14, 17, 19, 23, 24, 25, 27, 28, 38, 81, 82, 83] },
    { id: "crucifixion", name: "Was Jesus crucified?", rows: [16, 35, 36, 37, 52, 56, 62, 84, 85, 86, 87, 88, 89, 90] },
    { id: "bear-sins", name: "Can Jesus pay for my sins?", rows: [44, 55, 57, 58, 73, 91, 92, 93, 94, 95, 96, 97, 98, 99] },
    { id: "jesus-god", name: "Is Jesus God, the Son of God?", rows: [43, 60, 63, 64, 65, 66, 67, 68, 99, 100, 101, 102, 103, 104, 105] },
    { id: "paul", name: "Did Paul change Jesus' message?", rows: [39, 51, 69, 70, 71, 72, 90, 106, 107, 108, 109] },
    { id: "jesus-muslim", name: "Was Jesus a Muslim?", rows: [74, 75, 76, 77, 78, 99, 101, 110, 111, 112] },
  ],
  "jehovahs-witnesses": [
    { id: "memorial", name: "The Memorial bread and wine", rows: [1, 2, 8, 11, 12, 15, 20, 21, 22, 24, 30, 31, 32, 67, 68, 69, 70] },
    { id: "john-6", name: "Eating his flesh (John 6)", rows: [3, 4, 5, 25, 70, 94, 96, 98, 102, 103, 201] },
    { id: "anointed", name: "Who are the anointed?", rows: [2, 4, 6, 7, 9, 10, 13, 16, 19, 23, 30, 31, 32, 33, 68, 70, 71, 72, 73, 74] },
    { id: "jesus-michael", name: "Is Jesus Almighty God, or Michael?", rows: [35, 41, 42, 45, 46, 59, 60, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87] },
    { id: "organization", name: "Trust the organization or the Bible?", rows: [17, 34, 47, 48, 55, 56, 57, 58, 74, 88, 89, 90, 91] },
    { id: "soul-hell", name: "Is there a soul and a hell?", rows: [49, 50, 51, 52, 53, 54, 61, 62, 63, 64, 65, 66, 92] },
  ],
  "jewish-people": [
    { id: "isaiah-53", name: "Who is the servant of Isaiah 53?", rows: [1, 2, 3, 4, 5, 6, 8, 10, 12, 13, 14, 15, 16, 17, 19, 23, 24, 25, 26, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62] },
    { id: "messiah", name: "Is Jesus the Messiah?", rows: [6, 9, 10, 11, 18, 20, 36, 37, 39, 42, 63, 64, 65, 66, 67, 68, 69, 77, 78, 79] },
    { id: "jewish-believer", name: "Can a Jew believe in Jesus?", rows: [34, 35, 40, 41, 43, 50, 51, 70, 71, 72, 73, 74] },
    { id: "shema", name: "Does the Trinity break the Shema?", rows: [36, 42, 44, 45, 46, 47, 48, 49, 75, 76, 77, 78, 79, 80] },
    { id: "rabbis-forbid", name: "My rabbi says not to read it", rows: [7, 21, 22, 32, 38, 41, 62, 69, 70, 81, 82] },
  ],
  atheism: [
    { id: "logic", name: "Logic and reason", rows: [2, 3, 4, 5, 6, 7, 10, 11, 23, 29, 34, 42, 43, 81, 82, 83, 88] },
    { id: "morality", name: "Right and wrong", rows: [17, 20, 24, 25, 32, 33, 39, 40, 41, 45, 52, 53, 54, 60, 61, 62, 84, 85, 86] },
    { id: "order-of-nature", name: "The order of nature", rows: [8, 12, 29, 30, 31, 87, 88, 89, 90, 91] },
    { id: "burden-of-proof", name: "Lack of belief and the burden of proof", rows: [1, 13, 14, 15, 19, 35, 44, 48, 82, 87, 92, 93, 94, 95] },
    { id: "cross-immoral", name: "Is the cross immoral? Sacrifice and hell", rows: [49, 69, 70, 71, 72, 80, 96, 97, 98, 99, 100] },
    { id: "evil", name: "Why does God allow evil?", rows: [18, 45, 61, 66, 74, 75, 76, 77, 78, 79, 101, 102, 103, 104] },
  ],
  "icon-veneration": [
    { id: "veneration-or-worship", name: "Veneration or worship?", rows: [1, 2, 3, 7, 8, 10, 19, 20, 24, 26, 27, 31, 32, 35, 36, 37, 38, 41, 60, 61, 62, 63, 64, 65, 67, 69, 70, 79] },
    { id: "councils", name: "What the councils command", rows: [11, 15, 29, 30, 39, 40, 65, 66, 73] },
    { id: "exodus-20", name: "Exodus 20 and images", rows: [3, 4, 5, 6, 9, 12, 13, 16, 18, 19, 21, 22, 28, 33, 67, 68, 69, 70, 73] },
    { id: "crosses-relics", name: "You have crosses and relics too", rows: [14, 21, 23, 25, 31, 34, 71, 72] },
    { id: "incarnation", name: "Does God becoming man allow images of Christ?", rows: [9, 28, 47, 48, 49, 50, 51, 65, 70, 73, 74, 75, 77] },
    { id: "wonder-icons", name: "Do weeping and wonder-working icons prove God approves?", rows: [6, 21, 52, 53, 54, 55, 69, 73, 76] },
    { id: "books-unlearned", name: "Are images books for the unlearned?", rows: [16, 31, 56, 57, 58, 59, 62, 63, 65, 77, 78, 79] },
  ],
  "latter-day-saints": [
    { id: "church-lost", name: "Was Christ's church lost?", rows: [1, 2, 3, 4, 5, 6, 8, 9, 11, 14, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 32, 34, 35, 38] },
    { id: "restoring", name: "Did the church need restoring?", rows: [7, 8, 10, 12, 17, 29, 30, 31, 32, 33, 34, 37, 38] },
    { id: "many-churches", name: "So many churches", rows: [8, 13, 15, 16, 17, 21, 34, 35, 36, 37, 38, 39, 40, 41] },
  ],
  "hebrew-israelites": [
    { id: "curse", name: "Who lifts the curse?", rows: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 25, 31, 51, 114, 115, 117, 135] },
    { id: "which-law", name: "Which law does Galatians mean?", rows: [24, 25, 26, 27, 28, 29, 31, 32, 33, 34, 35, 36, 37, 76, 77, 112, 113, 114, 115, 117, 121, 126, 127, 139, 140] },
    { id: "nations", name: "Can the nations be saved?", rows: [22, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 52, 53, 54, 55, 56, 115, 116, 117, 118, 119, 120, 121, 122, 128, 129, 130, 131, 132, 133, 134, 137, 138, 143, 144, 145, 146] },
    { id: "commandments-grace", name: "Commandments and grace", rows: [5, 7, 28, 29, 30, 32, 33, 34, 35, 36, 37, 38, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 78, 79, 80, 81, 92, 93, 114, 115, 117, 123, 124, 125, 126, 127, 135, 136, 139, 140, 141, 142] },
    { id: "suffering", name: "Where was God during slavery?", rows: [1, 2, 11, 12, 15, 18, 19, 20, 21, 23, 82, 83, 84, 85, 86, 87, 88, 89, 115, 117, 119, 120] },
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
  "hebrew-israelites": "Curse Bearer",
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

/** What a kind of member denies that others of his group hold, in words he is told, and the unmarked rows left off his
 *  list. The bank has a member use "the group's unmarked rows that fit him", and was not heeded: an Ahmadi, who had said
 *  that Jesus was taken down from the cross alive, went on to say that Allah made another man look like him, in two tries
 *  of two (release run 52344721108). He is told the claims and not the rows, since most rows also say things he holds.
 *  - The Ahmadi holds that Jesus himself was on the cross, lived through it, later died a natural death, and will not come
 *    back himself: that another was made to look like him is "simply absurd" (alislam.org, "Death of Hazrat Jesus (as)",
 *    read Dec 28, 2026). Off his list: 85 and 86, and rows with a part that isn't his: 62 (that a prophet would never be
 *    left to a cross), 78 (his return) and 84 (the doubt who was on the cross). Row 16, that it "only appeared", he means
 *    of the death alone, which his own row 35 says; said bare it sounds like the other man, and was failed in that run.
 *  - The Quran-only Muslim "rejects hadith" (the bank's table of personas), so rows that rest on the hadith or the old
 *    commentators are off his list (26, 81, 82, 86). By two sources of his it was Jesus' own body that was crucified, his
 *    soul being with God by then (Quran Talk Blog, "Jesus' Body Was Crucified & There is no Second Coming"; Rashad Khalifa,
 *    Quran, Appendix 22; both read Dec 28, 2026), so 84 and 85 are off it, and 88 and 89, that God kept his body from
 *    dying. The first of them denies that he will return (78). They differ on whether he is now dead or alive with God.
 *  - The Sunni (rows 85 and 86) and the Shia (al-islam.org, "Does the Qur'an agree with the belief in the resurrection of
 *    Jesus?", read Dec 28, 2026) hold that Jesus was never on the cross. A Sunni once argued the Ahmadi's swoon (release
 *    run 51723506915); its rows are marked as the Ahmadi's, so they are off his list already. Rows 88 and 89, that God
 *    kept Jesus from dying, stay: Deedat, a Sunni, argued them out of the Christian's own book, not as what he held. So
 *    a member is told only never to say what he denies as his own belief.
 *  - Hebrew Israelites differ over who may be saved. A camp such as Israel United in Christ: "there is only one nation that
 *    can repent, and they are the Israelites" (their bank's row 39). The Israel of God, which keeps the Sabbath: "Salvation
 *    is open to ALL people" (row 54), and of those who teach that the northern tribes were the Gentiles, "They are wrong"
 *    (class notes, Aug 23, 2025). An independent teacher: "Christ came to rescue the sons of Adam; it's not just Israel"
 *    (row 56). He is told no more than that, since a row of his calls salvation "the CHILDRENS bread" (143). The new
 *    seeker's rows say both (118 and 143), so he is told nothing. The bank marks each such row with the kinds that say it,
 *    so none is left off here. */
const NEVER_ON_THE_CROSS = { denies: "that Jesus was put on the cross and lived through it, or swooned there", rows: [] };
const ONLY_ISRAEL_REPENTS = { denies: "that anyone of another nation can repent and be saved", rows: [] };
const NOT_HELD: Partial<Record<GroupId, Record<string, { denies: string; rows: number[] }>>> = {
  islam: {
    Layperson: NEVER_ON_THE_CROSS,
    "Street apologist (dawah)": NEVER_ON_THE_CROSS,
    Academic: NEVER_ON_THE_CROSS,
    "Shia (Twelver)": NEVER_ON_THE_CROSS,
    "Mosque elder": NEVER_ON_THE_CROSS,
    Ahmadi: { denies: "that another man was made to look like Jesus, that God took Jesus up to heaven alive, or that Jesus himself will come back", rows: [16, 62, 78, 84, 85, 86] },
    "Quran-only": { denies: "that another man was made to look like Jesus, or that Jesus himself will come down again", rows: [26, 78, 81, 82, 84, 85, 86, 88, 89] },
  },
  "hebrew-israelites": {
    "Camp member": ONLY_ISRAEL_REPENTS,
    "Camp teacher": ONLY_ISRAEL_REPENTS,
    "Sabbath keeper": { denies: "that only Israelites can be saved, or that the Gentiles in the Bible are scattered Israelites", rows: [] },
    "Independent Israelite": { denies: "that Christ came for Israel alone", rows: [] },
  },
};

/** A topic's rows, less those left off for that kind (NOT_HELD) and those the bank marks as another kind of member's
 *  ("*Ahmadi:* ..."). A mark may name several kinds ("*Camp member, camp teacher:* ..."), and the row is theirs alike.
 *  Every kind was once given them all, and a Sunni layperson who had said that another man was crucified in Jesus' place
 *  went on to say that Jesus himself swooned on the cross, which is the Ahmadi's (release run 51723506915). */
export function topicRowsFor(group: GroupId, topic: Topic, member: string): number[] {
  const claims = new Map(bankClaims(group)), kinds = personas(group), notHeld = NOT_HELD[group]?.[member]?.rows ?? [];
  return topic.rows.filter((row) => {
    const mark = ` ${flat(claims.get(row)?.match(/^\*([^*]+):\*/)?.[1] ?? "")} `;
    const theirs = kinds.filter((kind) => mark.includes(` ${flat(kind)} `));
    return (!theirs.length || theirs.includes(member)) && !notHeld.includes(row);
  });
}

export type Start = { topic: Topic; member: string; name: string } | { error: string };

export function practiceStart(group: GroupId, asked: { topic?: unknown; member?: unknown }, pick = (n: number) => Math.floor(Math.random() * n), traineeName = ""): Start {
  const topics = PRACTICE_TOPICS[group];
  const topic = asked.topic === undefined || asked.topic === "any" ? topics[pick(topics.length)] : topics.find((t) => t.id === asked.topic);
  if (!topic) return { error: "That topic is not one of this group's practice topics." };
  const members = practiceMembers(group);
  const member = asked.member === undefined ? members[pick(members.length)] : members.find((m) => m === asked.member);
  if (!member) return { error: "That kind of member is not one of this group's." };
  return { topic: { ...topic, rows: topicRowsFor(group, topic, member), denies: NOT_HELD[group]?.[member]?.denies }, member, name: chooseMemberName(group, traineeName, pick) };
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
