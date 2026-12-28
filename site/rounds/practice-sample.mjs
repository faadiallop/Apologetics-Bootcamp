import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The practice rounds a release runs: one practice conversation for each group (rounds/practice-sample.md,
// filled in for the group and topic). Half the groups, a different half each release, start through the
// page's "Any topic" choice, so that the site's own pick is tested; the rest start on a topic the round
// picks at random from those the page offers (the owner, Dec 21, 2026). The groups and the words for
// their members are read from the page itself, so a new group is sampled with no change here.

// [[id, name]] from the page's GROUPS list.
export function groupsOf(html) {
  const list = html.match(/^const GROUPS = (\[.*\]);$/m)?.[1];
  return list ? JSON.parse(list) : [];
}

// {id: "Muslims", ...} from the page's MEMBERS_OF.
export function membersOf(html) {
  const body = html.match(/^const MEMBERS_OF = \{(.*)\};$/m)?.[1] ?? "";
  return Object.fromEntries([...body.matchAll(/"?([\w-]+)"?:\s*"([^"]*)"/g)].map((m) => [m[1], m[2]]));
}

// What to run, from "all" (every group, as a release asks: half by "any", the page's Any topic, and half
// by "random", a topic the round picks), "none", or a list such as "islam:paul, jewish-people:any, atheism"
// (that topic, Any topic, or a random one for a group named alone).
export function pickPractice(asked, groups, rand = Math.random) {
  // A comma with "_" after it is part of a kind's name: "Raised_Orthodox,_now_atheist".
  const words = String(asked ?? "").split(/\s+|,(?!_)/).map((w) => w.trim()).filter(Boolean);
  if (words.length === 0 || (words.length === 1 && ["none", "false"].includes(words[0].toLowerCase()))) return { pairs: [] };
  if (words.length === 1 && ["all", "true"].includes(words[0].toLowerCase())) {
    const order = groups.map((group) => ({ group, key: rand() + groups.indexOf(group) / 1e6 }))
      .sort((a, b) => a.key - b.key).map((g) => g.group);
    const viaAny = new Set(order.slice(0, Math.floor(groups.length / 2)));
    return { pairs: groups.map((group) => ({ group, topic: viaAny.has(group) ? "any" : "random" })) };
  }
  const pairs = words.map((w) => {
    const [group, topic] = w.split(":");
    return { group: group.toLowerCase(), topic: topic || "random" };
  });
  const unknown = pairs.filter((p) => !groups.includes(p.group)).map((p) => p.group);
  if (unknown.length) return { error: `No group named ${unknown.join(", ")}. The groups are: ${groups.join(", ")}.` };
  return { pairs };
}

// A chance that follows from its text, the same every time (FNV-1a, then mulberry32): with the commit as
// its text, a run again on the same commit makes the same picks (the owner, Dec 21, 2026).
export function seeded(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The chance a run picks by: from PRACTICE_SEED (and the group, for its topic) when the run names one.
export function chance(...parts) {
  const seed = process.env.PRACTICE_SEED;
  return seed ? seeded([seed, ...parts].join(" ")) : Math.random;
}

// The topic to run a failed round again on: the one it had, and through Any topic the one the site picked
// ("any → paul" is run again on paul). A round that left no report is run again as it was asked.
export function retryTopic(report, asked) {
  const topic = String(report?.topic ?? "");
  if (!topic) return asked;
  const picked = topic.match(/^any → (.+)$/)?.[1];
  return picked ?? (topic.startsWith("any") ? asked : topic);
}

// A topic named with a kind of member, "crucifixion@Ahmadi" (a space in the name written "_"): the page has no such
// choice and the site picks him, so to run a round again with the kind that failed, his kind goes in the page's request.
export const withMember = (topic, kind) => (kind ? `${topic}@${kind.replaceAll(" ", "_")}` : topic);
export function topicAndMember(asked) {
  const [topic, kind] = String(asked).split("@");
  return { topic, member: kind?.replaceAll("_", " ") };
}
export async function playAs(page, member) {
  await page.route("**/api/turn", (route) => {
    const body = route.request().postDataJSON();
    return route.continue(body?.practice ? { postData: JSON.stringify({ ...body, practice: { ...body.practice, member } }) } : {});
  });
}

// One of the topics offered, by the chance given (Math.random in a run).
export function pickTopic(offered, rand = Math.random) {
  if (!offered.length) return null;
  return offered[Math.min(offered.length - 1, Math.floor(rand() * offered.length))];
}

// The round filled in: the group and its members before it starts, and the topic once it is known (with
// Any topic, only after the site has picked it). What is not given is left to fill. The round passed in
// is left as it was.
export function fillPractice(round, { group = round.group, members, topicName }) {
  const fill = (s) => {
    let out = s;
    if (members !== undefined) out = out.replaceAll("{{members}}", members);
    if (topicName !== undefined) out = out.replaceAll("{{topic}}", topicName);
    return out;
  };
  return { ...round, group, trainee: fill(round.trainee), statements: round.statements.map(fill), ...(topicName !== undefined ? { topicName } : {}) };
}

// The topics the page offers for the group just clicked, read once its named topics are there. "Any topic" is drawn
// at once and the named ones only when /api/status has answered, so a list read straight after the click can be
// "Any topic" alone (release run 51334558064, Jewish people: read 1.7 seconds after the browser opened, it was empty,
// and the round could not find the topic the site picked). page: a Playwright page; [] when none came in time.
export async function topicsOffered(page, timeout = 15_000) {
  const named = page.locator('#choose:not(.gone) input[name="topic"]:not([value="any"])');
  await named.first().waitFor({ state: "attached", timeout }).catch(() => {});
  return page.locator('#choose:not(.gone) input[name="topic"]').evaluateAll((inputs) => inputs
    .map((i) => ({ id: i.value, name: i.closest("label")?.textContent?.trim() ?? i.value }))
    .filter((t) => t.id !== "any"));
}

// The topic the site picked for a practice started by Any topic, from its saved sessions ([{id, state}]):
// the site's note at the head of a practice session names it ("Its topic: ..., drawn from rows ...").
export function sitePicked(sessions, offered) {
  for (const { id, state } of sessions) {
    if (!String(id).startsWith("practice-") || !state) continue;
    let texts = [];
    try {
      const session = JSON.parse(state);
      texts = [session.header ?? "", ...(session.lines ?? []).map((l) => l.text ?? "")];
    } catch { continue; }
    for (const text of texts) {
      const name = String(text).match(/Its topic: (.+?), drawn from rows/)?.[1];
      const topic = name && offered.find((t) => t.name === name);
      if (topic) return topic;
    }
  }
  return null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv[2] === "--retry") {
  // node rounds/practice-sample.mjs --retry REPORT.json TOPIC: the topic to run a failed round again on.
  let report = null;
  try { report = JSON.parse(readFileSync(process.argv[3], "utf8")); } catch {}
  console.log(retryTopic(report, process.argv[4]));
} else if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "public", "index.html"), "utf8");
  const { pairs, error } = pickPractice(process.argv[2], groupsOf(page).map(([id]) => id), chance());
  if (error) {
    console.error(error);
    process.exit(1);
  }
  for (const { group, topic } of pairs) console.log(`${group} ${topic}`);
}
