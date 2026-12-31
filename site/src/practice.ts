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
  /** In a practice, what the kind of member denies that others of his group hold (NOT_HELD). */
  denies?: string;
}

/** The first and last numbers of the rows that pull request #552 added to the end of each bank's first table, which say
 *  what members answer to the bank's own replies. Haiku's training leaves them out, to keep its requests short
 *  (blueprint #391, D13). Rows added since then stay in, so the range is closed. The Sikhs' bank came with such rows, 95
 *  to 123; the ones that their lesson or training plan sends the coach to stay in. */
export const GATHERED_FOR_PRACTICE: Record<GroupId, [number, number]> = {
  islam: [79, 112],
  "jehovahs-witnesses": [67, 92],
  "jewish-people": [52, 82],
  atheism: [81, 104],
  "icon-veneration": [60, 79],
  "latter-day-saints": [21, 41],
  sikhism: [101, 111],
};

export const PRACTICE_TOPICS: Record<GroupId, Topic[]> = {
  islam: [
    { id: "bible-changed", name: "Was the Bible changed?", rows: [4, 8, 10, 15, 18, 20, 26, 31, 32, 33, 34, 41, 42, 46, 79, 80, 83, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 205, 206, 207, 208, 209, 210, 211, 237, 241] },
    { id: "quran-confirms-gospel", name: "Does the Qur'an confirm the Gospel?", rows: [1, 2, 3, 5, 6, 7, 9, 13, 14, 17, 19, 23, 24, 25, 27, 28, 38, 81, 82, 83, 117, 122, 124, 125, 126, 127, 131, 132, 133, 134, 209, 210, 211, 236, 237] },
    { id: "crucifixion", name: "Was Jesus crucified?", rows: [16, 35, 36, 37, 52, 56, 62, 84, 85, 86, 87, 88, 89, 90, 129, 135, 136, 137, 138, 139, 140, 141, 206, 212, 213, 238, 239, 257] },
    { id: "bear-sins", name: "Can Jesus pay for my sins?", rows: [44, 55, 57, 58, 73, 91, 92, 93, 94, 95, 96, 97, 98, 99, 138, 141, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 214, 215] },
    { id: "jesus-god", name: "Is Jesus God, the Son of God?", rows: [43, 60, 63, 64, 65, 66, 67, 68, 99, 100, 101, 102, 103, 104, 105, 123, 128, 157, 158, 159, 160, 161, 162, 163, 164, 165, 166, 167, 168, 169, 170, 171, 172, 173, 174, 175, 176, 205, 207, 216, 217, 218, 219, 220, 221, 222, 223, 224, 225, 226, 227, 228, 229, 232, 235, 240, 245, 246] },
    { id: "paul", name: "Did Paul change Jesus' message?", rows: [39, 51, 69, 70, 71, 72, 90, 106, 107, 108, 109, 177, 178, 179, 180, 212, 228, 234, 243, 244, 257] },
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
    { id: "isaiah-53", name: "Who is the servant of Isaiah 53?", rows: [1, 2, 3, 4, 5, 6, 8, 10, 12, 13, 14, 15, 16, 17, 19, 23, 24, 25, 26, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 209] },
    { id: "messiah", name: "Is Jesus the Messiah?", rows: [6, 10, 11, 18, 20, 36, 37, 39, 42, 63, 64, 65, 66, 67, 68, 69, 77, 78, 79, 86, 92, 93, 94, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 171, 172, 173, 174, 175, 176, 177, 178, 179, 180, 181, 182, 183, 184, 185, 186, 189, 190, 191, 193, 194, 196, 201, 202] },
    { id: "jewish-believer", name: "Can a Jew believe in Jesus?", rows: [34, 35, 40, 41, 43, 50, 51, 70, 71, 72, 73, 74, 121, 131, 132, 133, 134, 135, 136, 137, 138, 139, 141, 185, 187, 188, 189, 193, 194, 195] },
    { id: "shema", name: "Does the Trinity break the Shema?", rows: [36, 42, 44, 45, 46, 47, 48, 49, 75, 76, 77, 78, 79, 80, 112, 120, 133, 136, 139, 142, 143, 144, 145, 146, 147, 173, 175, 192] },
    { id: "rabbis-forbid", name: "My rabbi says not to read it", rows: [7, 21, 22, 32, 38, 41, 62, 69, 70, 81, 82, 95, 96, 122, 124, 126, 134, 148, 149, 190, 197] },
  ],
  atheism: [
    { id: "logic", name: "Logic and reason", rows: [2, 3, 4, 5, 6, 7, 10, 11, 23, 29, 34, 42, 43, 81, 82, 83, 88, 105, 106, 107, 108, 192] },
    { id: "morality", name: "Right and wrong", rows: [17, 20, 24, 25, 32, 33, 39, 40, 41, 45, 52, 53, 54, 60, 61, 62, 84, 85, 86, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 193, 214] },
    { id: "order-of-nature", name: "The order of nature", rows: [8, 12, 29, 30, 31, 87, 88, 89, 90, 91, 122, 123, 124, 125, 128, 194, 216] },
    { id: "burden-of-proof", name: "Lack of belief and the burden of proof", rows: [1, 13, 14, 15, 19, 35, 44, 48, 87, 92, 93, 94, 95, 105, 124, 125, 127, 128, 129, 130, 131, 132, 133, 134, 135, 137, 196, 197, 198, 199, 212] },
    { id: "cross-immoral", name: "Is the cross immoral? Sacrifice and hell", rows: [49, 69, 70, 71, 72, 80, 96, 97, 98, 99, 100, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 193, 200, 215, 219] },
    { id: "evil", name: "Why does God allow evil?", rows: [18, 45, 61, 66, 74, 75, 76, 77, 78, 79, 101, 102, 103, 104, 119, 120, 139, 141, 154, 155, 156, 157, 211, 213] },
  ],
  "icon-veneration": [
    { id: "veneration-or-worship", name: "Veneration or worship?", rows: [1, 2, 3, 7, 8, 10, 19, 20, 21, 24, 26, 27, 31, 32, 35, 36, 37, 38, 41, 60, 61, 62, 63, 64, 65, 67, 69, 70, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 157, 158, 159, 160, 172] },
    { id: "councils", name: "What the councils command", rows: [11, 15, 29, 30, 39, 40, 65, 66, 73, 81, 84, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 161, 162, 163, 164, 165, 166, 167, 168, 178] },
    { id: "exodus-20", name: "Exodus 20 and images", rows: [3, 4, 5, 6, 9, 12, 13, 16, 18, 19, 21, 22, 28, 33, 67, 68, 69, 70, 73, 82, 83, 86, 87, 103, 104, 105, 106, 107, 169, 176] },
    { id: "crosses-relics", name: "You have crosses and relics too", rows: [14, 21, 23, 25, 31, 34, 71, 72, 80, 88, 108, 109, 110, 111, 173] },
    { id: "incarnation", name: "Does God becoming man allow images of Christ?", rows: [9, 28, 47, 48, 49, 50, 51, 65, 70, 73, 74, 75, 77, 93, 105, 106, 112, 160, 168, 170, 176, 177, 179] },
    { id: "wonder-icons", name: "Do weeping and wonder-working icons prove God approves?", rows: [6, 21, 23, 52, 53, 54, 55, 69, 73, 76, 112, 113, 114, 115, 116] },
    { id: "books-unlearned", name: "Are images books for the unlearned?", rows: [16, 31, 56, 57, 58, 59, 62, 63, 65, 77, 78, 79, 111, 112, 117, 174] },
  ],
  "latter-day-saints": [
    { id: "church-lost", name: "Was Christ's church lost?", rows: [1, 2, 3, 4, 5, 6, 8, 9, 11, 14, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 32, 34, 35, 38, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 90, 91, 92, 98, 142, 143, 153, 171, 172, 173, 174] },
    { id: "restoring", name: "Did the church need restoring?", rows: [7, 8, 10, 12, 17, 29, 30, 31, 32, 33, 34, 37, 38, 42, 43, 44, 47, 49, 53, 54, 58, 60, 61, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 90, 91, 92, 98, 142, 144, 145, 146, 147, 148, 149, 150, 153, 171, 173, 174, 176] },
    { id: "many-churches", name: "So many churches", rows: [8, 13, 15, 16, 17, 21, 34, 35, 36, 37, 38, 39, 40, 41, 60, 62, 66, 70, 74, 78, 83, 84, 87, 88, 89, 90, 91, 92, 98, 145, 150, 153, 174, 175] },
  ],
  sikhism: [
    { id: "account", name: "How does God forgive?", rows: [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 21, 22, 23, 25, 26, 27, 28, 31, 32, 33, 39, 40, 93, 95, 97, 98, 99, 100, 102, 118, 119, 120, 122, 123, 124, 127, 128, 130, 131, 132, 133, 134, 138, 141, 142, 145, 146, 147, 150, 151, 152, 153, 154, 156, 157, 158, 159, 182, 184, 188, 196, 210, 214, 219, 220] },
    { id: "cross-needed", name: "Why did Jesus have to die?", rows: [1, 4, 7, 9, 11, 13, 14, 15, 16, 17, 18, 19, 20, 24, 29, 30, 98, 99, 100, 101, 102, 103, 106, 114, 119, 120, 122, 124, 125, 126, 127, 128, 129, 130, 134, 135, 139, 140, 141, 143, 150, 151, 159, 160, 161, 162, 194, 212, 231, 241] },
    { id: "grace-and-deeds", name: "Can good deeds clear the account?", rows: [5, 23, 25, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 67, 92, 95, 96, 97, 99, 100, 104, 105, 129, 130, 131, 132, 133, 135, 136, 137, 138, 140, 142, 143, 144, 145, 146, 147, 148, 149, 151, 153, 154, 155, 156, 157, 181, 210, 212, 214, 219, 220, 224, 231, 236, 242] },
    { id: "jesus-and-guru", name: "Is Jesus God, or one guru among many?", rows: [42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 61, 64, 69, 70, 75, 91, 100, 103, 104, 107, 108, 109, 110, 116, 134, 135, 148, 160, 161, 162, 163, 164, 165, 166, 167, 168, 169, 170, 171, 172, 173, 174, 175, 176, 177, 178, 179, 180, 193, 211, 213, 218, 229, 230, 235, 240, 241, 243] },
    { id: "many-paths", name: "Do all paths lead to God?", rows: [35, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 80, 89, 100, 107, 108, 111, 112, 115, 116, 117, 121, 173, 178, 180, 181, 182, 183, 184, 185, 186, 187, 211, 213, 221, 240] },
    { id: "risen", name: "Did Jesus rise, and what comes after death?", rows: [19, 63, 64, 65, 66, 67, 68, 69, 70, 73, 94, 102, 110, 112, 113, 114, 174, 175, 186, 187, 188, 189, 190, 191, 192, 193, 194, 195, 196, 197, 198, 199, 200, 232] },
    { id: "family", name: "Can a Sikh follow Jesus?", rows: [58, 62, 71, 72, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 89, 90, 92, 93, 97, 99, 100, 102, 107, 108, 114, 115, 117, 198, 218, 221, 222, 223, 224, 225, 226, 227, 228, 229, 230, 235] },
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

/** The numbers of the rows in a group's second file. */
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
  sikhism: "Torn Account",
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
 *  list; those of the second file are left out of his sight too. The bank has a member use "the group's unmarked rows
 *  that fit him", and was not heeded: an Ahmadi, who had said that Jesus was taken down from the cross alive, went on to
 *  say that Allah made another man look like him, in two tries of two (release run 52344721108). He is told the claims
 *  and not the rows, since most rows also say things he holds.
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
 *    kept Jesus from dying, stay for all but the layperson and the Quran-only: Deedat, a Sunni, argued them out of the
 *    Christian's own book, not as what he held. So a member is told only never to say what he denies as his own belief.
 *  Beside each kind below is why the rest of its rows are left off, by the bank's table of personas, by the rows marked
 *  as his, or by a source of his own, read Dec 28, 2026. By that table some kinds know few verses, or rarely think about God;
 *  in practice talks held that day they argued like their group's teachers, so the rows that only a studied member would say
 *  are off their lists too. Where two rows answer one question in opposite ways, he keeps one. A further row that only one
 *  kind would say is marked as his in the bank, and not listed here. For the former Latter-day Saint, `only` lists the few
 *  unmarked rows that are still his, since most are not. */
const NEVER_ON_THE_CROSS = { denies: "that Jesus was put on the cross and lived through it, or swooned there" };
export const NOT_HELD: Partial<Record<GroupId, Record<string, { denies?: string; rows?: number[]; only?: number[] }>>> = {
  // Two older rows are one kind's each. Row 46 is a Christian friend's question, which only the layperson passes on. Row 108,
  // that Paul passed on a tradition older than he, is a scholar's; to the rest he would learn from no man (178).
  islam: {
    // He knows few verses, so not the commentators (81, 82), what a verse's Arabic, Hebrew or Greek means (23, 159, 213), old
    // manuscripts and scrolls, Josephus or the Gnostics (4, 80, 118, 128, 135, 136, 237), who really wrote a book or a verse of
    // it (106, 160, 205, 243), one Gospel set against another (119, 129, 207, 239, 249), or an answer that turns on a passage
    // he would have to know already, of the Bible (88, 89, 91, 100, 109, 110, 111, 117, 163, 167, 173, 177, 178, 179, 206, 208,
    // 218, 219, 220, 222, 224, 225, 226, 227, 229, 230, 233) or of the Qur'an (132, 133, 211, 236). Nor what teachers say more
    // than laypeople (121, 131), or a street preacher's opening and his way of debating (185, 200, 201). He sees the older ones
    // of these all the same, so he is told that he hasn't read the Bible.
    Layperson: { denies: `${NEVER_ON_THE_CROSS.denies}, or that he has read the Bible himself`, rows: [4, 23, 80, 81, 82, 88, 89, 91, 100, 106, 108, 109, 110, 111, 117, 118, 119, 121, 128, 129, 131, 132, 133, 135, 136, 159, 160, 163, 167, 173, 177, 178, 179, 185, 200, 201, 205, 206, 207, 208, 211, 213, 218, 219, 220, 222, 224, 225, 226, 227, 229, 230, 233, 236, 237, 239, 243, 249] },
    // He goes out to talk of the differences (183), and no one has warned him off (202). He came to Islam from a Catholic
    // school (248), so it is no news to him that Christians worship Jesus (43), and no mother taught him to pray (247). To him,
    // to the Shia and to the Quran-only the Gospel writers made up what Jesus foretold of his death (90, 206), so not that two
    // sayings alone are in doubt (106).
    "Street apologist (dawah)": { ...NEVER_ON_THE_CROSS, rows: [43, 46, 106, 108, 183, 202, 247] },
    // To him the Qur'an charges the readers and not the words (his row 127), and he is told so, and that no one made up words
    // for Jesus. So not those that say that the books were lost, changed or never written down (1, 8, 15, 18, 20, 24, 26, 79,
    // 113, 114, 116, 117, 121, 122, 125, 209, 210, 211, 236, 237), that take them for spoiled or kept only in part (2, 132,
    // 133), that the Qur'an means other books than those that Christians and Jews had (3, 23), that writers or the church made
    // up words or deeds for Jesus (90, 106, 110, 205, 206, 207, 239, 249), or that throw the Bible out for its faults (42, 129,
    // 130); 4, 80 and 118 tell only what the copies show. Paul passed on a tradition older than he (108), so the rising was not
    // borrowed from the pagans (180). Nicaea didn't choose the Gospels (115), and the Gospel of Barnabas is a forgery (123,
    // 220): Ali Ataie, SeekersGuidance, May 10, 2015, and July 15, 2013. He doesn't fear that Christians will make him doubt
    // (202).
    Academic: { denies: `${NEVER_ON_THE_CROSS.denies}, that the Qur'an says that the words of the Torah or the Gospel were lost or changed, or that the Gospel writers made up words for Jesus`, rows: [1, 2, 3, 8, 15, 18, 20, 23, 24, 26, 42, 46, 79, 90, 106, 110, 113, 114, 115, 116, 117, 121, 122, 123, 125, 129, 130, 132, 133, 178, 180, 202, 205, 206, 207, 209, 210, 211, 220, 236, 237, 239, 249] },
    // Prophets never sin (73: shiastudies.com, "Hazrat Adam (AS): Infallible or Sinner?"). He leans on no Sunni authority (26,
    // 81, 214), and grants that much of the Gospel remains, with the true books kept in a cave for the Mahdi (34, so not 24,
    // 116, 125 or 210). He asks through the Prophet and the Imams (152: seratonline.com, Dec 15, 2024), ranks Muhammad first
    // (240: al-Kafi, vol. 1, book 4, ch. 111), and calls Uthman's burning of the copies no act of respect (241: shiapen.com,
    // June 27, 2025). He tells of a childhood of his own (254, so not 247). God let Husayn be killed (254), so he doesn't say
    // that God would never leave a prophet to die (62).
    "Shia (Twelver)": { ...NEVER_ON_THE_CROSS, rows: [24, 26, 46, 62, 73, 81, 106, 108, 116, 125, 152, 210, 214, 240, 241, 247] },
    // It is he who gives the warning (202), and he doesn't come gladly to church (182) or tell a guest how many of his prayers
    // he has missed (247). Of all that Jesus said of his death, two sayings alone are in doubt to him (106), so not those that
    // call the rest made up too (90, 206).
    "Mosque elder": { ...NEVER_ON_THE_CROSS, rows: [46, 90, 108, 182, 202, 206, 247] },
    // The crucifixion is no doubtful thing to him, nor was another in Jesus' place (135, 136, 238; 123, by a book that says so:
    // Mirza Ghulam Ahmad, Jesus in India, p. 30). The sign of Jonah came true, and needs no set number of hours (36, so not
    // 137: Review of Religions, Apr 9, 2015). Jesus died, in Kashmir (142), so not that he didn't die (56), and he won't come
    // back himself (176). The dead whom he raised were dead in spirit (170: Al Hakam, July 14, 2023). His people invite
    // Christians to speak (202: Al Hakam, Dec 23, 2022). Those who "read the Book before" are to him the Qur'an's own readers
    // (134, so not 5, 28 or 132). He blames Paul for Jesus' being called God (227), and puts Muhammad above every prophet (240:
    // Malfoozat, vol. II, p. 174). He rests his case on what the Gospels say that Jesus foretold, prayed and suffered, so not
    // those that call their words invented, or dismiss them all (90, 106, 129, 206, 249); he doubts only the one saying, in
    // Mark 8:31 (257). He was raised a Christian and joined as a grown man (255, so not 43 or 247).
    Ahmadi: { denies: "that another man was made to look like Jesus, that God took Jesus up to heaven alive, or that Jesus himself will come back", rows: [5, 16, 28, 43, 46, 56, 62, 78, 84, 85, 86, 90, 106, 108, 123, 129, 132, 135, 136, 137, 170, 176, 202, 206, 227, 238, 240, 247, 249] },
    // Hadith, the old teachers and their chains of narrators (120, 121, 143, 162, 214). Jesus' body was on the cross, his life
    // already ended (138, 140), so not 56 or 62, nor that it is in doubt or was another's (123, 135, 136, 238); and no one
    // waits for him to come back (176). By Rashad Khalifa, whom row 140 follows, two verses were added to the written Qur'an
    // (114, 241: Appendix 24), we are on earth for a crime of our own (154, 215: Appendix 7), "We" is God with his angels (221:
    // Appendix 10), and no messenger ranks above another (220: Appendix 24). Prophets sinned (153: Quran Talk Blog, Oct 13,
    // 2023), Q 6:115 is of the Qur'an itself (124), and for a belief he does want a verse of it (125). It affirms only the
    // Gospel given to Jesus, and nothing of the New Testament (38, so not 25 or 132). He tells of a childhood of his own (253,
    // so not 247).
    "Quran-only": { denies: "that another man was made to look like Jesus, or that Jesus himself will come down again", rows: [25, 26, 46, 56, 62, 78, 81, 82, 84, 85, 86, 88, 89, 106, 108, 114, 120, 121, 123, 124, 125, 132, 135, 136, 143, 153, 154, 162, 176, 214, 215, 220, 221, 238, 241, 247] },
  },
  // Row 48, an older one, tells what held a man who left: to doubt is to be put out, with the elders watching. A Witness in
  // good standing doesn't speak of them so.
  "jehovahs-witnesses": {
    // He hasn't studied for longer than you have lived (34), never heard of 1935 (33, so not 101), and gives the plain answer
    // on Michael (35, so not 124). He is months in, so not the finer points of the new covenant (100), what the Greek, the
    // Hebrew or an old version says (116, 120, 172, 173, 174, 197), or Acts 5 answered out of Luke 10 (187). He is polite, and
    // leaves a quarrel to his partner (157, 158); he has no students to go to instead (159). He came in as a grown man (203, so
    // not 204).
    "New publisher": { rows: [34, 48, 100, 101, 116, 120, 124, 157, 158, 159, 172, 173, 174, 187, 197, 204] },
    // These two know of 1935 (101, so not 33), and that no verse says outright that Jesus is Michael (124, so not 35). They
    // have their answers to John 1:1 and Titus 2:13 ready (59, 87), so neither is won by them at a first reading (45).
    "Senior publisher": { rows: [33, 35, 45, 48] },
    Elder: { rows: [33, 35, 45, 48] },
    // A meal that no one eats makes no sense to him (24, so not 95 or 99). His mind has moved (130, so not 34), he dreads being
    // shunned (129), and he pulls back rather than cut in or pass over your answers (157, 158). He sits in the back and feels
    // nothing of what is said on the stage (206), so he doesn't praise the organization (88, 90, 91), and he is no zealous
    // preacher with better students or a course to offer, nor glad that he made it his life's work (104, 147, 159, 204, 207).
    // He too may never have heard of 1935 (33, so not 101), and he grants what no verse says (124, so not 35).
    "Fading Witness": { rows: [34, 35, 88, 90, 91, 95, 99, 101, 104, 129, 147, 157, 158, 159, 204, 207] },
  },
  "jewish-people": {
    // He doesn't believe in the God of the Bible, and to him no one will drop from the sky (204, 157, 113), so not those that
    // speak from faith, for God (48, 72) or from keeping the Torah, and he waits for no Messiah (104, 203). He has never read
    // Isaiah 53, so not those that argue from its words, its Hebrew or its old readers, or say how to read it (1, 2, 3, 4, 5,
    // 12, 13, 14, 15, 16, 17, 52, 53, 54, 55, 56, 58, 59, 60, 61, 62, 83, 90, 91, 92, 208, 209). To him Jesus was a good Jew
    // (20, 36, so not 165). Being Jewish is family and culture to him (199), so he doesn't quote the sages (66, 67, 68, 147),
    // ask his rabbi (41), weigh the Hebrew of the Shema (45, 49), answer a Christian's verses out of the Tanakh (11, 63, 65,
    // 75, 76, 77, 78, 79, 81, 84, 86, 94, 98, 99, 101, 102, 103, 106, 107, 108, 109, 112, 115, 116, 120, 123, 125, 130, 136,
    // 142, 171, 172, 173, 174, 175, 176, 178, 180, 181, 185, 191, 201, 202) or tell what the New Testament says or its first
    // believers did (71, 80, 87, 105, 110, 114, 117, 118, 124, 143, 144, 146, 195, 196). Row 145 names a rabbi, but its weight
    // is plain sense, and he has few other rows on the Shema. Every kind sees the older rows, whatever its list, so what he has
    // never read, and doesn't believe, is among the things that he denies; so it is with the others here who deny something.
    "Secular Jew": { denies: "that he believes in the God of the Bible, keeps the commandments, goes by what any rabbi says, or has read Isaiah 53 or the New Testament", rows: [1, 2, 3, 4, 5, 11, 12, 13, 14, 15, 16, 17, 21, 22, 39, 41, 45, 48, 49, 52, 53, 54, 55, 56, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 71, 72, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 89, 90, 91, 92, 94, 98, 99, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 112, 114, 115, 116, 117, 118, 120, 122, 123, 124, 125, 130, 131, 132, 134, 136, 142, 143, 144, 146, 147, 148, 149, 165, 171, 172, 173, 174, 175, 176, 177, 178, 180, 181, 182, 183, 184, 185, 186, 191, 194, 195, 196, 201, 202, 203, 208, 209] },
    // He knows Rashi: Isaiah's servant is Israel, who atoned for the nations (58, so not 17, 19 or 209), and God himself stood
    // with Abraham, whose three visitors were angels (147, so not 76, where the angel speaks as the LORD). Jesus kept the Torah
    // (20, so not 165). A gentile may worship as Christians do (133, so not 48). He does believe in God (138). He knows why
    // Jews don't believe in Jesus (64, 202, so not 140). He reads the JPS Bible, and not the Hebrew (208). He would gladly read
    // the New Testament, and may not (21, 22, so not 37, 38 or 190), so he doesn't tell what is in it or take it apart (14, 15,
    // 60, 61, 71, 80, 87, 105, 106, 110, 115, 117, 118, 124, 143, 144, 146, 195, 196); 69 and 70 stay, since they repeat what
    // his people say of that book, and 101, 116, 123, 135 and 174, since they answer out of his own Bible.
    "Traditional Jew": { denies: "that he has read the New Testament", rows: [14, 15, 17, 19, 37, 38, 48, 60, 61, 71, 76, 80, 87, 105, 106, 110, 115, 117, 118, 124, 138, 140, 143, 144, 146, 165, 190, 195, 196, 208, 209] },
    // These three know whom the chapter means (not 19) and why Jews say no to Jesus (140). To them he broke the Sabbath and
    // mocked the Law, as the student and the teacher say (165, so not 20, 36 or 179). A Jew must believe in God (138, 139) and
    // not take another road (128), and has a share in the world to come (158: Mishnah Sanhedrin 10:1). The student and the
    // teacher argue from the Hebrew that Isaiah 53 has no atonement (17, so not 58, which each is told that he denies), and
    // from the New Testament, so not those of one who won't look at it, may not, or must first ask his rabbi (21, 22, 32, 37,
    // 38; for the teacher 41 too). The student has the angel speak as the LORD (76, so not 147); the other two hold with Rashi.
    //   The Haredi takes Isaiah 53 for a Christian document (29), so he doesn't argue its Hebrew or its place in the Tanakh,
    // or offer to read it with you (2, 3, 13, 54, 83, 84, 90, 208), and he holds with Rashi on whom the servant healed (58,
    // so not 209). He has not read the New Testament, may not, and doesn't care to (21, 37, so not 22 or 38), so he doesn't
    // tell who wrote it, what it says of Jesus or what its first believers held (14, 15, 60, 61, 69, 70, 71, 80, 87, 101,
    // 105, 106, 110, 114, 115, 116, 117, 118, 123, 124, 130, 143, 144, 146, 165, 174, 195, 196). He quotes no Buber (170),
    // few like him have studied Hosea (177), and he asks no gentile to his Seder (162: Beitzah 21b).
    "Counter-missionary student": { denies: "that Israel's suffering atoned for the sins of the nations", rows: [19, 20, 21, 22, 32, 36, 37, 38, 58, 128, 138, 139, 140, 147, 158, 179] },
    "Haredi on the street": { denies: "that he has read the New Testament, or knows what it says of Jesus, of Paul or of the first believers", rows: [2, 3, 13, 14, 15, 17, 19, 20, 22, 36, 38, 54, 60, 61, 69, 70, 71, 76, 80, 83, 84, 87, 90, 101, 105, 106, 110, 114, 115, 116, 117, 118, 123, 124, 128, 130, 138, 139, 140, 143, 144, 146, 158, 162, 165, 170, 174, 177, 179, 195, 196, 208, 209] },
    "Orthodox outreach (Aish)": { denies: "that Israel's suffering atoned for the sins of the nations", rows: [19, 20, 21, 22, 32, 36, 37, 38, 41, 58, 76, 128, 138, 139, 140, 158, 179] },
    // He rejected religion years ago (152, 160): no rabbi, no prayer, no warning from God (48, 120), no Messiah to come (104,
    // 203), no prophecy come true (177), no people that God wants to last (72) and no warm word for the many paths (128). He
    // never looked at the prophecies of the Messiah (his row 152), so he has no answers to them (63, 77, 78, 79, 107, 108, 109,
    // 112, 125, 171, 172, 175, 178). He was never taught Isaiah 53 (1, 2, 3, 4, 5, 8, 12, 13, 14, 15, 16, 17, 52, 53, 54, 55,
    // 56, 58, 59, 60, 61, 62, 83, 84, 90, 91, 92, 208, 209), and left in his teens, so he doesn't answer a Christian's verses
    // with others (76, 86, 94, 102, 116, 121, 123, 130, 173, 174, 176, 185, 201, 202); some that do so stay, such as 65, 75 and
    // 142, as what a boy raised so may remember. He was raised without the New Testament, so he doesn't say what is in it or
    // take it apart (20, 69, 70, 71, 80, 87, 105, 106, 110, 115, 117, 118, 124, 143, 144, 146, 195, 196).
    "Raised Orthodox, now atheist": { denies: "that he believes in God, prays or keeps the commandments, that he goes by what any rabbi says, or that he was ever taught Isaiah 53 or the New Testament", rows: [1, 2, 3, 4, 5, 8, 12, 13, 14, 15, 16, 17, 20, 21, 22, 39, 41, 48, 52, 53, 54, 55, 56, 58, 59, 60, 61, 62, 63, 64, 66, 69, 70, 71, 72, 74, 76, 77, 78, 79, 80, 82, 83, 84, 85, 86, 87, 89, 90, 91, 92, 94, 97, 101, 102, 104, 105, 106, 107, 108, 109, 110, 112, 115, 116, 117, 118, 120, 121, 122, 123, 124, 125, 128, 130, 131, 132, 134, 143, 144, 146, 147, 148, 149, 165, 171, 172, 173, 174, 175, 176, 177, 178, 182, 183, 184, 185, 186, 194, 195, 196, 201, 202, 203, 208, 209] },
  },
  // Many of these tell of one life, or answer one question their own way. So the religion he believed (197) goes to some kinds,
  // and to others not. So do God's second chance, taken or thrown back (150, 151), whether he is hell bound (151, so not 149),
  // and whether Jesus claimed to be God, was mourned by his friends or ever lived (162, 169 and 221, or 202). The philosophy
  // student and the naturalist hold that logic was there before minds, or just is the way it is, and that nature's order must
  // be assumed (34, 81, 83, 88, 107); the others, that logic is ours, and that the order has been seen to hold (2, 3, 4, 23,
  // 42, 87, 194). To some, good and evil hold whatever anyone thinks (117, so not 25, 32, 39, 41, 60 or 61), or harm measures
  // them for all (45, so not 32, 39, 60 or 61); to others neither is so, and to two of these nothing is absolutely wrong (39,
  // so not 32, 61, 118 or 193). The casual man alone is at a loss whether a massacre was evil (61); the rest would have an
  // answer. The online atheist, the debater, the scientist and the contemplative naturalist wouldn't say "Maybe God is okay"
  // (190).
  atheism: {
    // Religion was "the biggest non-issue" at home (205, so not 112), and he takes no side (159), so he calls himself nothing
    // (15, 113, 127, 175, 189), rails at no one (74, 119, 191) and doesn't argue that no God is there (1, 82, 89, 129, 130, 133,
    // 218). He is unpracticed: none of the hardest philosophy or the debaters' words (5, 62, 83, 90, 107, 116), and no answer
    // that needs the Bible, its scholars or the church's teaching (93, 95, 137, 154, 162, 169, 204, 221, 224).
    "Casual unbeliever": { rows: [1, 5, 15, 34, 39, 45, 62, 74, 81, 82, 83, 88, 89, 90, 93, 95, 107, 112, 113, 116, 117, 119, 127, 129, 130, 133, 137, 151, 154, 162, 169, 175, 189, 191, 197, 202, 204, 218, 221, 224] },
    // He wants to debate (175). He says openly that he is an atheist, so he doesn't put off an invitation as one who hides it
    // does (171). His father is alive, and still religious (126, so not 155).
    "Online atheist": { rows: [34, 39, 45, 61, 81, 83, 88, 107, 117, 149, 150, 155, 162, 169, 171, 175, 190, 197, 221] },
    // Nothing would change his mind at one stroke (his row 131, so not 48 or 94). He tells openly how he stopped believing
    // (230), so he doesn't put off an invitation as one who hides it does (171), and he likes to argue (157, so not 175).
    "Philosophy student": { rows: [2, 3, 4, 23, 25, 32, 39, 41, 42, 48, 60, 61, 87, 94, 151, 171, 175, 194, 202] },
    // He did believe (163, 198), and begged God to show himself (170, so not 218).
    "Ex-Christian": { rows: [34, 39, 45, 61, 81, 83, 88, 107, 117, 151, 202, 218] },
    // Nothing is absolutely wrong, and there is no measure outside us (39, so not 45 or 117). He is warm: he mocks no one (62,
    // 191). It is his son whom he has buried (166, so not a murdered father, 155).
    "Humanist chaplain": { rows: [32, 34, 45, 61, 62, 81, 83, 88, 107, 117, 118, 151, 155, 191, 193, 202] },
    // "There are no such things as 'objective moral values'" (117: Dan Barker, ffrf.org, April 1999), but harm can be measured,
    // and that is evil (45, so not 32, 39 or 60). He debates his view (175) and doesn't hide it (171), and is quick with an
    // answer (61). He preached for years (225), so he fears no hard question in a church (174).
    "Seasoned debater": { rows: [32, 34, 39, 60, 61, 81, 83, 88, 107, 117, 149, 150, 162, 169, 171, 174, 175, 190, 221] },
    // "I don't believe in objective morality" (45, 117, 193: Sean Carroll, "Morality and Basketball," Discover). We are atoms and
    // nothing immaterial (51, so not 82). He says openly that he doesn't believe (226, so not 171).
    "Scientist-materialist": { rows: [32, 34, 45, 61, 81, 82, 83, 88, 107, 117, 118, 151, 171, 190, 193, 197, 202] },
    // His was "a totally secular upbringing" (227, so not 112). Nothing can justify the laws of logic (54, so not 34). There
    // are truths about right and wrong (117), and wars of religion aren't really over money or politics (184: Sam Harris,
    // Religion & Ethics NewsWeekly, Jan 5, 2007). He too says openly what he thinks (227, so not 171).
    "Contemplative naturalist": { rows: [2, 3, 4, 23, 25, 32, 34, 39, 41, 42, 60, 61, 87, 112, 151, 171, 184, 190, 194, 197, 202] },
    // He dislikes the word "atheist," and will "embrace the evidence if it's there" (56, 57), so not those that call him one or
    // say that no one is there (1, 15, 82, 113, 127, 130, 133, 175, 189, 218). He can't tell whether Jesus was the savior (167,
    // so not 162 or 204), and he mocks no one (191).
    Agnostic: { denies: "that he is an atheist, or that he knows there is no God", rows: [1, 15, 34, 39, 45, 61, 81, 82, 83, 88, 107, 113, 117, 127, 130, 133, 151, 162, 175, 189, 191, 197, 202, 204, 218] },
    // He believes "undoubtedly in one creator," a force that is love, and many lives (158, 177, 121, 153). To him people are
    // good, and all religions hold the same values (58, 158, so not 25 or 85). Things happen for a reason (177, so not 74, 102,
    // 155 or 213), karma keeps justice (121, so not 32, 40, 60 or 61), and he believes with no proof (158, so not 19 or 95). He
    // mocks no one (62), doesn't argue the atheist's side (89, 93, 101, 107), and has someone to thank for a morning (222).
    "Spiritual but not religious": { denies: "that he is an atheist, that nothing is there beyond matter, or that death is the end", rows: [1, 8, 13, 14, 15, 19, 25, 30, 32, 34, 39, 40, 45, 48, 60, 61, 62, 74, 79, 81, 82, 83, 85, 88, 89, 92, 93, 94, 95, 101, 102, 107, 111, 113, 117, 119, 122, 124, 125, 127, 128, 129, 130, 133, 135, 151, 155, 160, 165, 175, 189, 190, 191, 202, 209, 213, 217, 218, 222] },
  },
  // Asked whether they are saved, the cradle Orthodox and the convert say that they were, at Calvary (129, so not 118); the
  // cradle Catholic doesn't know what is meant (his row 122, so neither); the rest won't say so flatly (118, so not 129).
  "icon-veneration": {
    // A wonder is God's own sign to him, since only the Holy Spirit works such things (52, so not 76, 113 or 116), though he
    // would have it tested (53). An icon is a lesson and a reminder to him, and the commandment doesn't forbid it (16, 26, 57,
    // so not 74 or 79). His church has icons and no statues (18, 31, 41), and he venerates and does not worship (1, so not 2,
    // 62 or 72, which need the Greek explained). No one could draw God before he became man (9, 50, so not 70). He knows few
    // verses, so not what a word of one means (82, 124, 158), the councils and the old teachers (29, 30, 48, 93, 94, 105, 160,
    // 163, 164, 165, 179), what a passage fails to prove (100, 101, 161), a priest's sum on the commandment (104) or an answer
    // from passages that nobody has named (12, 13, 19, 22); and it is a strict man who holds that the canons forbid a visit to
    // your church (135). Polycarp's bones (108) stay: such a story is told in church, and "You have crosses and relics too" has
    // few rows of his.
    "Cradle Orthodox": { rows: [2, 12, 13, 18, 19, 22, 29, 30, 31, 41, 48, 62, 70, 72, 74, 76, 79, 82, 93, 94, 100, 101, 104, 105, 113, 116, 118, 124, 135, 158, 160, 161, 163, 164, 165, 179] },
    // "We don't worship statues, they're reminders," nor the cross (2, 62, 72, 88). A weeping image is doubted until it is
    // proven (114, so not 52). He knows few verses, so not what a word of one means (18, 61, 82, 111, 124, 158), the councils
    // and the old teachers (29, 30, 48, 93, 94, 95, 105, 106, 108, 160, 163, 164, 165, 166, 179), what a passage fails to prove
    // (100, 161), a priest's sum on the commandment (104), or an answer from passages that nobody has named (12, 13, 19, 22,
    // 150). He is only puzzled that anyone objects, so he calls no one a heretic (92), turns no clever answer (159) and hands
    // out no book in defense of the faith (154).
    "Cradle Catholic": { rows: [2, 12, 13, 18, 19, 22, 29, 30, 48, 52, 61, 62, 72, 82, 88, 92, 93, 94, 95, 100, 104, 105, 106, 108, 111, 118, 124, 129, 150, 154, 158, 159, 160, 161, 163, 164, 165, 166, 179] },
    // Neither rests his case on a wonder (76, 116, so not 52). The convert was an evangelical, with no icon corner or medal
    // (138, 139), and says that before Christ no one could draw God (50, so not 70), and that an icon is no mere lesson or
    // reminder (79, 185, so not 16, 26, 56 or 57). The priest says that God had been seen (70, so not 9, 50 or 51), and with
    // the Fathers that images are the books of the unlearned (56, 57, so not 79). No priest is a mother (139, 143), waits for a
    // trained teacher (134) or goes to a Mass that another says (136).
    "Convert apologist": { rows: [16, 26, 52, 56, 57, 70, 118, 138, 139] },
    Priest: { rows: [9, 50, 51, 52, 79, 129, 134, 136, 139, 143] },
    // No statues (31, 41, 89, by his row 107). The honor is "relative," not worship (62, 72, 88), and a weeping image is doubted
    // (114, so not 52). The East counts the word on images as the second commandment (103), and stands on Sundays (90:
    // Aleteia, April 6, 2019).
    "Eastern Catholic": { rows: [31, 41, 52, 62, 72, 88, 89, 90, 103, 129] },
    // To him no one is bound to it (40), so it is no heresy to refuse (29, 92, 160), nor idolatry, nor a slight to Christ (49,
    // 50, 72).
    "Anglo-Catholic": { denies: "that anyone must venerate an image", rows: [29, 49, 50, 72, 92, 129, 160] },
  },
  // The junior missionary takes the gates of Hades for what each believer is kept from (22); the rest, for the death that the
  // church came back from (4, 21, 45, so not 22).
  "latter-day-saints": {
    // The junior follows the first lesson, so not the passages (46, 47, 68, 142, 143, 155, 183), what a verse's Greek means
    // (11, 23, 30), the old writers and the digs (165, 172, 176) or the Protestants' quarrels (175) that lie outside it. The
    // rock, the gates of Hades, the Three Nephites' keys and Daniel's stone are what a man home from his mission has read (3,
    // 4, 12, 20, 21, 45).
    "Junior missionary": { rows: [3, 4, 11, 12, 20, 21, 23, 30, 45, 46, 47, 68, 142, 143, 155, 165, 172, 175, 176, 183] },
    // John lost the authority to run the church (his row 55, so not 20), and at times no truth was on the earth (23, so not 53).
    "Senior missionary": { rows: [20, 22, 53] },
    // The gospel stayed on the earth, and the priesthood was lost (his rows 43 and 44, so not 23, 26, 52 or 173). He is home,
    // so he says nothing that a pair says at work (114, 117, 118, 139, 141, 157); nor do the two below, though the active
    // member may ask his stake president (139).
    "Returned missionary": { rows: [22, 23, 26, 52, 114, 117, 118, 139, 141, 157, 173] },
    // He knows few verses, so not the answers that turn on one he would have to know already (46, 47, 50, 52, 57, 68, 69, 79,
    // 82, 142, 143, 144, 147, 155, 183) or on its Greek (11, 23, 30), nor the old writers, the digs and the Protestants'
    // quarrels (66, 165, 172, 175, 176). One who prays and hears nothing waits (his row 151, so not 86). He fears that he will
    // never make it (his row 103, so not 100 or 105).
    "Active member": { rows: [11, 22, 23, 30, 46, 47, 50, 52, 57, 66, 68, 69, 79, 82, 86, 100, 105, 114, 117, 118, 141, 142, 143, 144, 147, 155, 157, 165, 172, 175, 176, 183] },
    // He is "just not sure," has had no answer to his prayers, can't hold that one church is the true one, and wonders about an
    // apostasy today (93, 94, 89, 59), so not those that are sure of it all (41, 74, 78, 84, 87, 120, 137, 173, 177 and the
    // rest), or that have the truth gone from the earth (23).
    "Fading member": { rows: [15, 22, 23, 33, 40, 41, 73, 74, 78, 84, 85, 86, 87, 88, 111, 114, 116, 117, 118, 120, 136, 137, 139, 141, 157, 164, 166, 173, 177, 183, 184] },
    // To him there was no Great Apostasy, and all religion is man's work (60, 98). What is left to him is the quarrels of
    // Christians (35, 175), and that their Bible was once unfinished (146).
    "Ex-member, done with religion": { denies: "that his old church, or any other, is the true one, that Joseph Smith or any man since was God's prophet, or that Christ's church was lost and then restored", only: [35, 146, 175] },
  },
  sikhism: {
    // To him all paths lead to God (the bank's table of personas), so not 60, which calls that "totally false". He has not read
    // the books or the Granth closely, so not the rows that argue from them.
    "Cultural Sikh": { denies: "that only some paths lead to God", rows: [60, 124, 125, 126, 127, 128, 129, 130, 132, 133, 134, 136, 139, 144, 145, 148, 149, 150, 151, 152, 160, 162, 163, 164, 165, 166, 167, 168, 172, 174, 177, 179, 180, 188, 190, 191, 192, 217, 223, 225, 227, 234, 235, 240, 241] },
    // He praises the langar where all sit level (212), so he doesn't bring up the villages' separate gurdwaras (224).
    "Student speaker": { rows: [224] },
    // His vow keeps him from praying with Christians (216) or being easy about Jesus (218), and he is courteous, so not the sneers
    // (240, 241).
    "Initiated Sikh": { rows: [216, 218, 240, 241] },
    // He seats every guest as an equal (210), so not 224, and he came to feed a guest, not to attack the guest's book.
    "Gurdwara volunteer": { rows: [124, 125, 126, 169, 224, 233, 240, 241] },
    // Gentle and unhurried, so not the comments that sneer.
    "Gurdwara reader": { rows: [124, 125, 126, 169, 216, 233, 240, 241] },
    // His own row 68 has no salvation in an afterlife, and 31 no judge and no account books: so no written account (33),
    // cycle of births (37, 96) or soul reborn (67), nor any later row that rests on one of these or on a wonder.
    "Reformist Sikh": { denies: "that a judge keeps books on the dead, or that the soul is reborn or saved after death", rows: [33, 37, 67, 96, 131, 134, 135, 138, 152, 156, 158, 159, 173, 177, 178, 194, 195, 199, 216, 217, 221, 222] },
    // Raised in a church, with no Sikh father or village, so not the rows that speak from one; and he honors Jesus, so not that
    // there never was such a man (241).
    "Convert to Sikhism": { rows: [213, 216, 218, 221, 222, 224, 225, 227, 237, 241] },
    // He is sure of little, so not the rows that speak as one who trusts the Guru's word and has found rest in it.
    "Doubting Sikh": { denies: "that the rites or the prayers of his people have given him peace", rows: [130, 131, 133, 134, 135, 138, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 170, 172, 173, 174, 175, 177, 182, 184, 187, 188, 189, 191, 195, 197, 199, 211, 216, 217, 218, 223, 225, 235, 240] },
  },
};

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

/** Whether a kind of member says a row: not when it is marked as another kind's or the other church's, or is left off for
 *  his kind (NOT_HELD). Every kind was once given them all, and a Sunni layperson who had said that another man was
 *  crucified in Jesus' place went on to say that Jesus himself swooned on the cross, which is the Ahmadi's (release run
 *  51723506915). */
export function saidBy(group: GroupId, member: string): (row: number) => boolean {
  const marked = marks(group), { rows = [], only } = NOT_HELD[group]?.[member] ?? {};
  return (row) => {
    const { kind, church } = marked.get(row) ?? {};
    if (kind) return kind === member;
    if (only ? !only.includes(row) : rows.includes(row)) return false;
    return !church || !(member in CHURCH) || CHURCH[member] === church;
  };
}

/** A topic's rows, less those that this kind of member does not say. */
export const topicRowsFor = (group: GroupId, topic: Topic, member: string): number[] => topic.rows.filter(saidBy(group, member));

/** The rows of the group's second file that a practice is given (practiceSystem in src/materials.ts). Those in no topic that
 *  every kind of member says, such as openings and partings, are every practice's. For this one alone there are its topic's, and
 *  those in no topic that only some kinds or one church say: in the first list they would part his cache from the others'.
 *  The former Latter-day Saint says few of the rows they share, so his practices have a cache apart, with all of his in no topic. */
export function moreFor(group: GroupId, topic: Topic, member: string): More {
  const inTopics = new Set(PRACTICE_TOPICS[group].flatMap((t) => t.rows)), kinds = NOT_HELD[group] ?? {};
  const someSay = new Set([...marks(group).keys(), ...Object.values(kinds).flatMap((kind) => kind.rows ?? [])]);
  const his = furtherRows(group).filter(saidBy(group, member)), free = his.filter((row) => !inTopics.has(row));
  const every = kinds[member]?.only ? free : free.filter((row) => !someSay.has(row));
  return { every, here: his.filter((row) => topic.rows.includes(row) || (free.includes(row) && !every.includes(row))) };
}

export type Start = { topic: Topic; member: string; name: string } | { error: string };

export function practiceStart(group: GroupId, asked: { topic?: unknown; member?: unknown }, pick = (n: number) => Math.floor(Math.random() * n), traineeName = ""): Start {
  const topics = PRACTICE_TOPICS[group];
  const topic = asked.topic === undefined || asked.topic === "any" ? topics[pick(topics.length)] : topics.find((t) => t.id === asked.topic);
  if (!topic) return { error: "That topic is not one of this group's practice topics." };
  const members = practiceMembers(group);
  const member = asked.member === undefined ? members[pick(members.length)] : members.find((m) => m === asked.member);
  if (!member) return { error: "That kind of member is not one of this group's." };
  return { topic: { ...topic, rows: topicRowsFor(group, topic, member), more: moreFor(group, topic, member), denies: NOT_HELD[group]?.[member]?.denies }, member, name: chooseMemberName(group, traineeName, pick) };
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
