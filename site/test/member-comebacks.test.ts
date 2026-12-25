import { describe, expect, it } from "vitest";
import type { GroupId } from "../src/card";
import { PRACTICE_TOPICS, bankClaims } from "../src/practice";

// Release run 51634216926 (Dec 24, 2026): the Witness failed his practice twice. The bank held his openings and the
// trainee's replies, and not what a Witness says back to those replies, so he ran out and said one point again. In nine
// talks of all six groups, 47 of 104 of the member's lines had no answer in the bank. So for each topic below, the verses
// its replies send the trainee to are answered in the group's own words, in a row the topic draws on (the owner, Dec 24,
// 2026: all six groups). A verse for which the group's own sources gave no answer is not here. From Dec 25, 2026 the lists
// hold as well the verses that a Christian is likeliest to bring to a topic of his own accord, and a few things that he
// brings without a verse, such as the Dead Sea Scrolls.
const ANSWERED: Record<GroupId, Record<string, string[]>> = {
  islam: {
    "bible-changed": ["Matt. 24:35", "Q 5:44", "Codex Sinaiticus", "Luke 1:4", "John 3:16", "2 Tim. 3:16", "Q 2:79", "Dead Sea Scrolls", "Uthman"],
    "quran-confirms-gospel": ["Q 5:47", "Q 5:68", "Q 7:157"],
    "crucifixion": ["Q 19:33", "Mark 15:37", "John 20:20", "John 10:18", "Mark 8:31", "Matt. 12:40", "Luke 24:46", "1 Cor. 15:14", "Ps. 22:16", "John 19:25"],
    "bear-sins": ["Isa. 53:6", "Rom. 3:26", "Ezek. 18:20", "Ps. 49:7", "2 Cor. 5:19", "Heb. 9:22", "Matt. 9:13", "Eph. 2:8", "Rom. 4:5", "1 John 5:13", "Rom. 5:12", "Matt. 26:28", "Gen. 22:13", "Rom. 5:8", "Rom. 3:23", "Q 2:38"],
    "jesus-god": ["Matt. 28:18", "John 8:58", "John 10:30", "Luke 1:35", "Phil. 2:7", "Matt. 14:33", "Mark 14:62", "John 5:19-23", "John 14:6", "John 3:16", "1 Tim. 2:5", "1 John 2:22", "Matt. 1:23", "Isa. 9:6", "Ps. 110:1", "Gen. 1:26", "Rev. 22:13", "John 1:14", "John 17:5", "John 14:9", "Matt. 16:16", "Mark 14:61-64", "1 Cor. 8:6", "Col. 1:15", "Acts 2:36", "ice, water and steam", "Matt. 6:9"],
    "paul": ["Mark 10:45", "Gal. 2:9", "Mark 7:19", "Acts 15", "Rom. 3:31", "1 Cor. 15:3", "1 Cor. 8:6", "Col. 1:15", "2 Pet. 3:15", "2 Cor. 11:23-27"],
    "jesus-muslim": ["Matt. 28:19", "John 14:26", "John 14:6", "Matt. 15:28", "Isaiah 42", "Matt. 7:15", "Matt. 6:9"],
  },
  "jehovahs-witnesses": {
    "memorial": ["Matt. 26:27", "1 Cor. 11:26", "Luke 22:19", "Matt. 26:28", "John 6:51", "1 Cor. 11:28", "Acts 2:42"],
    "john-6": ["John 6:51", "John 6:53-54", "John 6:66"],
    "anointed": ["Isa. 56:6", "John 10:16", "Rom. 8:9", "Eph. 4:4", "John 1:12", "Rom. 8:14", "Gal. 3:28", "Rom. 5:1", "1 John 5:1", "Rev. 7:4-8", "Rev. 7:15"],
    "jesus-michael": ["Isa. 43:10", "John 17:3", "John 20:28", "Heb. 1:5", "Jude 9", "Heb. 1:6", "Rev. 19:10", "John 5:23", "John 8:58", "Ps. 89:27", "Col. 1:16", "John 1:3", "John 10:30", "Phil. 2:6", "Matt. 14:33", "Acts 7:59", "John 2:19", "Gen. 1:26", "John 1:18", "Rom. 9:5", "Rev. 5:13-14", "Zech. 12:10", "Rom. 10:13", "Rev. 1:17", "Phil. 2:10", "John 5:18", "Matt. 28:19", "Heb. 1:8"],
    "organization": ["John 6:68", "Deuteronomy 18:22", "Gal. 1:8", "Acts 17:11", "Matt. 24:45"],
    "soul-hell": ["Mark 9:48", "Luke 16:19-31", "2 Thess. 1:9"],
  },
  "jewish-people": {
    "isaiah-53": ["Ezek. 37:11", "Isa. 53:7", "Isa. 53:9", "Isa. 53:8-10", "Isa. 53:11"],
    "messiah": ["Dan. 9:26", "Isaiah 7:14", "Ps. 22:16", "Mic. 5:2", "Matt. 2:15", "Ps. 110:1", "Zech. 12:10", "Deut. 18:15", "1 Cor. 5:7", "Heb. 9:22", "Matt. 12:38-40", "John 14:6", "Genesis 3:15", "Genesis 49:10", "Psalm 2", "Psalm 16:10", "Mal. 3:1", "Zech. 9:9", "Ps. 51:5", "Eccl. 7:20", "Jer. 17:9", "Deut. 27:26", "Isa. 59:2", "Gen. 15:6", "Isa. 64:6", "Ps. 22:18"],
    "jewish-believer": ["John 8:44", "Acts 21:20", "Num. 21:8-9", "John 14:6", "Matt. 5:17", "Rom. 1:16", "Gal. 3:28"],
    "shema": ["Gen. 19:24", "Jer. 23:6", "Dan. 7:13-14", "Mark 10:18", "Gen. 1:26", "Gen. 18:22", "John 1:1", "John 8:58", "John 10:30", "Proverbs 30:4", "Isa. 55:8-9"],
    "rabbis-forbid": ["Jer. 31:31-34", "Deut. 30:11-14", "Deut. 4:2", "what his rabbi is so afraid of"],
  },
  atheism: {
    "logic": ["2 Tim. 2:13"],
    "morality": ["Rom. 2:14-15", "Gen. 18:25", "Mark 10:18", "Rom. 9:20-21", "Ten Commandments"],
    "order-of-nature": ["Genesis 8:22"],
    "burden-of-proof": ["Rom. 1:19-21", "Ps. 14:1", "John 3:16", "Heb. 11:1", "Rom. 1:20", "Matt. 11:28", "John 14:6"],
    "cross-immoral": ["John 10:18", "Ezek. 33:11", "Heb. 9:22", "John 14:6", "Rev. 21:4", "Isa. 64:6", "a murder taking only a minute"],
    "evil": ["Deut. 29:29", "Gen. 50:20", "Rom. 8:20", "Rev. 21:4", "John 10:10", "Isa. 55:8"],
  },
  "icon-veneration": {
    "veneration-or-worship": ["Rev. 22:8-9", "Acts 10:25-26", "Matt. 4:10", "Luke 4:8", "1 Kings 19:18", "Isa. 44:17", "Isa. 42:8", "John 4:24"],
    "councils": ["Mark 7:8", "Acts 17:11", "2 Tim. 3:16-17", "Gal. 1:8", "Constantine"],
    "exodus-20": ["Ex. 32:5", "2 Kings 18:4", "Exod. 20:4-5", "Acts 17:29", "1 Kings 19:18", "Ps. 115:4-8", "Matt. 5:17"],
    "crosses-relics": ["Gal. 3:1", "true cross"],
    "incarnation": ["1 John 5:21", "John 20:29", "1 Pet. 1:8", "Acts 17:29", "John 14:9", "Matt. 5:17", "splitting him in two"],
    "books-unlearned": ["Rom. 10:17", "Gal. 3:1"],
  },
  "latter-day-saints": {
    "church-lost": ["Matt. 16:18", "Matt. 28:20", "Heb. 7:24", "Rom. 11:4", "Eph. 3:21", "1 Cor. 15:3-4", "1 Cor. 1:2", "Matt. 18:20", "Clement"],
    "restoring": ["Eph. 2:20", "Jude 3", "Gal. 1:8", "Acts 2:39", "1 Pet. 2:9", "Matt. 28:19", "Matt. 24:35", "Rev. 22:18", "Gal. 2:16", "Deut. 18:20-22", "Acts 17:11", "2 Tim. 3:16-17", "Heb. 1:2", "2 Cor. 11:14", "1 John 4:1", "Matt. 18:20", "Acts 1:3"],
    "many-churches": ["Jer. 17:9", "Luke 24:32", "Rom. 14", "1 Cor. 12:12-13"],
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
