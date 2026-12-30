import { describe, expect, it } from "vitest";
import type { GroupId } from "../src/card";
import { PRACTICE_TOPICS, bankClaims, furtherRows, practiceMembers, saidBy } from "../src/practice";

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
    "paul": ["Mark 10:45", "Gal. 2:9", "Mark 7:19", "Acts 15", "Rom. 3:31", "1 Cor. 15:3", "Col. 1:15", "2 Pet. 3:15", "2 Cor. 11:23-27"],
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
    "isaiah-53": ["Ezek. 37:11", "Isa. 53:5", "Isa. 53:7", "Isa. 53:9", "Isa. 53:8-10", "Isa. 53:11"],
    "messiah": ["Dan. 9:26", "Isaiah 7:14", "Ps. 22:16", "Mic. 5:2", "Matt. 2:15", "Ps. 110:1", "Zech. 12:10", "Deut. 18:15", "1 Cor. 5:7", "Heb. 9:22", "Matt. 12:38-40", "John 14:6", "Genesis 3:15", "Genesis 49:10", "Psalm 2", "Psalm 16:10", "Mal. 3:1", "Zech. 9:9", "Ps. 51:5", "Eccl. 7:20", "Jer. 17:9", "Deut. 27:26", "Isa. 59:2", "Gen. 15:6", "Isa. 64:6", "Ps. 22:18", "the days of eternity", "Ezekiel 37:24-28"],
    "jewish-believer": ["John 8:44", "Acts 21:20", "Num. 21:8-9", "John 14:6", "Matt. 5:17", "Rom. 1:16", "Gal. 3:28"],
    "shema": ["Gen. 19:24", "Jer. 23:6", "Dan. 7:13-14", "Mark 10:18", "Gen. 1:26", "Gen. 18:22", "John 1:1", "John 8:58", "John 10:30", "Proverbs 30:4", "Isa. 55:8-9"],
    "rabbis-forbid": ["Jer. 31:31-34", "Deut. 30:11-14", "Deut. 4:2", "what the rabbis are so afraid of"],
  },
  atheism: {
    "logic": ["2 Tim. 2:13"],
    "morality": ["Rom. 2:14-15", "Gen. 18:25", "Mark 10:18", "Rom. 9:20-21", "Ten Commandments"],
    "order-of-nature": ["Genesis 8:22", "Extraordinary claims"],
    "burden-of-proof": ["Rom. 1:19-21", "Ps. 14:1", "John 3:16", "Heb. 11:1", "Rom. 1:20", "Matt. 11:28", "John 14:6"],
    "cross-immoral": ["John 10:18", "Ezek. 33:11", "Heb. 9:22", "John 14:6", "Rev. 21:4", "Isa. 64:6", "a murder taking only a minute"],
    "evil": ["Deut. 29:29", "Gen. 50:20", "Rom. 8:20", "Rev. 21:4", "John 10:10", "Isa. 55:8"],
  },
  "icon-veneration": {
    "veneration-or-worship": ["Rev. 22:8-9", "Acts 10:25-26", "Matt. 4:10", "Luke 4:8", "1 Kings 19:18", "Isa. 44:17", "Isa. 42:8", "John 4:24", "The bronze serpent"],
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
  "hebrew-israelites": {
    "curse": ["Gal. 3:10", "Gal. 3:13", "Gal. 3:14", "Acts 3:19", "Deut. 28:15", "A.D. 70", "Ezek. 18:20", "Ezek. 18:2", "John 9:1–3", "Deut. 30:6", "Deut. 28:68"],
    "which-law": ["Gal. 2:16", "Rom. 2:13", "Gal. 3:10", "Gal. 3:13", "Gal. 3:14", "Gal. 5:2", "Rom. 6:14", "Rom. 8:2", "John 19:30", "Heb. 10:1–14", "Gal. 3:19", "Gal. 3:24", "Gal. 4:9", "Gal. 5:3",
      "Gal. 5:18", "Rom. 7:7", "Rom. 10:4", "2 Cor. 3:7", "Col. 2:16", "Matt. 5:18", "Heb. 8:13", "Heb. 8:10", "Acts 15:10", "Jas. 2:10", "1 Tim. 1:9", "Mark 7:15", "Rom. 2:26", "Acts 15:1"],
    "nations": ["Gen. 12:3", "Matt. 28:19", "John 3:16", "Acts 2:5", "Acts 10:1", "Acts 15:19–29", "Rom. 2:29", "Rom. 9:24", "Rom. 10:12", "Rom. 11:17", "Gal. 3:8", "Gal. 3:13", "Gal. 3:14", "Gal. 5:2",
      "Gal. 3:28", "Gal. 3:29", "Eph. 2:15", "1 John 2:2", "Rev. 7:9", "Isa. 56:3–7", "Jer. 31:31", "Matt. 15:28", "John 4:12", "Acts 8:27", "John 10:16", "Acts 10:28", "Isa. 14:1",
      "Zechariah 8:23", "Isa. 56:3)", "white people being Esau", "a white man I meet"],
    "commandments-grace": ["Acts 3:19", "Acts 16:31", "Rom. 4:5", "Eph. 2:9", "Titus 2:11", "1 Pet. 2:6", "Deut. 6:25", "Rom. 8:2", "John 19:30", "Heb. 10:1–14", "Gal. 3:10", "Gal. 3:13", "Gal. 3:14", "Rom. 6:14",
      "Rom. 3:23", "Rom. 3:28", "Gen. 15:6", "Luke 18:9–14", "Jas. 2:10", "Gal. 5:18", "Acts 15:1", "Ps. 5:5"],
    "suffering": ["Gal. 3:13", "Gal. 3:14", "Gal. 3:28", "Gal. 3:29", "Exod. 3:7", "Gen. 50:20", "Job 42:7", "Exod. 21:16", "Job 2"],
  },
};

// What a Christian may ask or say whatever the topic: the gospel itself, an invitation, and a few questions that come up in any
// talk. In the practice talks of Dec 28, 2026 some members had their answer in the bank, but in another topic, or had none.
// These rows are in no topic, so that every practice of the kinds that would say them is given them.
const WHATEVER_THE_TOPIC: Record<GroupId, string[]> = {
  islam: ["John 1:29", "1 Tim. 2:5", "Q 12:111", "Of the hadith", "Of Jesus' return", "Of Jesus coming back", "Srinagar"],
  "jehovahs-witnesses": ["1 John 2:1; Heb. 7:25", "to read a chapter of the Bible together"],
  "jewish-people": ["Why don't you believe in Jesus?", "Of why we keep the seder", "What will the Messiah do?", "to read Isaiah 53 together"],
  atheism: ["Mark 2:7", "1 Cor. 15:6", "Of what Paul saw", "Of whom I thank", "a wrong that I can't put right", "in case I'm wrong", "what if you're wrong"],
  "icon-veneration": ["1 John 5:13", "Heb. 4:14-16"],
  "latter-day-saints": ["Of praying about the Book of Mormon and getting no answer: God does not lie", "Of praying about the Book of Mormon and getting no answer: I prayed", "John 19:30", "Heb. 10:14", "to read a passage of the Bible together", "Of how my family took it", "Of what I make of Jesus now"],
  "hebrew-israelites": ["Isa. 53:5", "John 3:3", "John 14:6", "John 1:1", "John 10:30", "Matt. 11:28", "Rom. 5:8", "Rom. 6:23", "Rom. 10:9", "Eph. 2:8", "John 3:16", "Heb. 4:15", "Luke 23:43", "1 John 1:9", "Romans 2:12", "Rom. 8:1", "Of whether I keep the whole law", "Of what I do when I break one", "Of how I know that I am forgiven", "if I died tonight", "Of a grandmother", "Acts 20:7", "Of the Holy Spirit", "Of whether Jesus was there before he was born", "Of whether I'm a Christian", "Of whom I listen to", "Of an offer to pray for me", "1 Corinthians 11:3", "Of Jesus being my Savior", "Of Isaiah 53", "Of Jesus dying and rising", "Of what comes after death", "Of my boss needing me on Saturday", "Of Christmas", "Of what I eat", "Of whether God hears a man who says Jesus", "Of my tribe", "Of why the King James", "Of the Apocrypha", "Of my mother, who raised me in church", "Of what it has cost me", "Of church on Sunday", "Of joining a church", "Of an invitation to Thanksgiving dinner"],
};

// "How did you come to believe that?" is among the first questions that a trainee learns to ask, and in those talks half the
// kinds of member could answer it only with an argument, for want of a row that told of a life. So each has one that is his
// in every practice, here by words that are in no other row. The two kinds of studied Witness share theirs.
const HIS_STORY: Record<GroupId, Record<string, string>> = {
  islam: {
    Layperson: "when my mother and I began formally learning how to pray",
    "Street apologist (dawah)": "I was raised a Catholic",
    Academic: "a man in the street gave me a New Testament",
    "Shia (Twelver)": "born and raised in a Shia neighborhood",
    "Mosque elder": "nearly 35 years to build this mosque",
    Ahmadi: "I grew up with Christian beliefs",
    "Quran-only": "At twenty I first met Muslims who go by the Qur'an alone",
  },
  "jehovahs-witnesses": {
    "New publisher": "I desperately wanted to know where my father was",
    "Senior publisher": "studied the Bible with us children every week",
    Elder: "studied the Bible with us children every week",
    "Fading Witness": "Why did I get baptized",
  },
  "jewish-people": {
    "Secular Jew": "As a kid I understood Jewishness as a culture",
    "Traditional Jew": "to shul every Shabbos",
    "Counter-missionary student": "One of my friends turned out to be an evangelical Christian",
    "Haredi on the street": "Our cheder was typical",
    "Orthodox outreach (Aish)": "as a confirmed atheist",
    "Raised Orthodox, now atheist": "from a warm household",
  },
  atheism: {
    "Casual unbeliever": "the biggest non-issue in our household",
    "Online atheist": "told me Santa Claus wasn't real",
    "Philosophy student": "I was wrong to study philosophy",
    "Ex-Christian": "I was raised in the church",
    "Humanist chaplain": "I gradually lost the ability to believe",
    "Seasoned debater": "I was a preacher for many years",
    "Scientist-materialist": "Going to Sunday school",
    "Contemplative naturalist": "a totally secular upbringing",
    Agnostic: "I visited a planetarium",
    "Spiritual but not religious": "I grew up Catholic, but I've fallen away",
  },
  "icon-veneration": {
    "Cradle Orthodox": "icons were always a part of my life",
    "Cradle Catholic": "would always stop to light candles",
    "Convert apologist": "it might be a while before I could venerate icons",
    Priest: "my great-uncle, a priest himself",
    "Eastern Catholic": "my parents were hard core Rusyn's",
    "Anglo-Catholic": "I was a Presbyterian",
  },
  "latter-day-saints": {
    "Junior missionary": "For a while I didn't really have a testimony",
    "Senior missionary": "I lost both my parents when I was little",
    "Returned missionary": "From the time I was born, the gospel has been a part of my life",
    "Active member": "worn out with four small children",
    "Fading member": "my heart isn't in it all the way",
    "Ex-member, done with religion": "the one thing that kept me going was the Book of Mormon",
  },
  "hebrew-israelites": {
    "New seeker": "I carried the title Christian",
    "Camp member": "our people are at the",
    "Camp teacher": "in the year 1996",
    "Sabbath keeper": "Israel of God, since 90s",
    "Independent Israelite": "as a Southern Baptist",
  },
};

const cases = (Object.keys(ANSWERED) as GroupId[]).flatMap((g) => Object.entries(ANSWERED[g]).flatMap(([t, verses]) => verses.map((v) => [g, t, v] as [GroupId, string, string])));

describe("what members say back to the bank's own replies", () => {
  it.each(cases)("%s, %s: his answer to %s is in a row the topic draws on", (group, id, verse) => {
    const says = new Map(bankClaims(group));
    const topic = PRACTICE_TOPICS[group].find((t) => t.id === id)!;
    expect(topic.rows.some((r) => says.get(r)!.includes(verse))).toBe(true);
  });

  it.each((Object.keys(WHATEVER_THE_TOPIC) as GroupId[]).flatMap((g) => WHATEVER_THE_TOPIC[g].map((words) => [g, words] as [GroupId, string])))("%s: what he says to %s is in a further row of no topic", (group, words) => {
    const says = new Map(bankClaims(group)), inTopics = new Set(PRACTICE_TOPICS[group].flatMap((t) => t.rows));
    expect(furtherRows(group).some((n) => !inTopics.has(n) && says.get(n)!.includes(words))).toBe(true);
  });

  it.each(Object.keys(HIS_STORY) as GroupId[])("%s: every kind of member has a story of his own to tell, whatever the topic", (group) => {
    const claims = bankClaims(group), inTopics = new Set(PRACTICE_TOPICS[group].flatMap((t) => t.rows));
    expect(Object.keys(HIS_STORY[group]).sort()).toEqual(practiceMembers(group).sort());
    for (const [kind, words] of Object.entries(HIS_STORY[group])) {
      const rows = claims.filter(([, says]) => says.includes(words)).map(([row]) => row);
      expect(rows.length, `${kind}: rows with "${words}"`).toBe(1);
      expect(inTopics.has(rows[0]), `${kind}: row ${rows[0]} is one topic's alone`).toBe(false);
      expect(saidBy(group, kind)(rows[0]), `${kind}: row ${rows[0]} is not his`).toBe(true);
    }
  });
});
