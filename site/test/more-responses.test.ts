import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { coachRequest } from "../src/anthropic";
import { GROUP_IDS } from "../src/card";
import type { GroupId } from "../src/card";
import { coachsTalk, membersTalk, messagesFor, newPracticeSession, takeTurn } from "../src/engine";
import { GROUPS } from "../src/materials";
import { NOT_HELD, PRACTICE_TOPICS, bankClaims, bankRows, furtherRows, personas, practiceMembers, practiceStart, saidBy } from "../src/practice";
import { CAPS } from "../src/sittings";

// Each group's further responses stand in a file of their own (sops/<group>/22-more-responses-<group>.md), for practice.
// Training reads all it is given at each of his turns. With these rows in the bank it reads, an Islam sitting begun with nothing
// in the cache would have come to its cost's limit at about his 13th turn in place of his 31st (worked out Dec 28, 2026, from
// the prompts' sizes and the site's prices).
const more = (g: GroupId) => {
  const path = `../skills/apologetics-boot-camp/sops/${g}/22-more-responses-${g}.md`;
  return existsSync(path) ? readFileSync(path, "utf8") : "";
};
const cells = (l: string) => l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
/** [number, his words, where seen, reply] of each row in a text's tables, whatever cells it has. */
const rowsOf = (text: string) => text.split("\n").filter((l) => /^\| *\d+ *\|/.test(l)).map(cells);
const numbers = (text: string) => [...new Set(rowsOf(text).map((r) => Number(r[0])))].sort((a, b) => a - b);

/** Every practice the site can start: a topic of the group's with a kind of member. Started once for all the tests. */
const started = new Map(GROUP_IDS.map((g) => [g, PRACTICE_TOPICS[g].flatMap((t) => practiceMembers(g).map((member) => {
  const start = practiceStart(g, { topic: t.id, member }, () => 0);
  if ("error" in start) throw new Error(start.error);
  return start;
}))]));
const practices = (g: GroupId) => started.get(g)!;
const prompt = (g: GroupId, part: "member" | "coach", rows?: Parameters<typeof coachRequest>[4]) => coachRequest(g, "practice", part, undefined, rows).system;
const text = (blocks: { text: string }[]) => blocks.map((b) => b.text).join("\n");
/** The kind of member, or the church, that a row's label names after its moment: "*Side issue, Ex-Christian:*", "*Orthodox:*". */
const label = (says: string) => (says.match(/^\*([^*]+)\*/)?.[1] ?? "").replace(/^(?:Answer to the gospel|Answer to an invitation|Side issue|Steamroll|Leaving line|Opening)[,:]?\s*/, "").replace(/:$/, "");

describe("each group's further responses", () => {
  it("run on from its bank's numbers, none given twice, and are the group's rows as the bank's are", () => {
    for (const g of GROUP_IDS) {
      const first = rowsOf(GROUPS[g].bank.split(/\n(?=## )/)[0]).map((r) => Number(r[0])), further = rowsOf(more(g)).map((r) => Number(r[0]));
      expect(further.length, g).toBeGreaterThan(90);
      // In each file a number is above the one before it, and it stands in one file alone. A row taken out, or moved into the
      // bank with its number (six of the Witnesses', #617), leaves a gap.
      for (const rows of [first, further]) expect(rows.filter((n, i) => i > 0 && n <= rows[i - 1]), g).toEqual([]);
      expect(further.filter((n) => first.includes(n)), g).toEqual([]);
      expect(first.at(-1)!, g).toBeLessThan(further.at(-1)!); // a new row goes in the second file
      expect(bankRows(g), g).toEqual([...first, ...further]);
      const claims = new Map(bankClaims(g));
      for (const [n, says] of rowsOf(more(g))) expect(claims.get(Number(n)), `${g}, row ${n}`).toBe(says);
    }
  });

  // Release run 52361970019 (atheism): "you keep saying everyone knows God deep down", which the trainee never had. The member
  // isn't told how the rows are written: when he was, he spoke of his rows aloud (engine.ts, memberNote). So the rows' own words
  // must keep him from it. A row that answers the trainee's words opens with "Of" and names them, or says "if you say"; no other
  // row tells them what they said. And no row, not even one that opens with "Of", goes on to tell them what they say or think;
  // that check passes over his sources' own words.
  it("tell the trainee nothing that they said, unless the row opens by naming it", () => {
    const told = /(?<!\b(?:if|when|what|why|how|do|did|can|would|have|once|until|and|that) )\byou(?:'ve| are)?(?: just| keep| look at me and)? (?:ask|say|said|quote|cite|mention|told|telling|show|gave|mean)(?:ed|d)?\b/i;
    const holds = /(?:^|[.?!:;,"] )(?:(?:and|but|so|then) )?you (?:still |just )?(?:say|said|think|thought|believe|hold|claim|told me|asked|quoted)\b/i;
    for (const g of GROUP_IDS) for (const [n, says] of rowsOf(more(g))) {
      if (!/^(?:\*[^*]+\*:? *)?(?:\([^)]*\):? *)?Of\b/.test(says)) expect(says.match(told)?.[0], `${g}, row ${n}`).toBeUndefined();
      expect(says.replace(/"[^"]*"/g, '""').match(holds)?.[0], `${g}, row ${n}`).toBeUndefined();
    }
  });

  it("are given to no training", () => {
    for (const g of GROUP_IDS) {
      const training = text(coachRequest(g).system);
      for (const [n, says, , reply] of rowsOf(more(g))) for (const words of [says, reply]) expect(training.includes(words), `${g}, row ${n}`).toBe(false);
    }
  });
});

describe("what a practice is given of them", () => {
  it.each(GROUP_IDS)("%s: the member has the whole bank, and of the further rows his topic's and those of no topic that his kind says, without a reply", (g) => {
    const rows = new Map(rowsOf(more(g)).map((r) => [Number(r[0]), r]));
    const inTopics = new Set(PRACTICE_TOPICS[g].flatMap((t) => t.rows));
    for (const { topic, member } of practices(g)) {
      const his = text(prompt(g, "member", topic.more)), where = `${g}, ${topic.id}, ${member}`, says = saidBy(g, member);
      const given = numbers(his).filter((n) => rows.has(n));
      expect(numbers(his), where).toEqual(expect.arrayContaining(numbers(GROUPS[g].bank.split(/\n(?=## )/)[0])));
      // All his topic's, as the note at each line of his names them; and of the rest only rows that stand in no topic.
      expect(topic.rows.filter((n) => rows.has(n) && !given.includes(n)), where).toEqual([]);
      expect(given.filter((n) => inTopics.has(n) && !topic.rows.includes(n)), where).toEqual([]);
      expect([...rows.keys()].filter((n) => !inTopics.has(n) && says(n) && !given.includes(n)), where).toEqual([]);
      expect(given.filter((n) => !says(n)), where).toEqual([]);
      for (const n of given) expect(his.includes(rows.get(n)![3]), `${where}: the reply to row ${n}`).toBe(false);
      // He is told where each was seen by name. The first block is the shared rules, which name their own address.
      expect(/https?:/.test(text(prompt(g, "member", topic.more).slice(1))), `${where}: a web address`).toBe(false);
    }
  });

  it.each(GROUP_IDS)("%s: the coach has the same rows, each with its reply", (g) => {
    const rows = new Map(rowsOf(more(g)).map((r) => [Number(r[0]), r]));
    for (const { topic, member } of practices(g)) {
      const his = text(prompt(g, "member", topic.more)), coachs = text(prompt(g, "coach", topic.more));
      expect(numbers(coachs), `${g}, ${topic.id}, ${member}`).toEqual(numbers(his));
      for (const n of numbers(his)) if (rows.has(n)) for (const cell of [rows.get(n)![1], rows.get(n)![3]]) expect(coachs.includes(cell), `${g}, ${topic.id}, ${member}: row ${n}`).toBe(true);
    }
  });

  it.each(GROUP_IDS)("%s: no reply sends him to a further row that the practice is not given", (g) => {
    const rows = new Map(rowsOf(more(g)).map((r) => [Number(r[0]), r])), missing = new Set<string>();
    for (const { topic } of practices(g)) {
      const given = new Set(numbers(text(prompt(g, "member", topic.more))));
      for (const n of given) for (const [, list] of (rows.get(n)?.[3] ?? "").matchAll(/\brows? (\d+(?:(?:,| and| or|, and|, or) \d+)*)/g)) {
        for (const to of list.match(/\d+/g)!.map(Number)) if (rows.has(to) && !given.has(to)) missing.add(`${topic.id}: row ${n} sends him to row ${to}`);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it("holds no row marked for another kind of member, or for the other church", () => {
    const churches: Record<string, string[]> = { "Cradle Orthodox": ["Orthodox"], "Cradle Catholic": ["Catholic"], "Eastern Catholic": ["Catholic"], "Anglo-Catholic": [], "Convert apologist": ["Orthodox", "Catholic"], Priest: ["Orthodox", "Catholic"] };
    for (const g of GROUP_IDS) {
      const further = new Map(rowsOf(more(g)).map((r) => [Number(r[0]), label(r[1])])), kinds = practiceMembers(g);
      for (const { topic, member } of practices(g)) for (const n of numbers(text(prompt(g, "member", topic.more)))) {
        const marked = further.get(n) ?? "", where = `${g}, ${topic.id}, ${member}: row ${n}, ${marked}`;
        for (const other of kinds.filter((k) => k !== member)) expect(marked, where).not.toBe(other);
        const church = marked.match(/^(Orthodox|Catholic)\b/)?.[1];
        if (g === "icon-veneration" && church) expect(churches[member], where).toContain(church);
      }
    }
    // A mark that named both churches would be read as the first one's alone.
    for (const [n, says] of bankClaims("icon-veneration")) expect((says.match(/^\*([^*]+)\*/)?.[1] ?? "").match(/Orthodox|Catholic/g)?.length ?? 0, `row ${n}`).toBeLessThan(2);
    // A convert or a priest may be of either church, and is given the rows of both, so he is told to keep to one.
    for (const { topic } of practices("icon-veneration")) expect(text(prompt("icon-veneration", "member", topic.more))).toContain("belongs to that church alone");
  });
});

// Release run 52344721108 stopped on an Ahmadi who said that another man was made to look like Jesus, which his kind denies:
// the row had no mark, and it was given to him with the rest. Each claim here is one that a kind of member denies of himself
// or of his faith, in the words that rows use for it. So a later row that makes the claim again is kept from him too, or
// this fails until it is.
describe("no kind of member is given a further row that says what he denies", () => {
  const DENIED: [GroupId, string[], RegExp, string][] = [
    ["islam", ["Ahmadi", "Quran-only"], /crucified in Jesus' place|made to look like|look like Jesus|likeness/i, "that another man was put on the cross"],
    ["islam", ["Ahmadi", "Quran-only"], /We wait for him too|waiting for the same man/, "that Jesus will come back"],
    // Two rows of his own name the hadith to set them aside (251, 252).
    ["islam", ["Quran-only"], /^(?!.*(?:I don't go by them|are not found in the Quran)).*(?:\bhadith|the Prophet (?:\([^)]*\) )?said|Messenger of Allah (?:\([^)]*\) )?said|the Prophet told|Sahih|Ibn Taymiyyah|early teachers|chain of narrators|the three in separate books)/i, "anything that rests on the hadith"],
    ["islam", ["Ahmadi", "Quran-only", "Academic"], /Gospel of Barnabas, until now, is the only eyewitness/, "that the Gospel of Barnabas is an eyewitness"],
    ["islam", ["Academic"], /\bfabricat|added the phrase|summarily dismiss|Is that God's book/, "that the words of the Torah and the Gospel are false"],
    ["islam", ["Layperson"], /\bI(?:'d|'ve| had| have)? read (?:it all|all of it|the Bible|the Gospels?|the New Testament)\b/, "that he has read the Bible himself"],
    ["jewish-people", ["Raised Orthodox, now atheist", "Secular Jew"], /I pray directly|He is a fair judge|How can I serve G-d|Torah is forever|God warned us/, "that he trusts in God and keeps the Torah"],
    ["jewish-people", ["Haredi on the street", "Orthodox outreach (Aish)", "Counter-missionary student"], /does not need to believe in God to be a good Jew|many paths/, "that any path will do"],
    ["atheism", ["Agnostic", "Spiritual but not religious", "Casual unbeliever"], /\bI'm an atheist\b|\bthis atheist\b/, "that he is an atheist"],
    ["icon-veneration", ["Anglo-Catholic"], /is a heresy|You who refuse to bow/, "that everyone must bow to images"],
    ["latter-day-saints", ["Ex-member, done with religion", "Fading member"], /\bI know (?:that )?it'?s true|I have a testimony|we have living prophets|living prophet/, "that his church is true"],
    ["jehovahs-witnesses", ["Fading Witness"], /zealous in the preaching work|really a loving thing/, "that he is a sound Witness"],
    // The camps say that only Israel can repent; a Sabbath keeper and the independent man, that anyone may come in. And of the five, one alone says that Jesus is God.
    ["hebrew-israelites", ["Camp member", "Camp teacher"], /any nation may come in|non-Israelites keeping God's laws|turn away any Gentile|Other nations can come in|"Whosoever" means|grafted into Israel|whites CAN be saved|to die for everyone's/, "that anyone of another nation can repent and be saved"],
    ["hebrew-israelites", ["Sabbath keeper", "Independent Israelite"], /What are they sorry for|That's "all 12 tribes"|wouldn't be able to even get salvation|That's Ephraim coming back/, "that only Israelites can be saved"],
    ["hebrew-israelites", ["Camp member", "Camp teacher"], /God in the Flesh|They are both God/, "that Jesus is God"],
    ["hebrew-israelites", ["Sabbath keeper"], /he isn't the Most High|did not Pre-exist/, "that Jesus is not God"],
  ];

  it.each(DENIED)("%s, %j: %s, %s", (g, kinds, claim) => {
    const rows = rowsOf(more(g)).filter(([, says]) => claim.test(says)).map((r) => Number(r[0]));
    expect(rows.length, "no row makes the claim, so this checks nothing").toBeGreaterThan(0);
    for (const kind of kinds) {
      expect(personas(g)).toContain(kind);
      expect(rows.filter(saidBy(g, kind)), kind).toEqual([]);
      for (const { topic } of practices(g).filter((p) => p.member === kind)) for (const n of rows) expect([...topic.rows, ...topic.more!.every, ...topic.more!.here], `${kind}, ${topic.id}`).not.toContain(n);
    }
  });

  // The former Latter-day Saint says few of the rows that the rest share, so what he says is listed, and not what he doesn't.
  it("gives the former Latter-day Saint his own rows and the few others that are still his", () => {
    for (const { topic } of practices("latter-day-saints").filter((p) => p.member === "Ex-member, done with religion")) {
      const given = numbers(text(prompt("latter-day-saints", "member", topic.more))).filter((n) => numbers(more("latter-day-saints")).includes(n));
      const others = given.filter((n) => label(new Map(bankClaims("latter-day-saints")).get(n)!) !== "Ex-member, done with religion");
      expect(others.filter((n) => ![146, 175].includes(n)), topic.id).toEqual([]);
      expect(given.length, topic.id).toBeGreaterThanOrEqual(8);
    }
  });

  // A listed number does nothing when its row is gone, when no practice is given the row in any case, or when a mark
  // settles whose it is: a mark is read before the lists.
  it("lists for a kind only rows that are in the bank, are given to practices, and have no mark that settles it", () => {
    const listed = GROUP_IDS.flatMap((g) => Object.entries(NOT_HELD[g] ?? {}).map(([kind, held]) => ({ g, kind, ...held })));
    expect(listed.length).toBeGreaterThan(20);
    for (const { g, kind, rows = [], only = [] } of listed) {
      expect(practiceMembers(g), g).toContain(kind);
      const claims = new Map(bankClaims(g)), drawn = new Set([...PRACTICE_TOPICS[g].flatMap((t) => t.rows), ...furtherRows(g)]);
      for (const list of [rows, only]) expect(list, `${g}, ${kind}: in order, none twice`).toEqual([...new Set(list)].sort((a, b) => a - b));
      for (const n of [...rows, ...only]) {
        const marked = label(claims.get(n) ?? ""), church = marked.match(/^(Orthodox|Catholic)\b/)?.[1];
        expect(drawn.has(n), `${g}, ${kind}: row ${n} is given to no practice`).toBe(true);
        if (church) expect({ "Cradle Orthodox": ["Orthodox"], "Cradle Catholic": ["Catholic"], "Eastern Catholic": ["Catholic"], "Convert apologist": ["Orthodox", "Catholic"], Priest: ["Orthodox", "Catholic"] }[kind], `${kind}: row ${n}, ${marked}`).toContain(church);
        else expect(personas(g).filter((k) => marked.toLowerCase().endsWith(k.toLowerCase())), `${g}, ${kind}: row ${n}, ${marked}`).toEqual([]);
      }
    }
  });

  // One mark says it more plainly than an entry in every other kind's list, and a coach who reads the bank in the app sees it.
  it("marks as his each further row that he alone would say", () => {
    for (const g of GROUP_IDS) {
      const kinds = practiceMembers(g).map((kind) => ({ kind, says: saidBy(g, kind) }));
      for (const [n, words] of rowsOf(more(g))) {
        const [one, another] = kinds.filter(({ says }) => says(Number(n)));
        if (one && !another && !/^(Orthodox|Catholic)\b/.test(label(words))) expect(label(words), `${g}, row ${n}: only the ${one.kind} says it`).toBe(one.kind);
      }
    }
  });

  // The ex-Christian's own rows alone tell of five lives, and a talk has him tell of one. The lists part the rows that were
  // seen to clash, and he sees the whole first bank besides, so he is told to hold to what he has said.
  it("tells the member, and the coach who grades him, that he has lived one life and gives one answer", () => {
    for (const g of GROUP_IDS) for (const part of ["member", "coach"] as const) {
      const { text: head } = prompt(g, part, practices(g)[0].topic.more).at(-1)!;
      expect(head, `${g}, ${part}`).toContain("he has lived one of them, and tells no other in the same talk");
      expect(head, `${g}, ${part}`).toContain("Where two rows of the bank, here or above, can't both be true, he holds to the one that he has said.");
    }
  });
});

describe("the cache", () => {
  const marks = (blocks: object[]) => blocks.filter((b) => "cache_control" in b).length;

  it("has no more marks than the API's four, with the one on the talk", () => {
    for (const g of GROUP_IDS) {
      expect(marks(coachRequest(g).system) + 1).toBeLessThanOrEqual(4);
      for (const { topic } of practices(g)) for (const part of ["member", "coach"] as const) {
        const blocks = prompt(g, part, topic.more);
        expect(marks(blocks) + 1, `${g}, ${topic.id}, ${part}`).toBeLessThanOrEqual(4);
        expect("cache_control" in blocks.at(-1)!).toBe(true);
      }
    }
  });

  // The former Latter-day Saint says few of the rows that the rest share, so his practices share a cache with each other alone.
  it("holds all but the rows of the one practice for the next on the same group, and the coach's begins with the member's", () => {
    const left = (p: { member: string }) => p.member === "Ex-member, done with religion";
    for (const g of GROUP_IDS) for (const his of [practices(g).filter((p) => !left(p)), practices(g).filter(left)].filter((list) => list.length)) {
      const [a, ...rest] = his.map(({ topic }) => ({ his: prompt(g, "member", topic.more), coachs: prompt(g, "coach", topic.more) }));
      expect(a.coachs.slice(0, 2).map((b) => b.text)).toEqual(a.his.slice(0, 2).map((b) => b.text));
      expect(a.coachs[1]).toHaveProperty("cache_control");
      for (const other of rest) {
        expect(other.his.slice(0, 2)).toEqual(a.his.slice(0, 2));
        expect(other.coachs.slice(0, 3)).toEqual(a.coachs.slice(0, 3));
      }
      expect(new Set([a, ...rest].map((p) => p.his[2].text)).size, g).toBeGreaterThan(PRACTICE_TOPICS[g].length - 1);
    }
  });

  it("is not lost to a practice that was under way before these rows came, which goes on as it began", () => {
    for (const g of GROUP_IDS) {
      const his = prompt(g, "member"), coachs = prompt(g, "coach");
      expect([his.length, coachs.length]).toEqual([2, 3]);
      expect(numbers(text(coachs)).filter((n) => numbers(more(g)).includes(n)), g).toEqual([]);
    }
  });
});

// Haiku charges five times as much for a request of over 100,000 tokens. The materials hold about 2.49 characters to a
// token, counted on Dec 25, 2026. Beside them each part reads the talk, and the member the site's notes at each line of his.
it("keeps every practice's request under 100,000 tokens, at the last turn of the longest talk", async () => {
  const line = "They say the same words in another way, and so it goes on. ".repeat(4).trim(); // 48 words, long for a spoken line
  for (const g of GROUP_IDS) {
    const all = practices(g).map((p) => ({ ...p, member: { name: p.member, text: text(prompt(g, "member", p.topic.more)) }, coach: text(prompt(g, "coach", p.topic.more)) }));
    const most = all.reduce((a, b) => (b.topic.rows.length > a.topic.rows.length ? b : a));
    const session = newPracticeSession("2026-12-25", most.topic, most.member.name, "Omar");
    for (let turn = 0; turn < CAPS.practice.ceilingTurns; turn++) await takeTurn(session, line, { coach: async () => ({ text: `<member>${line}</member>` }) });
    const length = (talk: { content: string }[]) => talk.reduce((sum, m) => sum + m.content.length, 0);
    const talk = { member: length(membersTalk(messagesFor(session))), coach: length(coachsTalk(messagesFor(session))) };
    for (const p of all) {
      expect((p.member.text.length + talk.member) / 2.49, `${g}, ${p.topic.id}, ${p.member.name}, the member`).toBeLessThan(100_000);
      expect((p.coach.length + talk.coach) / 2.49, `${g}, ${p.topic.id}, ${p.member.name}, the coach`).toBeLessThan(100_000);
    }
    if (process.env.SIZES) console.log(g, "talk", talk, "tokens", Math.round(talk.member / 2.49), Math.round(talk.coach / 2.49), "fullest", Math.round(Math.max(...all.map((p) => p.member.text.length + talk.member)) / 2.49), Math.round(Math.max(...all.map((p) => p.coach.length + talk.coach)) / 2.49));
  }
});
