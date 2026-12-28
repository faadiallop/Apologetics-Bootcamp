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

export const PRACTICE_TOPICS: Record<GroupId, Topic[]> = {
  islam: [
    { id: "bible-changed", name: "Was the Bible changed?", rows: [4, 8, 10, 15, 18, 20, 26, 31, 32, 33, 34, 41, 42, 46, 79, 80, 83, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 205, 206, 207, 208, 209, 210, 211, 237, 241] },
    { id: "quran-confirms-gospel", name: "Does the Qur'an confirm the Gospel?", rows: [1, 2, 3, 5, 6, 7, 9, 13, 14, 17, 19, 23, 24, 25, 27, 28, 38, 81, 82, 83, 117, 122, 124, 125, 126, 127, 131, 132, 133, 134, 209, 210, 211, 236, 237] },
    { id: "crucifixion", name: "Was Jesus crucified?", rows: [16, 35, 36, 37, 52, 56, 62, 84, 85, 86, 87, 88, 89, 90, 129, 135, 136, 137, 138, 139, 140, 141, 142, 206, 212, 213, 238, 239] },
    { id: "bear-sins", name: "Can Jesus pay for my sins?", rows: [44, 55, 57, 58, 73, 91, 92, 93, 94, 95, 96, 97, 98, 99, 138, 141, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 214, 215] },
    { id: "jesus-god", name: "Is Jesus God, the Son of God?", rows: [43, 60, 63, 64, 65, 66, 67, 68, 99, 100, 101, 102, 103, 104, 105, 123, 128, 157, 158, 159, 160, 161, 162, 163, 164, 165, 166, 167, 168, 169, 170, 171, 172, 173, 174, 175, 176, 205, 207, 216, 217, 218, 219, 220, 221, 222, 223, 224, 225, 226, 227, 228, 229, 232, 235, 240, 245, 246] },
    { id: "paul", name: "Did Paul change Jesus' message?", rows: [39, 51, 69, 70, 71, 72, 90, 106, 107, 108, 109, 177, 178, 179, 180, 212, 228, 234, 243, 244] },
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
    { id: "messiah", name: "Is Jesus the Messiah?", rows: [6, 10, 11, 18, 20, 36, 37, 39, 42, 63, 64, 65, 66, 67, 68, 69, 77, 78, 79, 86, 92, 93, 94, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 131, 132, 171, 172, 173, 174, 175, 176, 177, 178, 179, 180, 181, 182, 183, 184, 185, 186, 189, 190, 191, 193, 194, 196] },
    { id: "jewish-believer", name: "Can a Jew believe in Jesus?", rows: [34, 35, 40, 41, 43, 50, 51, 70, 71, 72, 73, 74, 121, 131, 132, 133, 134, 135, 136, 137, 138, 139, 140, 141, 185, 187, 188, 189, 193, 194, 195] },
    { id: "shema", name: "Does the Trinity break the Shema?", rows: [36, 42, 44, 45, 46, 47, 48, 49, 75, 76, 77, 78, 79, 80, 112, 120, 133, 136, 139, 142, 143, 144, 145, 146, 147, 173, 175, 192] },
    { id: "rabbis-forbid", name: "My rabbi says not to read it", rows: [7, 21, 22, 32, 38, 41, 62, 69, 70, 81, 82, 95, 96, 122, 124, 126, 134, 148, 149, 190, 197] },
  ],
  atheism: [
    { id: "logic", name: "Logic and reason", rows: [2, 3, 4, 5, 6, 7, 10, 11, 23, 29, 34, 42, 43, 81, 82, 83, 88, 105, 106, 107, 108, 192] },
    { id: "morality", name: "Right and wrong", rows: [17, 20, 24, 25, 32, 33, 39, 40, 41, 45, 52, 53, 54, 60, 61, 62, 84, 85, 86, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 193, 214] },
    { id: "order-of-nature", name: "The order of nature", rows: [8, 12, 29, 30, 31, 87, 88, 89, 90, 91, 122, 123, 124, 125, 126, 194, 216] },
    { id: "burden-of-proof", name: "Lack of belief and the burden of proof", rows: [1, 13, 14, 15, 19, 35, 44, 48, 87, 92, 93, 94, 95, 105, 124, 125, 127, 128, 129, 130, 131, 132, 133, 134, 135, 136, 137, 138, 195, 196, 197, 198, 199, 212] },
    { id: "cross-immoral", name: "Is the cross immoral? Sacrifice and hell", rows: [49, 69, 70, 71, 72, 80, 96, 97, 98, 99, 100, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 193, 200, 215, 219] },
    { id: "evil", name: "Why does God allow evil?", rows: [18, 45, 61, 66, 74, 75, 76, 77, 78, 79, 101, 102, 103, 104, 119, 120, 139, 141, 154, 155, 156, 157, 211, 213] },
  ],
  "icon-veneration": [
    { id: "veneration-or-worship", name: "Veneration or worship?", rows: [1, 2, 3, 7, 8, 10, 19, 20, 24, 26, 27, 31, 32, 35, 36, 37, 38, 41, 60, 61, 62, 63, 64, 65, 67, 69, 70, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 157, 158, 159, 160, 172] },
    { id: "councils", name: "What the councils command", rows: [11, 15, 29, 30, 39, 40, 65, 66, 73, 81, 84, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 161, 162, 163, 164, 165, 166, 167, 168, 178] },
    { id: "exodus-20", name: "Exodus 20 and images", rows: [3, 4, 5, 6, 9, 12, 13, 16, 18, 19, 21, 22, 28, 33, 67, 68, 69, 70, 73, 82, 83, 86, 87, 103, 104, 105, 106, 107, 169, 176] },
    { id: "crosses-relics", name: "You have crosses and relics too", rows: [14, 21, 23, 25, 31, 34, 71, 72, 80, 88, 108, 109, 110, 111, 173] },
    { id: "incarnation", name: "Does God becoming man allow images of Christ?", rows: [9, 28, 47, 48, 49, 50, 51, 65, 70, 73, 74, 75, 77, 93, 105, 106, 112, 160, 168, 170, 176, 177, 179] },
    { id: "wonder-icons", name: "Do weeping and wonder-working icons prove God approves?", rows: [6, 21, 23, 52, 53, 54, 55, 69, 73, 76, 112, 113, 114, 115, 116] },
    { id: "books-unlearned", name: "Are images books for the unlearned?", rows: [16, 31, 56, 57, 58, 59, 62, 63, 65, 77, 78, 79, 111, 112, 117, 174] },
  ],
  "latter-day-saints": [
    { id: "church-lost", name: "Was Christ's church lost?", rows: [1, 2, 3, 4, 5, 6, 8, 9, 11, 14, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 32, 34, 35, 38, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 90, 91, 92, 98, 142, 143, 153, 171, 172, 173, 174] },
    { id: "restoring", name: "Did the church need restoring?", rows: [7, 8, 10, 12, 17, 29, 30, 31, 32, 33, 34, 37, 38, 42, 43, 44, 49, 53, 54, 58, 60, 61, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 90, 91, 92, 98, 142, 144, 145, 146, 147, 148, 149, 150, 151, 153, 171, 173, 174, 176] },
    { id: "many-churches", name: "So many churches", rows: [8, 13, 15, 16, 17, 21, 34, 35, 36, 37, 38, 39, 40, 41, 60, 62, 66, 70, 74, 78, 83, 84, 86, 87, 88, 89, 90, 91, 92, 98, 145, 150, 151, 153, 174, 175] },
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
 *    kept Jesus from dying, stay: Deedat, a Sunni, argued them out of the Christian's own book, not as what he held. So
 *    a member is told only never to say what he denies as his own belief.
 *  Beside each kind below is why the rest of its rows are left off, by the bank's table of personas, by the rows marked
 *  as his, or by a source of his own, read Dec 28, 2026. Where two rows answer one question in opposite ways, he keeps
 *  one. A further row that only one kind would say is marked as his in the bank, and not listed here. For the former
 *  Latter-day Saint, `only` lists the few unmarked rows that are still his, since most are not. */
const NEVER_ON_THE_CROSS = { denies: "that Jesus was put on the cross and lived through it, or swooned there" };
export const NOT_HELD: Partial<Record<GroupId, Record<string, { denies?: string; rows?: number[]; only?: number[] }>>> = {
  // Two older rows are one kind's each. Row 46 is a Christian friend's question, which only the layperson passes on. Row 108,
  // that Paul passed on a tradition older than he, is a scholar's; to the rest he would learn from no man (178).
  islam: {
    // He knows few verses, so not the commentators (81, 82), what a verse's Arabic or Hebrew means (23, 213), old manuscripts,
    // Josephus and the Gnostics (80, 135, 136), or what teachers say more than laypeople (121, 131).
    Layperson: { ...NEVER_ON_THE_CROSS, rows: [23, 80, 81, 82, 108, 121, 131, 135, 136, 213] },
    // He goes out to talk of the differences (183) and argues from the Christian's Bible: it isn't forbidden him (181), and
    // no one has warned him off (202).
    "Street apologist (dawah)": { ...NEVER_ON_THE_CROSS, rows: [46, 108, 181, 183, 202] },
    // To him the Qur'an charges the readers and not the words (his row 127), so not those that say that the books were lost
    // or changed (1, 8, 20, 26, 79, 113, 114, 117, 122, 125, 211, 236); 4, 80 and 118 tell only what the copies show. Nicaea
    // didn't choose the Gospels (115), and the Gospel of Barnabas is a forgery (123, 220): Ali Ataie, SeekersGuidance, May 10,
    // 2015, and July 15, 2013. He reads the Bible, and doesn't fear that Christians will make him
    // doubt (181, 202).
    Academic: { ...NEVER_ON_THE_CROSS, rows: [1, 8, 20, 26, 46, 79, 113, 114, 115, 117, 122, 123, 125, 178, 181, 202, 211, 220, 236] },
    // Prophets never sin (73: shiastudies.com, "Hazrat Adam (AS): Infallible or Sinner?"). He leans on no Sunni authority (26,
    // 81, 214), and grants that much of the Gospel remains, with the true books kept for the Mahdi (125, 210). He asks
    // through the Prophet and the Imams (152: seratonline.com, Dec 15, 2024), ranks Muhammad first (240: al-Kafi, vol. 1,
    // book 4, ch. 111), and calls Uthman's burning of the copies no act of respect (241: shiapen.com, June 27, 2025).
    "Shia (Twelver)": { ...NEVER_ON_THE_CROSS, rows: [26, 46, 73, 81, 108, 125, 152, 210, 214, 240, 241] },
    // It is he who gives the warning (202).
    "Mosque elder": { ...NEVER_ON_THE_CROSS, rows: [46, 108, 202] },
    // The crucifixion is no doubtful thing to him, nor was another in Jesus' place (135, 136, 238; 123, by a book that says so:
    // Mirza Ghulam Ahmad, Jesus in India, p. 30). The sign of Jonah came true, and needs no set number of hours (36, so not
    // 137: Review of Religions, Apr 9, 2015). Jesus died, in Kashmir (142), so not that he didn't die (56), and he won't come
    // back himself (176). The dead whom he raised were dead in spirit (170: Al Hakam, July 14, 2023). He reads the Gospels, and
    // his people invite Christians to speak (181, 202: Al Hakam, Dec 23, 2022). He blames Paul for Jesus' being called God
    // (227), and puts Muhammad above every prophet (240: Malfoozat, vol. II, p. 174).
    Ahmadi: { denies: "that another man was made to look like Jesus, that God took Jesus up to heaven alive, or that Jesus himself will come back", rows: [16, 46, 56, 62, 78, 84, 85, 86, 108, 123, 135, 136, 137, 170, 176, 181, 202, 227, 238, 240] },
    // Hadith, the old teachers and their chains of narrators (120, 121, 143, 162, 181, 214). Jesus' body was on the cross, his
    // life already ended (138, 140), so not 56 or 62, nor that it is in doubt or was another's (123, 135, 136, 238); and no one
    // waits for him to come back (176). By Rashad Khalifa, whom row 140 follows, two verses were added to the written Qur'an
    // (114, 241: Appendix 24), we are on earth for a crime of our own (154, 215: Appendix 7), "We" is God with his angels (221:
    // Appendix 10), and no messenger ranks above another (220: Appendix 24). Prophets sinned (153: Quran Talk Blog, Oct 13,
    // 2023), Q 6:115 is of the Qur'an itself (124), and for a belief he does want a verse of it (125).
    "Quran-only": { denies: "that another man was made to look like Jesus, or that Jesus himself will come down again", rows: [26, 46, 56, 62, 78, 81, 82, 84, 85, 86, 88, 89, 108, 114, 120, 121, 123, 124, 125, 135, 136, 143, 153, 154, 162, 176, 181, 214, 215, 220, 221, 238, 241] },
  },
  // Row 48, an older one, tells what held a man who left: to doubt is to be put out, with the elders watching. A Witness in
  // good standing doesn't speak of them so.
  "jehovahs-witnesses": {
    // He hasn't studied for longer than you have lived (34), never heard of 1935 (33, so not 101), and gives the plain answer
    // on Michael (35, so not 124).
    "New publisher": { rows: [34, 48, 101, 124] },
    // These two know of 1935 (101, so not 33), and that no verse says outright that Jesus is Michael (124, so not 35).
    "Senior publisher": { rows: [33, 35, 48] },
    Elder: { rows: [33, 35, 48] },
    // A meal that no one eats makes no sense to him (24, so not 95 or 99). His mind has moved (130, so not 34), and he dreads
    // being shunned (129). He is no zealous preacher with better students (104, 159). He too may never have heard of 1935 (33,
    // so not 101), and he grants what no verse says (124, so not 35).
    "Fading Witness": { rows: [34, 35, 95, 99, 101, 104, 129, 159] },
  },
  "jewish-people": {
    // He lost his belief, and to him no one will drop from the sky (157, 113), so not those that speak from faith or from
    // keeping the Torah. He has never read Isaiah 53, so not those that argue its Hebrew and its old readers (3, 17, 54, 55, 58,
    // 59, 62, 83, 90), nor Rashi on Genesis (147). To him Jesus was a good Jew (20, 36, so not 165).
    "Secular Jew": { rows: [3, 17, 21, 22, 39, 54, 55, 58, 59, 62, 64, 74, 82, 83, 85, 89, 90, 122, 131, 132, 134, 147, 148, 149, 165, 177, 182, 183, 184, 186, 194] },
    // He knows Rashi: Isaiah's servant is Israel, who atoned for the nations (58, so not 17, 19 or 151), and God himself stood
    // with Abraham, whose three visitors were angels (147, so not 76, where the angel speaks as the LORD). Jesus kept the Torah
    // (20, so not 165). A gentile may worship as Christians do (133, so not 48). He does believe in God (138).
    "Traditional Jew": { rows: [17, 19, 48, 76, 138, 151, 165] },
    // These three know whom the chapter means (not 19 or 151) and why Jews say no to Jesus (140). To them he broke the Sabbath
    // and mocked the Law (165, so not 20, 36 or 179). A Jew must believe in God (138, 139) and not take another road (128), and
    // has a share in the world to come (158: Mishnah Sanhedrin 10:1). The student and the teacher argue from the Hebrew that
    // Isaiah 53 has no atonement (17, so not 58), and from the New Testament, so not those of one who won't look at it, may not,
    // or must first ask his rabbi (21, 22, 32, 37, 38; for the teacher 41 too). The student has the angel speak as the
    // LORD (76, so not 147); the other two hold with Rashi. A Haredi asks no gentile to his Seder (162: Beitzah 21b).
    "Counter-missionary student": { rows: [19, 20, 21, 22, 32, 36, 37, 38, 58, 128, 138, 139, 140, 147, 151, 158, 179] },
    "Haredi on the street": { rows: [17, 19, 20, 36, 76, 128, 138, 139, 140, 151, 158, 162, 179] },
    "Orthodox outreach (Aish)": { rows: [19, 20, 21, 22, 32, 36, 37, 38, 41, 58, 76, 128, 138, 139, 140, 151, 158, 179] },
    // He rejected religion years ago (152, 160): no rabbi, no prayer, no Messiah to come, no prophecy come true (177) and no warm
    // word for the many paths (128). He was never taught Isaiah 53 (17, 54, 55, 58, 59, 62, 90).
    "Raised Orthodox, now atheist": { denies: "that he believes in God, prays or keeps the commandments", rows: [17, 21, 22, 39, 41, 54, 55, 58, 59, 62, 64, 66, 74, 82, 85, 89, 90, 97, 101, 122, 128, 131, 132, 134, 147, 148, 149, 165, 177, 182, 183, 184, 186, 194] },
  },
  // Many of these tell of one life, or answer one question their own way. So the atheist mother (138), the parents who
  // told him of God (195), the religion he believed (197), the church he was made to go to (126) or left over an election (182)
  // go to some kinds each. So do God's second chance, taken or thrown back (150, 151), and whether Jesus thought himself God or
  // ever lived (162, 202). The philosophy student and the naturalist hold that logic was there before minds, and
  // that nature's order must be assumed (34, 81, 88); the others, that logic is ours, and that the order has been seen to hold
  // (3, 4, 23, 42, 87, 194). To some, good and evil hold whatever anyone thinks (117, so not 25, 32, 39, 41, 60 or 61), or harm
  // measures them for all (45, so not 39, 60 or 61); to others neither is so, and to two of these nothing is always wrong (so not 118).
  atheism: {
    // Religion was "the biggest non-issue" at home (205, so not 112), and he takes no side (159), so he calls himself nothing
    // (15, 113, 127, 175, 189) and doesn't argue that no God is there (82, 130, 133). He is unpracticed: none of the hardest
    // philosophy (62, 83, 90).
    "Casual unbeliever": { rows: [15, 34, 39, 45, 62, 81, 82, 83, 88, 90, 112, 113, 117, 126, 127, 130, 133, 138, 151, 175, 182, 189, 195, 197, 202] },
    // He wants to debate (175), and to win: no kind parting (190).
    "Online atheist": { rows: [34, 39, 45, 81, 88, 117, 138, 150, 162, 175, 182, 190, 197] },
    // Nothing would change his mind at one stroke (his row 131, so not 48 or 94).
    "Philosophy student": { rows: [3, 4, 23, 25, 32, 39, 41, 42, 48, 60, 61, 87, 94, 138, 151, 182, 194, 195, 202] },
    // He did believe (163, 198), and begged God to show himself (170, so not 218).
    "Ex-Christian": { rows: [34, 39, 45, 81, 88, 117, 126, 138, 151, 195, 202, 218] },
    // Nothing is absolutely wrong, and there is no measure outside us (39, so not 45, 117 or 118). He is warm: he mocks no one (62, 191).
    "Humanist chaplain": { rows: [34, 45, 62, 81, 88, 117, 118, 138, 151, 182, 191, 195, 202] },
    // "There are no such things as 'objective moral values'" (117: Dan Barker, ffrf.org, April 1999), but harm can be measured,
    // and that is evil (45, so not 39 or 60). He debates his view (175), is quick with an answer (61), and wants to win (190).
    "Seasoned debater": { rows: [34, 39, 60, 61, 81, 88, 117, 138, 150, 162, 175, 182, 190, 195] },
    // "I don't believe in objective morality" (45, 117, 118: Sean Carroll, "Morality and Basketball," Discover). We are atoms and
    // nothing immaterial (51, so not 82).
    "Scientist-materialist": { rows: [34, 45, 81, 82, 88, 117, 118, 138, 151, 182, 190, 197, 202] },
    // There are truths about right and wrong (117), and wars of religion aren't really over money or politics (184: Sam
    // Harris, Religion & Ethics NewsWeekly, Jan 5, 2007).
    "Contemplative naturalist": { rows: [3, 4, 23, 25, 32, 39, 41, 42, 60, 61, 87, 151, 182, 184, 190, 194, 195, 197, 202] },
    // He dislikes the word "atheist," and will "embrace the evidence if it's there" (56, 57), so not those that call him one or
    // say that no God is there (1, 15, 82, 113, 127, 130, 133, 175, 189).
    Agnostic: { denies: "that he is an atheist, or that he knows there is no God", rows: [1, 15, 34, 39, 45, 81, 82, 88, 113, 117, 127, 130, 133, 151, 175, 182, 189, 191, 195, 197, 202] },
    // He believes "undoubtedly in one creator," a force that is love, and many lives (158, 177, 121, 153). To him people are
    // good, and all religions hold the same values (58, 158, so not 25 or 85). He mocks no one (62), and doesn't argue the
    // atheist's side (89, 93, 101, 107).
    "Spiritual but not religious": { denies: "that he is an atheist, that nothing is there beyond matter, or that death is the end", rows: [1, 8, 13, 14, 15, 25, 30, 34, 39, 45, 48, 62, 79, 81, 82, 85, 88, 89, 92, 93, 94, 101, 107, 111, 113, 117, 119, 122, 124, 125, 126, 127, 128, 129, 130, 133, 135, 138, 151, 155, 160, 165, 175, 189, 190, 191, 195, 202, 209, 217, 218] },
  },
  "icon-veneration": {
    // A wonder is God's own sign to him (52, so not 76 or 116). His church has icons and no statues (18, 31, 41), and he
    // venerates and does not worship (1, so not 62 or 72, which need the Greek explained). No one could draw God before he
    // became man (9, 50, so not 70).
    "Cradle Orthodox": { rows: [18, 31, 41, 62, 70, 72, 76, 116] },
    // "We don't worship statues, they're reminders," nor the cross (62, 72, 88). A weeping image is doubted until it is proven
    // (114, so not 52).
    "Cradle Catholic": { rows: [52, 62, 72, 88] },
    // Neither rests his case on a wonder (76, 116, so not 52), or needs telling what "saved" means (122). The convert was raised
    // an evangelical, with no icon corner or medal (138, 139), and says that before Christ no one could draw God (50, so not 70);
    // the priest, that God had been seen (70, so not 50). No priest is a mother (139, 143), or waits for a trained teacher (134).
    "Convert apologist": { rows: [52, 70, 122, 138, 139] },
    Priest: { rows: [50, 52, 122, 134, 139, 143] },
    // No statues (31, 41, 89, by his row 107). The honor is "relative," not worship (62, 72, 88), and a weeping image is doubted
    // (114, so not 52). The East counts the word on images as the second commandment (103), and stands on Sundays (90:
    // Aleteia, April 6, 2019).
    "Eastern Catholic": { rows: [31, 41, 52, 62, 72, 88, 89, 90, 103] },
    // To him no one is bound to it (40), so it is no heresy to refuse (29, 92, 160); and he knows what "saved" means (122).
    "Anglo-Catholic": { denies: "that anyone must venerate an image", rows: [29, 92, 122, 160] },
  },
  "latter-day-saints": {
    // Grace is what they came to teach, so neither gives up on himself (103). One who prays and hears nothing is at fault (86),
    // or waits for years (151).
    "Junior missionary": { rows: [86, 103] },
    // John lost the authority to run the church (his row 55, so not 20).
    "Senior missionary": { rows: [20, 103, 151] },
    // The gospel stayed on the earth, and the priesthood was lost (his rows 43 and 44, so not 26). He is home, so he says nothing
    // that a pair says at work (114, 117, 118, 139, 141, 157); nor do the two below, though the active member may ask his stake
    // president (139).
    "Returned missionary": { rows: [26, 114, 117, 118, 139, 141, 151, 157] },
    "Active member": { rows: [86, 114, 117, 118, 141, 157] },
    // He is "just not sure," has had no answer to his prayers, can't hold that one church is the true one, and wonders about an
    // apostasy today (93, 94, 89, 59), so not those that are sure of it all (41, 74, 78, 120, 137, 173 and the rest).
    "Fading member": { rows: [15, 33, 40, 41, 73, 74, 78, 85, 86, 88, 97, 103, 111, 114, 116, 117, 118, 120, 136, 137, 139, 141, 151, 157, 164, 166, 173] },
    // To him there was no Great Apostasy, and all religion is man's work (60, 98). What is left to him is the quarrels of
    // Christians (35, 175), and that their Bible was once unfinished (146).
    "Ex-member, done with religion": { denies: "that his old church, or any other, is the true one, that Joseph Smith or any man since was God's prophet, or that Christ's church was lost and then restored", only: [35, 146, 175] },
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
