import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import worker from "../src/index";
import type { Env } from "../src/index";
import { checkCard, dayIn, freshCard, withCounts } from "../src/card";
import type { GroupId } from "../src/card";
import { CLOSE_AT_PART_END, LAST_REPLY, SAVED, WIND_DOWN, newSession, nextSitting } from "../src/engine";
import type { Session } from "../src/engine";
import { coachFor } from "../src/coach";
import { coachSaid } from "../src/coach-name.mjs";
import type { Usage } from "../src/pricing";
import type { Line } from "../src/round";

// A conversation test put to the site's own turn (blueprint #391, D8): the sitting is saved as the site would hold it,
// and what the trainee says next (his last line, then whatever the test has him ask: C22) goes to the turn endpoint, on a database in memory, with the local copy's bridge behind
// it. measure/ask_tests.py asks; conversations/ask.mjs runs this for it.

/** What measure/site-tests.json says of a test. */
type Row = {
  group: GroupId;
  round: { drill: string; at?: number } | null;
  fields: (Record<string, unknown> & { started_at: string; cleared: string[]; drilling: Record<string, boolean[]>; hits?: Record<string, [number, number]> }) | null;
};
/** say: what the test has him ask beyond the next turn. note: the site's note that goes with his words. saved: the tactic
 *  whose count and last round the site's note after a save tells of. then: his next words, sent as a second turn once the
 *  coach has answered the first. */
export type Test = Row & { name: string; prompt: string; soFar: string; log: string; say?: string; then?: string; note?: keyof typeof SITE_NOTES; saved?: string; notes?: string[] };
export type Request = { session: string; model: string; effort: string; thinking: boolean; system: string[]; tools: object[]; messages: { role: string; content: string }[] };

const HERE = dirname(fileURLToPath(import.meta.url));
const beside = (path: string): string => readFileSync(join(HERE, path), "utf8");
const ORIGIN = "http://127.0.0.1:8787";
const OWNER = "o".repeat(40);
const DAY = 86_400_000;
const NO_WORDS = "That's the end of the round.";
const SITE_NOTES = { WIND_DOWN, CLOSE_AT_PART_END, LAST_REPLY };
// Blocks of a test's conversation that no one says: what happened afterwards, and a site note, which the table names.
const UNSPOKEN = /^(The round ended there|\[Site note)/;

/** The words the page itself sends when he starts a training, read from the page. */
function openingWords(group: GroupId): string {
  const page = beside("../public/index.html");
  const members = /const MEMBERS_OF = \{(.*?)\};/.exec(page)![1]!;
  const who = new RegExp(`(?:^|[ {,])"?${group}"?: "([^"]*)"`).exec(members)![1]!;
  return /converse\(`(I want to train to talk with [^`]*)`/.exec(page)![1]!.replace("${MEMBERS_OF[g]}", who);
}

/** The conversation as the site would hold it, and the trainee's words, which are still to be sent. */
export function conversation(test: Test): { lines: Line[]; text: string } {
  const trainee = /\bI'm (\p{Lu}\p{Ll}+)\b/u.exec(test.prompt)?.[1];
  if (!trainee) throw new Error(`${test.name}: the prompt does not name the trainee`);
  const said: { speaker: string; text: string }[] = [];
  // What stands above the first line is about the test.
  for (const block of (test.soFar ? test.soFar.slice(test.soFar.search(/^\*\*/m)) : "").split(/\n\s*\n/)) {
    const found = /^\*\*(.+?):\*\*\s*([\s\S]*)$/.exec(block.trim());
    if (found) said.push({ speaker: found[1]!, text: found[2]!.trim() });
    else if (block.trim() && !UNSPOKEN.test(block.trim())) said.at(-1)!.text += "\n\n" + block.trim();
  }
  const his: string[] = [];
  while (said.at(-1)?.speaker === trainee) his.unshift(said.pop()!.text);
  if (test.say) his.push(test.say);
  const lines: Line[] = [];
  for (const { speaker, text } of said) {
    const line: Line = speaker === trainee ? { speaker: "trainee", text }
      : { speaker: "coach", text: speaker === "Coach" ? text : `<member>${text}</member>` };
    const before = lines.at(-1);
    if (before?.speaker === line.speaker) before.text += "\n\n" + line.text;
    else lines.push(line);
  }
  // With nothing said before his words they begin the sitting, so no opening stands above them.
  if (lines.length && lines[0]!.speaker !== "trainee") lines.unshift({ speaker: "trainee", text: openingWords(test.group) });
  return { lines, text: his.join("\n\n") || NO_WORDS };
}

/** The log's newest card: from its first heading to the next one. */
function newestCard(log: string): string | null {
  const start = log.search(/^## /m);
  if (start < 0) return null;
  const card = log.slice(start);
  const headings = [...card.matchAll(/^###? /gm)].map((m) => m.index);
  // The first two headings are the card's own: who it is for, and its date.
  return card.slice(0, headings[2]).trim();
}

/** The fields of his card: a fresh card with what the table says of this test. */
function fieldsOf(test: Test): Record<string, unknown> {
  // hits: a drilled tactic's hits and chances, where a test says them.
  const { started_at, cleared, drilling, hits = {}, ...said } = test.fields!;
  const fresh = freshCard(test.group, started_at);
  const tactics = (fresh.tactics as { id: string }[]).map((t) =>
    cleared.includes(t.id) ? { ...t, status: "cleared" } : drilling[t.id] ? { ...t, status: "drilling", results: drilling[t.id], ...(hits[t.id] ? { hits: hits[t.id]![0], chances: hits[t.id]![1] } : {}) } : t);
  const fields = withCounts({ ...fresh, ...said, tactics });
  const problems = checkCard(fields);
  if (problems.length) throw new Error(`${test.name}: its fields do not pass the site's check of a card: ${problems.join("; ")}`);
  return fields;
}

function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(beside("../schema.sql"));
  const statement = (sql: string, args: unknown[] = []): unknown => ({
    bind: (...given: unknown[]) => statement(sql, given),
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
  });
  const DB = { prepare: (sql: string) => statement(sql), batch: async (all: { all(): Promise<unknown> }[]) => {
    const results = [];
    for (const s of all) results.push(await s.all());
    return results;
  } };
  return { db, DB };
}

/** The sitting saved as the site would hold it now, for the owner, who has no sittings. */
function seed(test: Test) {
  const { db, DB } = database();
  const { lines, text } = conversation(test);
  const card = newestCard(test.log);
  if (Boolean(card) !== Boolean(test.fields)) throw new Error(`${test.name}: the table has fields where the log has no card, or none where it has one`);
  const fields = card ? fieldsOf(test) : null;
  const now = Date.now();
  const keep = (id: string, session: Session, at: number) =>
    db.prepare("INSERT INTO sessions (id, user_id, grp, state, created_at, updated_at) VALUES (?, 'owner', ?, ?, ?, ?)").run(id, test.group, JSON.stringify(session), at, at);
  const today = dayIn(now, "UTC");
  let session = newSession(null, today);
  if (card) {
    db.prepare("INSERT INTO cards (session_id, user_id, grp, body, saved_at, fields) VALUES ('earlier', 'owner', ?, ?, ?, ?)").run(test.group, card, now - DAY, JSON.stringify(fields));
    // An earlier session in which nothing was said, from which the site's own code opens this one.
    const earlier = newSession(null, dayIn(now - DAY, "UTC"));
    keep("earlier", earlier, now - DAY);
    session = nextSitting(earlier, card, fields, today);
  }
  session.lines = lines;
  if (test.round) {
    session.roundStart = test.round.at ?? lines.findIndex((l) => l.speaker === "coach");
    session.drill = test.round.drill;
    session.member = null;
  }
  const notes = [...(test.notes ?? [])];
  if (test.note) notes.push(SITE_NOTES[test.note]);
  // The site sends no drill's note beside the ones that close a round for the sitting's sake (src/engine.ts).
  if (test.note === "WIND_DOWN" || test.note === "LAST_REPLY") session.drill = null;
  if (test.saved) {
    // The note after a save tells what changed, so the card before it is this one without that tactic and that round.
    const before = { ...fields!, last_round: null, tactics: (fields!.tactics as { id: string }[]).filter((t) => t.id !== test.saved) };
    notes.push(SAVED(card!, fields, false, before));
  }
  if (notes.length) session.pending = notes;
  const id = crypto.randomUUID();
  keep(id, session, now - 1000);
  return { db, DB, id, text, seeded: card ? { card, fields: fields! } : null };
}

/** What the bridge was sent, and what each request of the turn used. */
async function bridged(dry: boolean) {
  const asked: Request[] = [];
  const answered: { model: string; requests: Usage[] }[] = [];
  const read: Promise<void>[] = [];
  const real = globalThis.fetch;
  const stand = async (url: string | URL | globalThis.Request, init?: RequestInit) => {
    // Nothing but the bridge is called: the turn needs no key and no other address.
    if (!String(url).endsWith("/coach")) throw new Error(`a test's turn calls only the coach's bridge, not ${String(url)}`);
    asked.push(JSON.parse(String(init!.body)) as Request);
    // A dry run answers in the bridge's place, and sends nothing.
    // Its words go out as the bridge streams them, so that a second turn has a reply before it.
    if (dry) return new Response(JSON.stringify({ text: "(dry run)" }) + "\n" + JSON.stringify({ done: { model: asked.at(-1)!.model, usage: {}, stop_reason: "end_turn", content: [{ type: "text", text: "(dry run)" }] } }) + "\n");
    const res = await real(url, init);
    const [given, kept] = res.body!.tee();
    read.push(new Response(kept).text().then((text) => {
      for (const line of text.split("\n").filter(Boolean)) {
        const done = (JSON.parse(line) as { done?: { model: string; usage: Usage; requests?: Usage[] } }).done;
        if (done) answered.push({ model: done.model, requests: done.requests?.length ? done.requests : [done.usage] });
      }
    }));
    return new Response(given, res);
  };
  globalThis.fetch = stand as typeof fetch;
  /** What the coach did, in order, from the bridge's own record of its steps (GET /trace). */
  const steps = async (bridge: string) => {
    const record = (await (await real(bridge + "/trace")).json()) as { kind: string; name?: string }[];
    return record.flatMap((s) => (s.kind === "text" ? ["Spoke"] : s.kind === "tool" ? [`Called ${s.name}`] : []));
  };
  return { asked, answered, read, steps, restore: () => { globalThis.fetch = real; } };
}

/** Puts one test to the site's turn. coach: a coach's name for this turn alone; else the setting's, for training. */
export async function askSite(test: Test, { coach: named, bridge = "http://127.0.0.1:8788", dry = false }: { coach?: string; bridge?: string; dry?: boolean } = {}) {
  const coach = coachFor("training", named);
  const { db, DB, id, text, seeded } = seed(test);
  const env = { DB, OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "", TURNS_PER_MINUTE: "999", HEARING: "whisper",
    COACH_ENGINE: "claude-code", COACH_BRIDGE_URL: bridge, ...(named ? { COACH: named } : {}) } as unknown as Env;
  const wire = await bridged(dry);
  const logged: Record<string, unknown>[] = [];
  const console_ = { log: console.log, warn: console.warn, error: console.error };
  const note = (line: unknown) => { try { logged.push(JSON.parse(String(line))); } catch {} };
  Object.assign(console, { log: note, warn: note, error: note });
  try {
    const turns: { request: Request; heard: string; first_word_ms: number; first_sentence_ms: number; cost_usd: number }[] = [];
    for (const words of [text, ...(test.then ? [test.then] : [])]) {
      const under: Promise<unknown>[] = [];
      const asked = wire.asked.length;
      logged.length = 0;
      const res = await worker.fetch(
        new globalThis.Request(ORIGIN + "/api/turn", { method: "POST", headers: { authorization: "Bearer " + OWNER, "content-type": "application/json" }, body: JSON.stringify({ session_id: id, text: words }) }),
        env, { waitUntil: (p: Promise<unknown>) => under.push(p), passThroughOnException() {} } as unknown as ExecutionContext);
      const body = await res.text();
      await Promise.all(under);
      await Promise.all(wire.read);
      const events = body.startsWith("data: ") ? body.trim().split("\n\n").map((e) => JSON.parse(e.slice(6)) as { say?: string; end?: { error?: string } }) : [];
      const end = events.length ? events.at(-1)!.end : (JSON.parse(body) as { error?: string });
      if (!end || end.error) {
        const why = logged.find((l) => l.event === "turn failed")?.error ?? end?.error;
        throw new Error(`the turn failed: ${String(why)}`);
      }
      const turn = logged.find((l) => l.event === "turn") as { first_word_ms: number; first_sentence_ms: number; cost_usd: number };
      // What he heard: the words streamed to the page, without the member's marks.
      const heard = events.map((e) => e.say ?? "").join("").replace(/<\/?member>/gi, "").trim();
      turns.push({ ...turn, request: wire.asked[asked]!, heard });
    }
    const card = db.prepare("SELECT body, fields FROM cards WHERE session_id = ?").get(id) as { body: string; fields: string | null } | undefined;
    return {
      request: turns[0]!.request,
      // The second turn's request, where the test is asked as two.
      later: turns.slice(1).map((t) => t.request),
      steps: dry ? [] : await wire.steps(bridge),
      seeded,
      coach: coachSaid(coach),
      // Where there are two turns, the judge is shown both replies with a line of dashes between, as the test asks.
      heard: turns.map((t) => t.heard).join("\n\n---\n\n"),
      // The card after the turn, where one was saved in it.
      saved: card ? { body: card.body, fields: card.fields ? (JSON.parse(card.fields) as object) : null } : null,
      model: wire.answered.at(-1)?.model ?? coach.model,
      effort: coach.effort,
      thinking: coach.thinking,
      helps: coach.helps,
      requests: wire.answered.flatMap((a) => a.requests),
      first_word_ms: turns[0]!.first_word_ms,
      first_sentence_ms: turns[0]!.first_sentence_ms,
      cost: turns.reduce((sum, t) => sum + t.cost_usd, 0),
    };
  } finally {
    Object.assign(console, console_);
    wire.restore();
  }
}
