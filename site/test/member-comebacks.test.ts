import { describe, expect, it } from "vitest";
import type { GroupId } from "../src/card";
import { PRACTICE_TOPICS, bankClaims } from "../src/practice";

// Release run 51634216926 (Dec 24, 2026): the Witness failed his practice twice. The bank held his openings and the
// trainee's replies, and not what a Witness says back to those replies, so he ran out and said one point again. In nine
// talks of all six groups, 47 of 104 of the member's lines had no answer in the bank. So for each topic below, the verses
// its replies send the trainee to are answered in the group's own words, in a row the topic draws on (the owner, Dec 24,
// 2026: all six groups, and the same is asked of a group added since). A verse for which the group's own sources gave no
// answer is not here.
const ANSWERED: Record<GroupId, Record<string, string[]>> = {
  islam: {
    "bible-changed": ["Matt. 24:35", "Q 5:44", "Codex Sinaiticus"],
    "quran-confirms-gospel": ["Q 5:47"],
    "crucifixion": ["Q 19:33", "Mark 15:37", "John 20:20", "John 10:18", "Mark 8:31"],
    "bear-sins": ["Isa. 53:6", "Rom. 3:26", "Ezek. 18:20", "Ps. 49:7", "2 Cor. 5:19", "Heb. 9:22", "Matt. 9:13", "Eph. 2:8", "Rom. 4:5", "1 John 5:13"],
    "jesus-god": ["Matt. 28:18", "John 8:58", "John 10:30", "Luke 1:35", "Phil. 2:7"],
    "paul": ["Mark 10:45", "Gal. 2:9", "Mark 7:19", "Acts 15"],
    "jesus-muslim": ["Matt. 28:19", "John 14:26", "John 14:6"],
  },
  "jehovahs-witnesses": {
    "memorial": ["Matt. 26:27", "1 Cor. 11:26"],
    "john-6": ["John 6:51", "John 6:53-54", "John 6:66"],
    "anointed": ["Isa. 56:6", "John 10:16", "Rom. 8:9"],
    "jesus-michael": ["Isa. 43:10", "John 17:3", "John 20:28", "Heb. 1:5", "Jude 9", "Heb. 1:6", "Rev. 19:10", "John 5:23", "John 8:58", "Ps. 89:27", "Col. 1:16", "John 1:3"],
    "organization": ["John 6:68"],
    "soul-hell": ["Mark 9:48"],
  },
  "jewish-people": {
    "isaiah-53": ["Ezek. 37:11"],
    "messiah": ["Dan. 9:26"],
    "jewish-believer": ["John 8:44", "Acts 21:20", "Num. 21:8-9"],
    "shema": ["Gen. 19:24", "Jer. 23:6", "Dan. 7:13-14", "Mark 10:18"],
    "rabbis-forbid": ["Jer. 31:31-34", "Deut. 30:11-14"],
  },
  atheism: {
    "logic": ["2 Tim. 2:13"],
    "morality": ["Rom. 2:14-15", "Gen. 18:25"],
    "order-of-nature": ["Genesis 8:22"],
    "burden-of-proof": ["Rom. 1:19-21", "Ps. 14:1", "John 3:16", "Heb. 11:1"],
    "cross-immoral": ["John 10:18", "Ezek. 33:11"],
    "evil": ["Deut. 29:29", "Gen. 50:20", "Rom. 8:20", "Rev. 21:4"],
  },
  "icon-veneration": {
    "veneration-or-worship": ["Rev. 22:8-9", "Acts 10:25-26", "Matt. 4:10", "Luke 4:8"],
    "exodus-20": ["Ex. 32:5", "2 Kings 18:4"],
    "incarnation": ["1 John 5:21", "John 20:29", "1 Pet. 1:8"],
    "books-unlearned": ["Rom. 10:17"],
  },
  "latter-day-saints": {
    "church-lost": ["Matt. 16:18", "Matt. 28:20", "Heb. 7:24"],
    "restoring": ["Eph. 2:20", "Jude 3", "Gal. 1:8"],
    "many-churches": ["Jer. 17:9", "Luke 24:32"],
  },
  sikhism: {
    "account": ["Granth, p. 531", "Rom. 3:26", "Luke 15:20", "Matt. 18:27", "1 Cor. 13:5", "John 10:18", "Rom. 5:8", "1 Pet. 1:19", "Rom. 6:23", "1 Pet. 2:24"],
    "cross-needed": ["Mark 10:45", "1 Pet. 2:24", "Rom. 5:8", "John 1:29", "1 Pet. 1:19", "Matt. 27:46", "Rom. 6:23", "Acts 17:31"],
    "grace-and-deeds": ["Eph. 2:8", "Granth, p. 1416", "Rom. 3:23", "Mark 2:5", "1 Pet. 2:24", "John 10:18"],
    "jesus-and-guru": ["Mark 2:7", "John 1:14", "John 1:1)", "John 10:30", "John 3:16", "Granth, p. 466", "Mark 10:45", "Mark 2:5"],
    "many-paths": ["John 14:6", "1 John 5:13", "Granth, p. 1350", "Acts 4:12", "Mark 10:45", "John 1:14", "John 1:1)", "Granth, p. 466"],
    "risen": ["1 Cor. 15:4", "Acts 17:31", "Rom. 5:8", "John 3:16"],
    "family": ["Matt. 28:19", "Mark 10:45", "Rom. 5:8", "John 1:14", "John 1:1)", "Acts 17:31", "Granth, p. 1416", "1 Pet. 2:24"],
  },
};

const cases = (Object.keys(ANSWERED) as GroupId[]).flatMap((g) => Object.entries(ANSWERED[g]).flatMap(([t, verses]) => verses.map((v) => [g, t, v] as [GroupId, string, string])));

describe("what members say back to the bank's own replies", () => {
  it.each(cases)("%s, %s: his answer to %s is in a row the topic draws on", (group, id, verse) => {
    const says = new Map(bankClaims(group));
    const topic = PRACTICE_TOPICS[group].find((t) => t.id === id)!;
    expect(topic.rows.some((r) => says.get(r)!.includes(verse))).toBe(true);
  });
});
