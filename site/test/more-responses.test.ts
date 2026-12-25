import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { coachRequest } from "../src/anthropic";
import { GROUP_IDS } from "../src/card";
import type { GroupId } from "../src/card";
import { coachsTalk, membersTalk, messagesFor, newPracticeSession, takeTurn } from "../src/engine";
import { GROUPS } from "../src/materials";
import { PRACTICE_TOPICS, bankClaims, bankRows, practiceMembers, practiceStart } from "../src/practice";
import { CAPS } from "../src/sittings";

// Each group's further responses stand in a file of their own (sops/<group>/22-more-responses-<group>.md), for practice.
// Training reads all it is given at each of his turns. With these rows in the bank it reads, an Islam sitting begun with nothing
// in the cache would have come to its cost's limit at his 15th turn in place of his 31st (worked out Dec 25, 2026, from the
// prompts' sizes and the site's prices).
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
const prompt = (g: GroupId, part: "member" | "coach", rows?: Parameters<typeof coachRequest>[3]) => coachRequest(g, "practice", part, rows).system;
const text = (blocks: { text: string }[]) => blocks.map((b) => b.text).join("\n");
/** The kind of member, or the church, that a row's label names after its moment: "*Side issue, Ex-Christian:*", "*Orthodox:*". */
const label = (says: string) => (says.match(/^\*([^*]+)\*/)?.[1] ?? "").replace(/^(?:Answer to the gospel|Answer to an invitation|Side issue|Steamroll|Leaving line|Opening)[,:]?\s*/, "").replace(/:$/, "");

describe("each group's further responses", () => {
  it("run on from its bank's numbers, none given twice, and are the group's rows as the bank's are", () => {
    for (const g of GROUP_IDS) {
      const first = numbers(GROUPS[g].bank.split(/\n(?=## )/)[0]), further = rowsOf(more(g)).map((r) => Number(r[0]));
      expect(further.length, g).toBeGreaterThan(90);
      // Each is above the one before it. A row taken out leaves its number unused, so there may be gaps.
      expect(further.filter((n, i) => n <= (i ? further[i - 1] : first.at(-1)!)), g).toEqual([]);
      expect(bankRows(g), g).toEqual([...first, ...further]);
      const claims = new Map(bankClaims(g));
      for (const [n, says] of rowsOf(more(g))) expect(claims.get(Number(n)), `${g}, row ${n}`).toBe(says);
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
  it.each(GROUP_IDS)("%s: the member has the whole bank, his topic's further rows and those of no topic, in what he says, and no reply", (g) => {
    const rows = new Map(rowsOf(more(g)).map((r) => [Number(r[0]), r]));
    const inTopics = new Set(PRACTICE_TOPICS[g].flatMap((t) => t.rows));
    for (const { topic, member } of practices(g)) {
      const his = text(prompt(g, "member", topic.more)), where = `${g}, ${topic.id}, ${member}`;
      const given = numbers(his).filter((n) => rows.has(n));
      expect(numbers(his), where).toEqual(expect.arrayContaining(numbers(GROUPS[g].bank.split(/\n(?=## )/)[0])));
      // All his topic's, as the note at each line of his names them; and of the rest only rows that stand in no topic.
      expect(topic.rows.filter((n) => rows.has(n) && !given.includes(n)), where).toEqual([]);
      expect(given.filter((n) => inTopics.has(n) && !topic.rows.includes(n)), where).toEqual([]);
      const free = [...rows.keys()].filter((n) => !inTopics.has(n));
      expect(free.filter((n) => label(rows.get(n)![1]) === "" && !given.includes(n)), where).toEqual([]);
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

  it("holds all but the rows of the one practice for the next on the same group, and the coach's begins with the member's", () => {
    for (const g of GROUP_IDS) {
      const [a, ...rest] = practices(g).map(({ topic }) => ({ his: prompt(g, "member", topic.more), coachs: prompt(g, "coach", topic.more) }));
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
