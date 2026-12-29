import { makeBridgeModels, makeModels } from "./anthropic";
import { coachFor } from "./coach";
import { coachCheck, downAnswer, keepTrouble, troubleNow, whyDown } from "./coach-down";
import { makeAnswerCheck, makeBridgeCheck, makeFitCheck } from "./point-check";
import { generateCode, hashCode, openCode, sealCode, same } from "./auth";
import { GROUP_IDS, checkCard, dayIn, endsAPart, freshCard, lessonUnderWay, mergeCard, withCounts, zoneOf } from "./card";
import type { GroupId } from "./card";
import { PRACTICE_START, messagesFor, newPracticeSession, newSession, nextSitting, resumeTurn, sameDrillTurn, sittingNotes, takeTry, takeTurn } from "./engine";
import { keepPrepared, markLeave, takePrepared } from "./prepared";
import { tryFinish } from "./ending";
import type { Keep, Session } from "./engine";
import type { Prepared } from "./ending-parts.mjs";
import { lengthOf } from "./length";
import { holdsWholeSentence } from "./sentence";
import { GROUPS } from "./materials";
import { nameHashes } from "./names";
import { PRACTICE_TOPICS, nextPractice, practiceStart } from "./practice";
import { END_OF_TURN_CONFIDENCE, END_OF_TURN_TIMEOUT_MS, HEARING_DAY, KEY_TERMS, STREAM_MODEL, STREAM_RATE, aheadLevel, relay, usedUpToday } from "./stream";
import type { Ahead, Ending, Held, Hello, Opened, Page, Socket } from "./stream";
import { HEAR_MODEL, LONGEST_BYTES, SHORTEST_BYTES, hear } from "./listen";
import type { SpeechModels } from "./listen";
import { costMicros, hearCostMicros, streamCostMicros } from "./pricing";
import type { Usage, UsageRole } from "./pricing";
import { check, daysLeftInMonth, limitsFromEnv, siteDailyAllowance } from "./quota";
import type { Spend } from "./quota";
import { CAPS, IDLE_MS, SITTINGS_A_DAY, closesAfter, ensureSittings, idle, latestSitting, listened, plan, refusal, sittingAndStarted, sittingsLeft, sittingsMade, sittingsStarted, sittingsToMake, utcDay } from "./sittings";
import type { Plan, Sitting } from "./sittings";
import { ensureOwnAnswers, keepOwnAnswer, newestOwnAnswers, withoutNames } from "./own-answers";
import { givenNames } from "./given-names";
import { keepWait, onceAMinute, timesToTell } from "./waits";
import { keepSooner, soonerFigures } from "./sooner";
import { readOne } from "./read";
import type { Read } from "./read";

export interface Env {
  DB: D1Database;
  AI: SpeechModels;
  ANTHROPIC_API_KEY: string;
  OWNER_TOKEN: string;
  NAMES_TOKEN?: string;
  VERSION?: { id: string };
  HEARING?: string;
  ASK_AHEAD?: string;
  COACH_ENGINE?: string;
  /** A coach named for one run, such as haiku:low, honoured only on the owner's local copy (src/coach-name.mjs). */
  COACH?: string;
  COACH_BRIDGE_URL?: string;
  [limit: string]: unknown;
}

const MAX_MESSAGE = 1500;
const PRACTICE_ID = "practice-";
const TRAINED_SINCE = "You've trained since then somewhere else. Continue from home to carry on from there.";
const SITTING_DONE = "This sitting is done. Start the next one from home; your card is saved.";
const TRY_LATE = "That try came after the sitting had gone quiet for an hour, so it is not counted.";

const NO_KEY = "The site isn't set up yet: it has no key for the coach. Tell the person who runs it.";
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
const onSubscription = (env: Env, request: Request) =>
  env.COACH_ENGINE === "claude-code" && LOCAL_HOSTS.has(new URL(request.url).hostname);
const noKey = (env: Env, request: Request) => !onSubscription(env, request) && !(env.ANTHROPIC_API_KEY ?? "").trim();
const OWNER = "owner";
// The version of the site that is live, as Cloudflare names it.
const liveVersion = (env: Env) => env.VERSION?.id ?? "local";

interface User {
  id: string;
  name: string;
  owner: boolean;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });

async function whoIs(request: Request, env: Env): Promise<User | null> {
  return whoHolds((request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim(), env);
}

async function whoHolds(given: string, env: Env): Promise<User | null> {
  if (!given || given.length > 200) return null;
  if (same(given, env.OWNER_TOKEN ?? "")) return { id: OWNER, name: "Owner", owner: true };
  const row = await env.DB.prepare("SELECT id, name FROM users WHERE code_hash = ? AND active = 1")
    .bind(await hashCode(given))
    .first<{ id: string; name: string }>();
  return row ? { id: row.id, name: row.name, owner: false } : null;
}

async function placeOf(request: Request, env: Env): Promise<{ country: string; tag: string }> {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const tag = (await hashCode(ip + "|" + (env.OWNER_TOKEN ?? ""))).slice(0, 10);
  const country = (request as Request & { cf?: { country?: string } }).cf?.country ?? "";
  return { country, tag };
}

const TRIES = 20;
const TRIES_WINDOW = 10 * 60_000;

async function refused(request: Request, env: Env): Promise<boolean> {
  const { country, tag } = await placeOf(request, env);
  const now = Date.now();
  await env.DB.prepare("INSERT INTO signins (at, user_id, outcome, country, ip_tag) VALUES (?, NULL, 'refused', ?, ?)")
    .bind(now, country, tag)
    .run();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM signins WHERE outcome = 'refused' AND ip_tag = ? AND at > ?")
    .bind(tag, now - TRIES_WINDOW)
    .first<{ n: number }>();
  console.warn(JSON.stringify({ event: "sign-in refused", place: tag, country, recent: recent?.n ?? 0 }));
  return (recent?.n ?? 0) > TRIES;
}

async function signIn(request: Request, env: Env, user: User): Promise<Response> {
  if (noKey(env, request)) return json({ error: NO_KEY, reason: "no key" }, 503);
  const { country, tag } = await placeOf(request, env);
  await env.DB.prepare("INSERT INTO signins (at, user_id, outcome, country, ip_tag) VALUES (?, ?, ?, ?, ?)")
    .bind(Date.now(), user.id, user.owner ? "owner" : "trainee", country, tag)
    .run();
  console.log(JSON.stringify({ event: "signed in", user: user.id, place: tag, country }));
  return json({ name: user.name, owner: user.owner });
}

async function listSignins(env: Env): Promise<Response> {
  const rows = await env.DB.prepare(
    `SELECT s.at, s.outcome, s.country, s.ip_tag, u.name
     FROM signins s LEFT JOIN users u ON u.id = s.user_id ORDER BY s.at DESC LIMIT 100`,
  ).all<{ at: number; outcome: string; country: string | null; ip_tag: string | null; name: string | null }>();
  return json({
    signins: rows.results.map((r) => ({
      at: r.at,
      who: r.outcome === "refused" ? "Refused" : r.outcome === "owner" ? "Owner (you)" : (r.name ?? "A removed invite"),
      refused: r.outcome === "refused",
      country: r.country ?? "",
      place: r.ip_tag ?? "",
    })),
  });
}

const day = utcDay;

async function killed(env: Env): Promise<boolean> {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'kill'").first<{ value: string }>();
  return row?.value === "1";
}

function spendRead(env: Env, user: string, now: Date): Read<Spend> {
  const today = day(now);
  const statement = env.DB.prepare(
    `SELECT
       COALESCE(SUM(CASE WHEN user_id = ?1 AND day = ?2 THEN cost_micros END), 0) AS userDay,
       COALESCE(SUM(CASE WHEN user_id = ?1 THEN cost_micros END), 0) AS userMonth,
       COALESCE(SUM(CASE WHEN day = ?2 AND user_id != ?5 THEN cost_micros END), 0) AS siteDay,
       COALESCE(SUM(CASE WHEN user_id != ?5 THEN cost_micros END), 0) AS siteMonth,
       COUNT(DISTINCT CASE WHEN user_id = ?1 AND role = 'coach' AND at > ?4 THEN at END) AS turnsLastMinute
     FROM usage WHERE day >= ?3`,
  )
    .bind(user, today, today.slice(0, 8) + "01", now.getTime() - 60_000, OWNER);
  return {
    statement,
    from: (row) => {
      const totals = row as Spend | null;
      return {
        userDay: totals?.userDay ?? 0,
        userMonth: totals?.userMonth ?? 0,
        siteDay: totals?.siteDay ?? 0,
        siteMonth: totals?.siteMonth ?? 0,
        turnsLastMinute: totals?.turnsLastMinute ?? 0,
      };
    },
  };
}

const spendSoFar = (env: Env, user: string, now: Date) => readOne(spendRead(env, user, now));

const parsed = (text: string | null | undefined): Record<string, unknown> | null => {
  if (!text) return null;
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

// A newer session of his than the one asked, for its group, and whether that one is of the same training. A training
// begun on a device that held none of his sessions is a training apart. asked and user say where each is in the query.
const newerThan = (asked: string, user: string) =>
  `SELECT newer.id, COALESCE(json_extract(newer.state, '$.first'), newer.id) =
            COALESCE(CASE WHEN own.state != '' THEN json_extract(own.state, '$.first') END, own.id) AS same
   FROM sessions AS newer JOIN sessions AS own ON own.user_id = newer.user_id AND own.grp = newer.grp
   WHERE own.id = ${asked} AND own.user_id = ${user} AND newer.updated_at > own.updated_at AND newer.state != ''
     AND own.id NOT LIKE '${PRACTICE_ID}%' AND newer.id NOT LIKE '${PRACTICE_ID}%'
   ORDER BY newer.updated_at DESC LIMIT 1`;
// The session a turn goes on in: the newest one, or else the one asked. A turn that may not go on in it is refused.
const goesOnFrom = (asked: string, user: string) => `COALESCE((SELECT id FROM (${newerThan(asked, user)})), ${asked})`;

// His newest card for the group, and with it, where asked, his newest training session for the group. The group is the
// one given, or that of the session a turn goes on in from the one given.
function cardRead(env: Env, user: string, of: { group: string } | { session: string }, withTraining = false) {
  const group = "group" in of ? "?2" : `(SELECT grp FROM sessions WHERE id = ${goesOnFrom("?2", "?1")} AND user_id = ?1)`;
  const training = withTraining
    ? `SELECT id, state FROM sessions WHERE user_id = ?1 AND grp = ${group} AND state != '' AND id NOT LIKE '${PRACTICE_ID}%' ORDER BY updated_at DESC LIMIT 1`
    : "SELECT NULL AS id, NULL AS state";
  return {
    statement: env.DB.prepare(
      `SELECT (SELECT body FROM cards WHERE user_id = ?1 AND grp = ${group} ORDER BY saved_at DESC LIMIT 1) AS body,
         (SELECT fields FROM cards WHERE user_id = ?1 AND grp = ${group} AND fields IS NOT NULL ORDER BY saved_at DESC LIMIT 1) AS fields,
         training.state AS training
       FROM (SELECT 1) LEFT JOIN (${training}) AS training ON 1`,
    ).bind(user, "group" in of ? of.group : of.session),
    from: (found: unknown) => {
      const row = found as { body: string | null; fields: string | null; training: string | null } | null;
      const fields = parsed(row?.fields);
      return {
        body: row?.body ?? null,
        fields: fields && withCounts(fields),
        training: row?.training ? (JSON.parse(row.training) as Session) : null,
      };
    },
  };
}

async function listCards(env: Env, user: User): Promise<Response> {
  const cards = await env.DB.prepare("SELECT grp, fields, saved_at FROM cards WHERE user_id = ? ORDER BY saved_at DESC")
    .bind(user.id)
    .all<{ grp: string; fields: string | null; saved_at: number }>();
  const turns = await env.DB.prepare("SELECT grp, MAX(updated_at) AS last FROM sessions WHERE user_id = ? AND id NOT LIKE ? GROUP BY grp")
    .bind(user.id, PRACTICE_ID + "%")
    .all<{ grp: string; last: number }>();
  const groups: Record<string, { fields: Record<string, unknown> | null; saved_at: number | null; last_turn_at: number | null } | null> = {};
  for (const g of GROUP_IDS) {
    const rows = cards.results.filter((r) => r.grp === g);
    const last = turns.results.find((r) => r.grp === g)?.last ?? null;
    if (!rows.length && last === null) {
      groups[g] = null;
      continue;
    }
    let fields: Record<string, unknown> | null = null;
    for (const r of rows) if ((fields = parsed(r.fields))) break;
    if (fields) fields = withCounts(fields);
    groups[g] = { fields, saved_at: rows[0]?.saved_at ?? null, last_turn_at: last };
  }
  return json({ groups });
}

async function resetGroup(env: Env, user: User, group: string): Promise<Response> {
  if (!(GROUP_IDS as readonly string[]).includes(group)) return json({ error: "That group was not found." }, 404);
  const [cards, sessions] = await env.DB.batch([
    env.DB.prepare("DELETE FROM cards WHERE user_id = ? AND grp = ?").bind(user.id, group),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND grp = ?").bind(user.id, group),
  ]);
  console.log(JSON.stringify({ event: "progress reset", user: user.id, group, cards: cards?.meta.changes ?? 0, sessions: sessions?.meta.changes ?? 0 }));
  return new Response(null, { status: 204 });
}

const event = (body: unknown) => new TextEncoder().encode(`data: ${JSON.stringify(body)}\n\n`);

type SessionRow = { grp: string; state: string; turns: number; updated_at: number };

// His session of that id; followed, the one a turn goes on in from it.
function sessionRead(env: Env, user: User, id: string, followed = false): Read<SessionRow | Response> {
  return {
    statement: env.DB.prepare(`SELECT grp, state, turns, updated_at FROM sessions WHERE id = ${followed ? goesOnFrom("?1", "?2") : "?1"} AND user_id = ?2`).bind(id, user.id),
    from: (found) => {
      const row = found as SessionRow | null;
      if (!row) return json({ error: "That session was not found.", reason: "expired" }, 404);
      if (!row.state) return json({ error: "That session has ended. Start a new one; your card carries your progress over.", reason: "expired" }, 410);
      return row;
    },
  };
}

// Whether training is paused, and with it whether he has a newer session than this one.
function standingRead(env: Env, user: User, id: string): Read<{ paused: boolean; newer: string | null; same: boolean }> {
  return {
    statement: env.DB.prepare(
      `SELECT (SELECT value FROM settings WHERE key = 'kill') AS paused, found.id AS newer, found.same
       FROM (SELECT 1) LEFT JOIN (${newerThan("?1", "?2")}) AS found ON 1`,
    ).bind(id, user.id),
    from: (found) => {
      const row = found as { paused: string | null; newer: string | null; same: number | null } | null;
      return { paused: row?.paused === "1", newer: row?.newer ?? null, same: Boolean(row?.same) };
    },
  };
}

const standing = (env: Env, user: User, id: string) => readOne(standingRead(env, user, id));

/** Where his words, or the sound of them, go: the newest session of the same training. */
const goesOnIn = (stands: { newer: string | null; same: boolean }, id: string) => (stands.newer && stands.same ? stands.newer : id);

async function sessionStands(env: Env, user: User, url: URL): Promise<Response> {
  const id = url.searchParams.get("id") ?? "";
  const found = await readOne(sessionRead(env, user, id));
  return found instanceof Response ? found : json({ group: found.grp, id: (await standing(env, user, id)).newer ?? id });
}

// The table of sessions has no index for finding his newest, and a release has no database step, so the Worker makes it.
const SESSIONS_INDEX = "CREATE INDEX IF NOT EXISTS sessions_newest ON sessions (user_id, grp, updated_at)";
const indexed = new WeakSet<object>();

// What a turn writes of its sitting: the open one carried on, or a new one started, closing an idle one.
type SittingTurn = { mode: string; open: Sitting | null; idleOne: Sitting | null; his: number; plan: Plan; left: { today: number; month: number };
  // His turns in the sitting, this one included, and its cost before this turn.
  counts: { turns: number; costMicros: number } };

function sittingWrites(
  env: Env,
  sitting: SittingTurn,
  turn: { user: string; session: string; now: Date; spent: number; closes: boolean },
): D1PreparedStatement[] {
  const at = turn.now.getTime();
  const closedAt = turn.closes ? at : null;
  if (sitting.open)
    return [
      env.DB.prepare("UPDATE sittings SET turns = turns + ?, cost_micros = cost_micros + ?, last_at = ?, closed_at = ? WHERE id = ?")
        .bind(sitting.his, turn.spent, at, closedAt, sitting.open.id),
    ];
  const writes = [
    env.DB.prepare("INSERT INTO sittings (user_id, session_id, mode, day, started_at, last_at, turns, cost_micros, closed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6, ?7, ?8)")
      .bind(turn.user, turn.session, sitting.mode, day(turn.now), at, sitting.his, turn.spent, closedAt),
  ];
  if (sitting.idleOne) writes.unshift(env.DB.prepare("UPDATE sittings SET closed_at = ? WHERE id = ?").bind(sitting.idleOne.last_at + IDLE_MS, sitting.idleOne.id));
  return writes;
}

// Why a reply was spoken in the browser's voice and not the new one.
const WHY_BROWSER = ["not downloaded", "couldn't download", "can't run", "failed"];
// What made the new voice on his device: its graphics chip or its processor.
const VOICE_CHIPS = ["webgpu", "cpu"];

type TurnBody =
  | { session_id?: string; group?: string; text?: string; wait_ms?: unknown; voice?: unknown; voice_why?: unknown; voice_chip?: unknown; resume?: unknown; again?: unknown; tz?: unknown; new_sitting?: unknown; skip?: unknown;
      practice?: { topic?: unknown; member?: unknown } }
  | null;

// What the page says of the reply before: how long he waited for it, and which voice he heard it in.
function before(body: TurnBody) {
  const wait = typeof body?.wait_ms === "number" && body.wait_ms >= 0 && body.wait_ms < 600_000 ? Math.round(body.wait_ms) : undefined;
  // Which voice he heard that reply in (blueprint #537, C27). Only the page's own words for it are logged.
  const voice = body?.voice === "new" || body?.voice === "browser" ? body.voice : undefined;
  const why = voice === "browser" ? WHY_BROWSER.find((why) => why === body?.voice_why) : undefined;
  const chip = voice === "new" ? VOICE_CHIPS.find((chip) => chip === body?.voice_chip) : undefined;
  return { wait, voice, why, chip };
}

/** All that a turn does before the coach is asked: what it reads, and whether he may go on. It writes nothing but the
 *  tables it may have to make. extra: a read of the caller's own, made in the same trip. */
async function weigh(request: Request, env: Env, user: User, body: TurnBody, extra?: D1PreparedStatement) {
  let text = (body?.text ?? "").trim();
  const resuming = body?.resume === true && Boolean(body?.session_id);
  const skipping = body?.skip === true && Boolean(body?.session_id) && !resuming;
  const again = resuming && body?.again === true;
  const zone = zoneOf(body?.tz);
  const practice = !body?.session_id && body?.practice && typeof body.practice === "object" ? body.practice : null;
  if (!text && !resuming && !practice && !skipping) return json({ error: "Say something first." }, 400);
  if (text.length > MAX_MESSAGE) return json({ error: `Keep a message under ${MAX_MESSAGE} characters.` }, 400);
  // All that the turn reads before the coach is asked is read here, in one batch (blueprint #554, D1). Nothing in the
  // request has been weighed yet, so only text from it goes into a query. The database takes no object, so a request with
  // one for its session fails here, as it always has.
  const sent: unknown = body?.session_id;
  if (typeof sent === "object" && sent !== null && !(Array.isArray(sent) && sent.every((v) => typeof v === "number")))
    throw new TypeError("The session's id is not text.");
  const askedId = typeof sent === "string" ? sent : "";
  const now = new Date();
  const reads = {
    stands: standingRead(env, user, askedId),
    own: sessionRead(env, user, askedId, true),
    card: cardRead(env, user.id, sent ? { session: askedId } : { group: typeof body?.group === "string" ? body.group : "" }, !sent && !practice),
    spend: spendRead(env, user.id, now),
    // The owner has no sittings.
    sitting: user.owner ? null : sittingAndStarted(env.DB, user.id, askedId, now, goesOnFrom),
  };
  const making = user.owner ? [] : sittingsToMake(env.DB);
  const asking = [reads.stands, reads.own, reads.card, reads.spend, ...(reads.sitting ? [reads.sitting] : [])];
  const answers = await env.DB.batch([...making, ...asking.map((r) => r.statement), ...(extra ? [extra] : [])]);
  if (making.length) sittingsMade(env.DB);
  const [standsRow, ownRow, cardRow, spendRow, sittingRow] = answers.slice(making.length).map((a) => a.results[0] ?? null);
  const stands = reads.stands.from(standsRow);
  const newest = () => reads.card.from(cardRow);
  if (stands.paused) return json({ error: "Training is paused for now.", reason: "paused" }, 503);
  if (noKey(env, request)) return json({ error: NO_KEY, reason: "no key" }, 503);

  const today = dayIn(now, zone);
  let id = body?.session_id;
  let group = body?.group ?? "";
  let session: Session;
  // The trainee's second try, made in words or skipped (blueprint #511, D6): it is not a turn of the coach's.
  let trying = false;
  let lastTurnAt = 0;
  // All that the coach is given of the saved conversation. The coaching made ready for a practice is written into the
  // saved session while the trainee answers, and is no change in what he was given (src/prepared.ts).
  let saved: unknown = null;
  let leftRound: number | null = null;

  if (id) {
    if (stands.newer && !resuming && !stands.same) return json({ error: TRAINED_SINCE, reason: "trained-since", session_id: id }, 409);
    id = stands.newer ?? id;
    const found = reads.own.from(ownRow);
    if (found instanceof Response) return found;
    const row = found;
    group = row.grp;
    session = JSON.parse(row.state) as Session;
    const { preparing: _preparing, prepared: _prepared, ...unprepared } = session;
    saved = unprepared;
    lastTurnAt = row.updated_at;
    const laterDay = dayIn(row.updated_at, zone) !== today;
    trying = !resuming && Boolean(session.second) && Boolean(text || skipping);
    if (skipping && !trying) return json({ error: "There is no second try to skip.", reason: "no-try", session_id: id }, 409);
    leftRound = session.roundStart;
    if (again) text = sameDrillTurn(session);
    else if (resuming) text = resumeTurn(session, laterDay, today);
    else if (laterDay && !trying) text += `\n\n[Site note, not said by the trainee: today is ${today}. He has come back to this session after a break.]`;
  } else if (practice) {
    if (!GROUPS[group]) return json({ error: "Choose a group first.", groups: Object.keys(GROUPS) }, 400);
    const start = practiceStart(group as GroupId, practice, undefined, user.name);
    if ("error" in start) return json({ error: start.error }, 400);
    id = PRACTICE_ID + crypto.randomUUID();
    session = newPracticeSession(today, start.topic, start.member, start.name);
    text = PRACTICE_START;
  } else {
    if (!GROUPS[group]) return json({ error: "Choose a group first.", groups: Object.keys(GROUPS) }, 400);
    // A list that names a group passes for it above, and the database takes no list.
    if (typeof group !== "string") throw new TypeError("The group is not text.");
    id = crypto.randomUUID();
    const card = newest();
    session = card.training ? nextSitting(card.training, card.body, card.fields, today) : newSession(card.body, today, card.fields);
  }

  const limits = limitsFromEnv(env as Record<string, string | undefined>);
  const before = reads.spend.from(spendRow);
  const verdict = check(limits, before, daysLeftInMonth(now), user.owner);
  if (!verdict.ok) {
    console.warn(JSON.stringify({ event: "limit reached", user: user.id, reason: verdict.reason }));
    return json({ error: verdict.message, reason: verdict.reason, session_id: body?.session_id }, 429);
  }

  // His wait is kept only where it comes with his next words in the same conversation (blueprint #553, D5): not with a
  // request that starts one, returns to one or opens a new sitting, since it belongs to another.
  let sameConversation = Boolean(body?.session_id) && !resuming && body?.new_sitting !== true;

  // A new sitting of a training is a session of its own (blueprint #553, D1).
  const nextFrom = (left: string) => {
    if ((session.mode ?? "training") !== "training") return;
    const card = newest();
    session = nextSitting({ ...session, roundStart: leftRound }, card.body, card.fields, today, session.first ?? left);
    id = crypto.randomUUID();
    sameConversation = false;
  };
  // The owner has no sittings, so for him only the hour counts.
  if (user.owner && body?.session_id && now.getTime() - lastTurnAt > IDLE_MS) nextFrom(id!);

  // The owner has no sittings. Anyone else's turn goes on in the session's open sitting, or starts one.
  let sitting: SittingTurn | null = null;
  if (!user.owner) {
    const { latest, started } = reads.sitting!.from(sittingRow);
    // A sitting that has closed is not carried on by the next words he says: only his tap on the page starts the next.
    if (latest && latest.closed_at !== null && body?.new_sitting !== true)
      return json({ error: SITTING_DONE, reason: "sitting-closed", session_id: body?.session_id }, 409);
    const goesOn = latest && latest.closed_at === null && !idle(latest, now.getTime()) ? latest : null;
    // A try after an hour idle is refused, and nothing is counted for it: it never starts a sitting of its own.
    if (trying && !goesOn) return json({ error: TRY_LATE, reason: "try-late", session_id: body?.session_id }, 409);
    if (!goesOn) {
      const refused = refusal(started, now, zone);
      if (refused) {
        console.warn(JSON.stringify({ event: "sittings used", user: user.id, reason: refused.reason }));
        return json({ ...refused, session_id: body?.session_id }, 429);
      }
    }
    if (!goesOn) sameConversation = false;
    if (!goesOn && body?.session_id) nextFrom(id!);
    const mode = session.mode ?? "training";
    const inProgress = mode === "practice" || session.roundStart !== null || (goesOn !== null && lessonUnderWay(newest().fields));
    // A resume, an again or a practice's start carries none of his words, so it is not one of his turns.
    const his = resuming || practice || skipping ? 0 : 1;
    const counts = { turns: (goesOn?.turns ?? 0) + his, costMicros: goesOn?.cost_micros ?? 0, listenMs: goesOn?.listen_ms ?? 0, inProgress };
    sitting = { mode, open: goesOn, idleOne: latest && !goesOn && latest.closed_at === null ? latest : null, his, plan: plan(counts, CAPS[mode]), counts,
      left: sittingsLeft(goesOn ? started : { today: started.today + 1, month: started.month + 1 }) };
  }

  return {
    body, user, id: id!, group, session, text, trying, sitting, sameConversation, leftRound, today, zone, now, resuming, skipping, practice,
    extra: extra ? (answers.at(-1)!.results[0] ?? null) : null,
    given: JSON.stringify([saved, newest().body, newest().fields, text, sittingNotes(sitting?.plan)]),
  };
}

type Turn = Exclude<Awaited<ReturnType<typeof weigh>>, Response>;

/** The coach's reply to a turn that has been weighed: he is asked (ask), the turn is saved with what the page says of the
 *  reply before (save), and what it left under way is finished (finish). wanted: asked before each call of the coach's,
 *  and false once the reply has been thrown away. */
function replyTo(env: Env, turn: Turn, bridge: boolean, wanted: () => boolean = () => true) {
  const { user, body, group, session, text, trying, today, zone, resuming, skipping, practice } = turn;
  const sessionId = turn.id, id = turn.id;
  // The turn as it is saved. A reply begun ahead is saved as the check made at the end of his answer finds it.
  let at = turn;
  const began = turn.now.getTime();
  let firstWordMs: number | null = null, firstSentenceMs: number | null = null;
  // What Claude Code took to start on the local copy, which the live site doesn't have, so it is taken off both times.
  let startedMs = 0;
  const since = () => Math.max(0, Date.now() - began - startedMs);
  // request: for a call of the coach's own, not of a check beside it, the tokens in of its largest request.
  type Call = { role: UsageRole; model: string; usage: Usage; cost: number; doneMs: number; request?: number };
  const used: Call[] = [];
  const usageWrite = (u: Call) =>
    env.DB.prepare(
      `INSERT INTO usage (user_id, session_id, day, at, role, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_micros)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      user.id, sessionId, day(at.now), at.now.getTime(), thrownAway ? "ahead" : u.role, u.model,
      u.usage.input_tokens ?? 0, u.usage.output_tokens ?? 0,
      u.usage.cache_read_input_tokens ?? 0, u.usage.cache_creation_input_tokens ?? 0, u.cost,
    );
  // A turn's costs are written with it. A call that comes back later, one that makes the next coaching ready or one the
  // turn did not wait for, is written as it comes, since Cloudflare may end that work at any moment.
  let turnWritten = false, thrownAway = false;
  const lateWrites: Promise<unknown>[] = [];
  // requests: what each request of the call used, since each is priced by itself, by its size (blueprint #391, D4).
  const record = (role: "coach", model: string, usage: Usage, request?: number, requests: Usage[] = [usage]) => {
    const cost = requests.reduce((sum, one) => sum + costMicros(model, one), 0);
    const call = { role, model, usage, cost, doneMs: Date.now() - began, request };
    used.push(call);
    if (turnWritten) lateWrites.push(env.DB.batch([
      usageWrite(call),
      ...(thrownAway ? [] : [env.DB.prepare("UPDATE sessions SET cost_micros = cost_micros + ? WHERE id = ?").bind(call.cost, sessionId)]),
      ...(at.sitting && !thrownAway ? [env.DB.prepare("UPDATE sittings SET cost_micros = cost_micros + ? WHERE id = (SELECT MAX(id) FROM sittings WHERE user_id = ? AND session_id = ?)").bind(call.cost, user.id, sessionId)] : []),
    ]).catch((error) => console.error(JSON.stringify({ event: "cost not kept", user: user.id, session: sessionId, cost_usd: call.cost / 1_000_000, error: String(error).slice(0, 300) }))));
  };
  // The coach's own calls, kept apart from the small checks, which are recorded as his too.
  const coachRecord = (role: "coach", model: string, usage: Usage, each?: Usage[]) => {
    const requests = each?.length ? each : [usage];
    record(role, model, usage, Math.max(0, ...requests.map((r) => (r.input_tokens ?? 0) + (r.cache_read_input_tokens ?? 0) + (r.cache_creation_input_tokens ?? 0))), requests);
  };
  const ofTheCoach = (calls: Call[]) => {
    const his = calls.filter((u) => u.request !== undefined);
    return { coach_models: [...new Set(his.map((u) => u.model))], largest_request_tokens: his.length ? Math.max(...his.map((u) => u.request!)) : null };
  };
  const mode = session.mode ?? "training";
  // A coach who cannot be asked stops the turn here, before anything is (blueprint #391).
  const coach = coachFor(mode, bridge ? env.COACH : undefined);
  // Once a reply has been thrown away, the checks of an ending ask him for nothing more either.
  const answerCheck = mode === "practice" && !bridge ? makeAnswerCheck(env.ANTHROPIC_API_KEY, record) : undefined;
  const findAnswer: typeof answerCheck = answerCheck && ((answer, lines) => (wanted() ? answerCheck(answer, lines) : Promise.resolve([null, null])));
  const fitCheck = mode === "practice" ? makeFitCheck(env.ANTHROPIC_API_KEY, record) : undefined;
  const fits: typeof fitCheck = fitCheck && ((...asked) => (wanted() ? fitCheck(...asked) : Promise.reject(new Error("The reply was thrown away."))));
  const bridgeUrl = env.COACH_BRIDGE_URL || "http://127.0.0.1:8788";
  // The bridge asks the check itself for the ending's claim, so only the second try asks it from here (issue #522).
  const findInTry = findAnswer ?? (mode === "practice" && bridge ? makeBridgeCheck(bridgeUrl) : undefined);
  const models = bridge
    ? makeBridgeModels(bridgeUrl, id, group, coachRecord, mode, findInTry, coach, (ms) => (startedMs += ms))
    : makeModels(env.ANTHROPIC_API_KEY, group, coachRecord, mode, findAnswer, fits, wanted, coach);
  // A second try is offered only while the sitting has a turn left for it and its cost is under the practice's stop; the
  // owner has no sittings, so none of these limits (blueprint #511, C30).
  const sitting = turn.sitting;
  const canTry = () =>
    !sitting || (sitting.counts.turns < CAPS[mode].ceilingTurns && sitting.counts.costMicros + used.reduce((sum, u) => sum + u.cost, 0) < CAPS[mode].ceilingMicros);

  const ready = takePrepared(env.DB, id, session);

  // The coaching made ready once the member has taken his leave and his line has been sent (src/prepared.ts).
  const makeReady = async (begun: number) => {
    const already = used.length, at = Date.now();
    let kept: Promise<unknown> = Promise.resolve(), madeMs: number | null = null, error: string | undefined;
    const keepIt = (coaching: Prepared | null) => { kept = kept.then(() => keepPrepared(env.DB, sessionId, begun, coaching).run()); };
    try {
      await models.prepare?.(messagesFor(session), (coaching) => {
        madeMs ??= Date.now() - at;
        keepIt(coaching);
      });
    } catch (e) {
      error = String(e).slice(0, 300);
    }
    if (madeMs === null) keepIt(null);
    await kept;
    const calls = used.slice(already);
    console.log(JSON.stringify({ event: "coaching made ready", user: user.id, session: sessionId, group, made_ms: madeMs, calls: calls.map((u) => u.role + ":" + u.model), ...ofTheCoach(calls), ms: Date.now() - at, cost_usd: calls.reduce((sum, u) => sum + u.cost, 0) / 1_000_000, error }));
  };

  // The wait to keep, set once its turn is saved.
  let wait: number | undefined;
  let cardWrite: { body: string; fields: string | null } | null = null;
  let partEnded = false;
  const keep: Keep = async (save, ended, member) => {
    const newest = await readOne(cardRead(env, user.id, { group }));
    const own = await env.DB.prepare("SELECT body, fields FROM cards WHERE session_id = ?")
      .bind(sessionId)
      .first<{ body: string; fields: string | null }>();
    const first = await env.DB.prepare("SELECT MIN(created_at) AS at FROM sessions WHERE user_id = ? AND grp = ?")
      .bind(user.id, group)
      .first<{ at: number | null }>();
    const startedAt = first?.at ? dayIn(first.at, zone) : today;
    const base = newest.fields ?? freshCard(group as GroupId, startedAt);
    const merged = mergeCard(base, save.fields, save.objections, ended, member);
    const problems = checkCard(merged);
    if (!problems.length && endsAPart(base, merged)) partEnded = true;
    const card = save.card ?? own?.body ?? newest.body ?? "";
    if (!problems.length) cardWrite = { body: card, fields: JSON.stringify(merged) };
    else if (save.card) cardWrite = { body: card, fields: own?.fields ?? null };
    if (problems.length) console.warn(JSON.stringify({ event: "card fields refused", user: user.id, session: sessionId, problems: problems.slice(0, 12) }));
    return { card, fields: problems.length ? null : merged, problems, before: newest.fields };
  };

  type Outcome = { result: Awaited<ReturnType<typeof takeTurn>> | null; failure: unknown; coachingMs: number | null };
  const ask = async (say: (words: string) => void): Promise<Outcome> => {
    let result: Awaited<ReturnType<typeof takeTurn>> | null = null;
    let failure: unknown = null;
    let spoken = "", coachingMs: number | null = null;
    try {
      const speak = (words: string) => {
        if (firstWordMs === null && words.trim()) firstWordMs = since();
        spoken += words;
        if (firstSentenceMs === null && holdsWholeSentence(spoken)) firstSentenceMs = since();
        if (coachingMs === null && /<\/member>\s*Coach here\.\s/.test(spoken)) coachingMs = Date.now() - began;
        say(words);
      };
      result = trying
        ? await takeTry(session, group as GroupId, skipping ? "" : text, findInTry, speak)
        : await takeTurn(session, text, models, speak, keep, sitting?.plan, canTry, resuming ? undefined : ready);
      // With no sentence cut before it, the voice begins at the end of the reply.
      if (firstWordMs !== null) firstSentenceMs ??= since();
    } catch (error) {
      failure = error;
    }

    return { result, failure, coachingMs };
  };

  /** Saves the turn, logs it, and gives the end that the page is sent. */
  const save = async (to: Turn, { result, failure, coachingMs }: Outcome, previous: ReturnType<typeof before>) => {
    at = to;
    const { now, sitting, sameConversation } = to;
    const spent = used.reduce((sum, u) => sum + u.cost, 0);
    const roundEnded = Boolean(result?.round?.startsWith("ended"));
    // The sitting stays open for a second try just offered, and closes after the try or its skip.
    const closes = Boolean(sitting && result && (trying || (!session.second && (closesAfter(sitting.plan, { partEnded, roundEnded }) || (mode === "practice" && roundEnded)))));
    if (result && !closes) markLeave(session, Date.now(), sitting?.plan.windDown);
    const writes = used.map(usageWrite);
    turnWritten = true;
    if (result) {
      writes.push(
        env.DB.prepare(
          `INSERT INTO sessions (id, user_id, grp, state, turns, cost_micros, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6, ?6)
           ON CONFLICT(id) DO UPDATE SET state = ?4, turns = turns + 1, cost_micros = cost_micros + ?5, updated_at = ?6`,
        ).bind(id, user.id, group, JSON.stringify(session), spent, now.getTime()),
      );
      if (sitting) writes.push(...sittingWrites(env, sitting, { user: user.id, session: id, now, spent, closes }));
      const kept = cardWrite as { body: string; fields: string | null } | null;
      if (kept) {
        writes.push(
          env.DB.prepare(
            `INSERT INTO cards (session_id, user_id, grp, body, fields, saved_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(session_id) DO UPDATE SET body = ?4, fields = ?5, saved_at = ?6`,
          ).bind(id, user.id, group, kept.body, kept.fields, now.getTime()),
        );
      }
    }
    if (writes.length) await env.DB.batch(writes);
    if (result && sameConversation) wait = previous.wait;

    // An answer of the coach's own that was spoken is kept for the owner, with nothing of the trainee's. If it can't be
    // kept, the coaching has been spoken all the same, and the log says so (blueprint #511, C23).
    const own = result?.practiceEnd?.own;
    if (own) {
      try {
        await ensureOwnAnswers(env.DB);
        const names = [user.name, ...givenNames(session.lines.filter((l) => l.speaker === "trainee").map((l) => l.text))];
        await keepOwnAnswer(env.DB, day(now), group, { ...own, member_line: withoutNames(own.member_line, names) }).run();
      } catch (error) {
        console.error(JSON.stringify({ event: "own answer not kept", user: user.id, session: id, group, error: String(error).slice(0, 300) }));
      }
    }

    const length = result ? lengthOf(result.reply) : undefined;
    console.log(JSON.stringify({
      event: result ? "turn" : "turn failed",
      user: user.id,
      session: id,
      group,
      mode,
      in_round: result ? session.roundStart !== null : undefined,
      words: length?.words,
      sentences: length?.sentences,
      round: result?.round,
      drill: session.drill ?? undefined,
      card_saved: result?.kept ? (result.kept.problems.length ? "fields refused" : "saved") : undefined,
      cut_off: result?.cutOff,
      calls: used.map((u) => u.role + ":" + u.model),
      ...ofTheCoach(used),
      first_word_ms: firstWordMs,
      first_sentence_ms: firstSentenceMs,
      coaching_ms: result?.practiceEnd ? coachingMs : undefined,
      previous_wait_ms: previous.wait,
      previous_voice: previous.voice,
      previous_voice_why: previous.why,
      previous_voice_chip: previous.chip,
      call_done_ms: used.map((u) => u.doneMs),
      ms: Date.now() - began,
      cost_usd: spent / 1_000_000,
      error: failure instanceof Error ? failure.name + ": " + failure.message.slice(0, 300) : undefined,
    }));

    if (!result) {
      const why = whyDown(failure);
      await keepTrouble(env.DB, why, failure, Date.now());
      return downAnswer(why);
    }
    return {
      status: 200,
      session_id: id,
      reply: result.reply,
      in_round: session.roundStart !== null,
      round: result.round,
      drill: session.drill ?? null,
      cost_usd: spent / 1_000_000,
      card_saved: Boolean(cardWrite),
      sitting_closed: closes,
      sittings_left: sitting?.left ?? null,
      ...(session.second ? { second_try: { finish: tryFinish(group as GroupId, session.second) } } : {}),
      ...(result.practiceEnd
        ? { practice_end: { worked: result.practiceEnd.worked, try_saying: result.practiceEnd.try_saying,
            next: nextPractice(group as GroupId, result.practiceEnd.next_topic, result.practiceEnd.next_member) } }
        : {}),
    };
  };

  // What the turn left under way, once its answer is on its way.
  const finish = async () => {
      // Kept in a step of its own, with his answer on its way: nothing here waits for it until all else is under way.
      const waitKept = wait === undefined ? undefined : keepWait(env.DB, liveVersion(env), mode, wait).catch((error) =>
        console.error(JSON.stringify({ event: "wait not kept", user: user.id, session: id, error: String(error).slice(0, 300) })));
      // Apart from his turn, which it must not undo. It is noted as made only once it is, so a later turn tries again.
      const indexMade = indexed.has(env.DB) ? undefined : env.DB.prepare(SESSIONS_INDEX).run().then(() => indexed.add(env.DB)).catch((error) =>
        console.error(JSON.stringify({ event: "index not made", error: String(error).slice(0, 300) })));
      if (session.preparing !== undefined) await makeReady(session.preparing).catch((error) =>
        console.error(JSON.stringify({ event: "coaching not made ready", user: user.id, session: id, error: String(error).slice(0, 300) })));
      if (practice && session.roundStart !== null) await models.warm?.().catch((error) =>
        console.error(JSON.stringify({ event: "coach not warmed", user: user.id, session: id, error: String(error).slice(0, 300) })));
      await models.settled?.();
      await Promise.all(lateWrites);
      await waitKept;
      await indexMade;
  };

  // A reply that is not used: only what it cost is kept, and nothing of his.
  const discard = async () => {
    turnWritten = thrownAway = true;
    if (used.length) await env.DB.batch(used.map(usageWrite));
    console.log(JSON.stringify({ event: "reply thrown away", user: user.id, session: id, calls: used.map((u) => u.role + ":" + u.model), cost_usd: used.reduce((sum, u) => sum + u.cost, 0) / 1_000_000 }));
    await models.settled?.();
    await Promise.all(lateWrites);
  };

  return { ask, save, finish, discard };
}

async function turn(request: Request, env: Env, user: User, ctx: ExecutionContext): Promise<Response> {
  const body = (await request.json().catch(() => null)) as TurnBody;
  const weighed = await weigh(request, env, user, body);
  if (weighed instanceof Response) return weighed;
  const { id, session } = weighed;
  let reply: ReturnType<typeof replyTo>;
  try {
    reply = replyTo(env, weighed, onSubscription(env, request));
  } catch (error) {
    console.error(JSON.stringify({ event: "turn failed", user: user.id, session: id, error: String(error).slice(0, 300) }));
    await keepTrouble(env.DB, "site", error, Date.now());
    const down = downAnswer("site");
    // On the owner's own copy he is told the reason; anyone else is shown the one notice.
    return json(onSubscription(env, request) ? { ...down, error: String(error) } : down, down.status);
  }

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const send = (body: unknown) => writer.write(event(body)).catch(() => {});

  // The page drops a round it still shows when the answer comes from another session than the one it asked with.
  if (body?.session_id && id !== body.session_id) void send({ moved: true });

  const work = reply.ask((words) => void send({ say: words }))
    .then((outcome) => reply.save(weighed, outcome, before(body)))
    .catch((error) => {
      console.error(JSON.stringify({ event: "turn failed", user: user.id, session: id, error: String(error).slice(0, 300) }));
      return downAnswer("site");
    })
    .then(async (end) => {
      await send({ end });
      await writer.close().catch(() => {});
      await reply.finish();
    });
  ctx.waitUntil(work);

  return new Response(readable, {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store" },
  });
}

// Listening is billed by the minute, so it stops with the sitting.
async function sittingClosed(env: Env, user: User, session: string): Promise<boolean> {
  if (user.owner || !session) return false;
  await ensureSittings(env.DB);
  const latest = await latestSitting(env.DB, user.id, session);
  return latest !== null && latest.closed_at !== null;
}

async function listen(request: Request, env: Env, user: User): Promise<Response> {
  const asked = (request.headers.get("x-session") ?? "").slice(0, 64);
  const stands = await standing(env, user, asked);
  if (stands.paused) return json({ error: "Training is paused for now.", reason: "paused" }, 503);
  const now = new Date();
  const verdict = check(limitsFromEnv(env as Record<string, string | undefined>), await spendSoFar(env, user.id, now), daysLeftInMonth(now), user.owner);
  if (!verdict.ok) return json({ error: verdict.message, reason: verdict.reason }, 429);

  const session = goesOnIn(stands, asked);
  if (await sittingClosed(env, user, session)) return json({ error: SITTING_DONE, reason: "sitting-closed" }, 409);

  const pcm = new Uint8Array(await request.arrayBuffer());
  if (pcm.length > LONGEST_BYTES) return json({ error: "That was too long to hear in one piece." }, 413);
  if (pcm.length < SHORTEST_BYTES || pcm.length % 2) return json({ text: "", complete: false });

  const began = Date.now();
  let heard;
  try {
    heard = await hear(env.AI, pcm);
  } catch (error) {
    console.error(JSON.stringify({ event: "hearing failed", user: user.id, error: String(error).slice(0, 300) }));
    if (usedUpToday(String(error))) return json(HEARING_DAY, 429);
    return json({ error: "The coach couldn't hear you just then.", reason: "unheard" }, 502);
  }
  const cost = hearCostMicros(heard.seconds);
  await env.DB.prepare(
    "INSERT INTO usage (user_id, session_id, day, at, role, model, cost_micros) VALUES (?, ?, ?, ?, 'listen', ?, ?)",
  ).bind(user.id, session, day(now), now.getTime(), HEAR_MODEL, cost).run();
  if (!user.owner && session) await listened(env.DB, user.id, session, heard.seconds * 1000, cost).run();
  console.log(JSON.stringify({
    event: "heard",
    user: user.id,
    session,
    seconds: Math.round(heard.seconds * 10) / 10,
    words: heard.text ? heard.text.split(/\s+/).length : 0,
    complete: heard.complete,
    probability: heard.probability === null ? null : Math.round(heard.probability * 100) / 100,
    ms: Date.now() - began,
    hear_ms: heard.hearMs,
    turn_ms: heard.turnMs,
    cost_usd: cost / 1_000_000,
  }));
  return json({ text: heard.text, complete: heard.complete });
}

const hearing = (env: Env) => (env.HEARING === "flux" ? "flux" : "whisper");

/** How long a page has, from the first words of a held reply, to say that it has them. */
const TOOK_WITHIN_MS = 15_000;

// A reply begun before the hearing is sure that he has finished (blueprint #554, D2), for one answer of his.
function replyAhead(request: Request, env: Env, ctx: ExecutionContext, user: User, hello: Hello): Ahead | undefined {
  const asked = hello.session_id.slice(0, 64);
  const level = aheadLevel(env.ASK_AHEAD, asked.startsWith(PRACTICE_ID) ? "practice" : "training");
  // Not for the first words of a conversation, nor for a page that can't take a reply, nor on the owner's local copy.
  if (level === null || hello.ahead !== true || !asked || onSubscription(env, request) || noKey(env, request)) return undefined;
  const bodyOf = (words: string): TurnBody => ({ session_id: asked, text: words.slice(0, MAX_MESSAGE).trim(), tz: hello.tz });
  // His sign-in is read again in the same trip as all else.
  const signedIn = async () => {
    if (user.owner) return undefined;
    return env.DB.prepare("SELECT id FROM users WHERE code_hash = ? AND active = 1").bind(await hashCode(hello.token.slice(0, 201)));
  };
  const weighFor = async (words: string) => {
    const turn = await weigh(request, env, user, bodyOf(words), await signedIn());
    if (turn instanceof Response || (!user.owner && !turn.extra)) return null;
    // A second try is no turn of the coach's, and words that would start a new sitting are answered as ever.
    return turn.trying || !turn.sameConversation ? null : turn;
  };
  return { level, begin: (words) => holdReplyFor(env, ctx, words, weighFor, (w) => bodyOf(w)!.text!) };
}

function holdReplyFor(env: Env, ctx: ExecutionContext, words: string, weighFor: (words: string) => Promise<Turn | null>,
  textOf: (words: string) => string): Held {
  let dropped = false, coachAsked = false, failed = false;
  let turn: Turn | null = null;
  const said: string[] = [];
  let out: (text: string) => void = (text) => void said.push(text);
  const begun = (async () => {
    turn = await weighFor(words);
    if (!turn || dropped) return null;
    const reply = replyTo(env, turn, false, () => {
      if (dropped) return false;
      coachAsked = true;
      return true;
    });
    return { reply, outcome: await reply.ask((text) => out(text)) };
  })().then(
    (held) => { if (!held?.outcome.result) failed = true; return held; },
    (error) => {
      console.error(JSON.stringify({ event: "reply ahead failed", error: String(error).slice(0, 300) }));
      failed = true;
      return null;
    },
  );
  ctx.waitUntil(begun);

  // Whether the same checks still let him go on, in the same session and sitting, and all the coach was given stands.
  const stands = async (held: Turn) => {
    const now = await weighFor(words).catch(() => null);
    return now && now.id === held.id && now.sitting?.open?.id === held.sitting?.open?.id && now.given === held.given ? now : null;
  };
  // Thrown away while the coach still speaks, it runs on to its end, so that its cost is known.
  const drop = () => {
    if (dropped) return;
    dropped = true;
    ctx.waitUntil(begun.then((held) => held?.reply.discard()).catch((error) =>
      console.error(JSON.stringify({ event: "cost not kept", error: String(error).slice(0, 300) }))));
  };
  // The page's word that it has the reply, or null where it will not come.
  let word: (said: TurnBody) => void = () => {};
  const theWord = new Promise<TurnBody>((r) => (word = r));
  const take = async (final: string, heard: () => object, page: Page) => {
    const now = await stands(turn!);
    if (!now) {
      page.say(heard());
      page.close();
      return drop();
    }
    page.say({ ...heard(), reply: true });
    if (now.id !== now.body!.session_id) page.say({ moved: true });
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const send = (say: string) => {
      page.say({ say });
      if (say.trim()) waiting ??= setTimeout(() => word(null), TOOK_WITHIN_MS);
    };
    said.splice(0).forEach(send);
    out = send;
    // A coach who fails before his first word leaves the reply without any, and the page asks as ever.
    const previous = await Promise.race([theWord, begun.then((held) => (waiting || held?.outcome.result ? theWord : null))]);
    clearTimeout(waiting);
    const held = previous && (await begun);
    if (!held) {
      page.close();
      return drop();
    }
    // The turn is saved with the words he said, not with those the reply was begun on.
    const begunOn = textOf(words);
    const line = [...turn!.session.lines].reverse().find((l) => l.speaker === "trainee" && l.text.startsWith(begunOn));
    if (line) line.text = textOf(final) + line.text.slice(begunOn.length);
    const end = await held.reply.save(now, held.outcome, before(previous)).catch((error) => {
      console.error(JSON.stringify({ event: "turn failed", session: now.id, error: String(error).slice(0, 300) }));
      return downAnswer("site");
    });
    page.say({ end });
    page.close();
    await held.reply.finish();
  };
  return {
    ready: () => coachAsked && !failed,
    failed: () => failed,
    take: (final, heard, page) => ctx.waitUntil(take(final, heard, page).catch((error) => {
      console.error(JSON.stringify({ event: "reply ahead failed", error: String(error).slice(0, 300) }));
      page.close();
      drop();
    })),
    took: (message) => word(message as TurnBody),
    gone: () => word(null),
    drop,
  };
}

async function openStream(hello: Hello, request: Request, env: Env, ctx: ExecutionContext): Promise<Opened> {
  const user = await whoHolds(hello.token.slice(0, 201), env);
  if (!user) {
    if (hello.token) await refused(request, env);
    return { refused: { reason: "signed-out", error: "Sign in first." } };
  }
  const asked = hello.session_id.slice(0, 64);
  const stands = await standing(env, user, asked);
  if (stands.paused) return { refused: { reason: "paused", error: "Training is paused for now." } };
  const now = new Date();
  const verdict = check(limitsFromEnv(env as Record<string, string | undefined>), await spendSoFar(env, user.id, now), daysLeftInMonth(now), user.owner);
  if (!verdict.ok) return { refused: { reason: verdict.reason, error: verdict.message } };
  const session = goesOnIn(stands, asked);
  if (await sittingClosed(env, user, session)) return { refused: { reason: "sitting-closed", error: SITTING_DONE } };

  const began = Date.now();
  let res: Response;
  try {
    const hearingSettings = {
      encoding: "linear16",
      sample_rate: String(STREAM_RATE),
      eot_threshold: String(END_OF_TURN_CONFIDENCE),
      eot_timeout_ms: String(END_OF_TURN_TIMEOUT_MS),
      keyterm: [...KEY_TERMS],
    };
    res = (await env.AI.run(STREAM_MODEL, hearingSettings, { websocket: true })) as Response;
  } catch (error) {
    if (usedUpToday(String(error))) return { refused: HEARING_DAY };
    throw error;
  }
  const upstream = res.webSocket;
  if (!upstream) {
    const said = await res.text().catch(() => "");
    if (usedUpToday(said)) return { refused: HEARING_DAY };
    throw new Error(`The speech model gave no socket (${res.status}).`);
  }
  upstream.accept();
  const connectMs = Date.now() - began;
  return {
    ahead: replyAhead(request, env, ctx, user, hello),
    upstream: upstream as unknown as Socket,
    spent: async ({ bytes, decidedMs, sooner }: Ending) => {
      // In a step of its own, which nothing waits for.
      if (sooner)
        ctx.waitUntil(keepSooner(env.DB, liveVersion(env), sooner).catch((error) => {
          console.error(JSON.stringify({ event: "early start not kept", error: String(error).slice(0, 300) }));
        }));
      const cost = streamCostMicros(bytes);
      const at = new Date();
      const usage = env.DB.prepare(
        "INSERT INTO usage (user_id, session_id, day, at, role, model, cost_micros) VALUES (?, ?, ?, ?, 'listen', ?, ?)",
      ).bind(user.id, session, day(at), at.getTime(), STREAM_MODEL, cost);
      const seconds = bytes / (STREAM_RATE * 2);
      const write = user.owner || !session ? usage.run() : env.DB.batch([usage, listened(env.DB, user.id, session, seconds * 1000, cost)]);
      ctx.waitUntil(write);
      await write;
      console.log(JSON.stringify({
        event: "streamed", user: user.id, session, seconds: Math.round(seconds * 10) / 10,
        connect_ms: connectMs, decided_ms: decidedMs, cost_usd: cost / 1_000_000,
      }));
    },
  };
}

function listenStreamed(request: Request, env: Env, ctx: ExecutionContext): Response {
  if (hearing(env) !== "flux") return json({ error: "Not found." }, 404);
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return json({ error: "Listening needs a WebSocket." }, 426);
  const [page, worker] = Object.values(new WebSocketPair());
  relay(worker as unknown as Socket, (hello) => openStream(hello, request, env, ctx));
  worker.accept();
  return new Response(null, { status: 101, webSocket: page });
}

async function status(env: Env, user: User): Promise<Response> {
  const now = new Date();
  const limits = limitsFromEnv(env as Record<string, string | undefined>);
  const spend = await spendSoFar(env, user.id, now);
  const dollars = (micros: number) => Math.round(micros / 10_000) / 100;
  if (!user.owner) await ensureSittings(env.DB);
  return json({
    name: user.name,
    sittings_left: user.owner ? null : sittingsLeft(await sittingsStarted(env.DB, user.id, now)),
    sittings_a_day: SITTINGS_A_DAY,
    owner: user.owner,
    hearing: hearing(env),
    allowance: !user.owner,
    paused: await killed(env),
    ...(user.owner ? { coach_trouble: await troubleNow(env.DB) } : {}),
    spent_usd: { you_today: dollars(spend.userDay), you_month: dollars(spend.userMonth), site_today: dollars(spend.siteDay), site_month: dollars(spend.siteMonth) },
    limits_usd: {
      you_today: dollars(limits.userDaily),
      you_month: dollars(limits.userMonthly),
      site_today: dollars(siteDailyAllowance(limits, spend.siteMonth, daysLeftInMonth(now))),
      site_month: dollars(limits.siteMonthly),
    },
    keep_conversations_days: keepDays(env),
    groups: Object.fromEntries(Object.entries(GROUPS).map(([id, g]) => [id, g.name])),
    practice_topics: Object.fromEntries(Object.entries(PRACTICE_TOPICS).map(([g, list]) => [g, list.map(({ id, name }) => ({ id, name }))])),
  });
}

async function listUsers(env: Env): Promise<Response> {
  const now = new Date();
  const today = day(now);
  const spend = await env.DB.prepare(
    `SELECT user_id,
            COALESCE(SUM(CASE WHEN day = ?1 THEN cost_micros END), 0) AS today,
            COALESCE(SUM(cost_micros), 0) AS month,
            COUNT(DISTINCT session_id) AS sessions,
            MAX(at) AS last_at
     FROM usage WHERE day >= ?2 GROUP BY user_id`,
  )
    .bind(today, today.slice(0, 8) + "01")
    .all<{ user_id: string; today: number; month: number; sessions: number; last_at: number }>();
  const by = new Map(spend.results.map((r) => [r.user_id, r]));
  const users = await env.DB.prepare(
    "SELECT u.id, u.name, u.active, u.created_at, c.sealed FROM users u LEFT JOIN invite_codes c ON c.user_id = u.id ORDER BY u.created_at",
  ).all<{ id: string; name: string; active: number; created_at: number; sealed: string | null }>();
  const codes = new Map<string, string | null>();
  for (const u of users.results) codes.set(u.id, u.sealed ? await openCode(u.sealed, env.OWNER_TOKEN ?? "") : null);
  const dollars = (micros: number) => Math.round(micros / 10_000) / 100;
  const row = (id: string, name: string, active: boolean) => ({
    id,
    name,
    active,
    today_usd: dollars(by.get(id)?.today ?? 0),
    month_usd: dollars(by.get(id)?.month ?? 0),
    sessions_this_month: by.get(id)?.sessions ?? 0,
    last_active: by.get(id)?.last_at ?? null,
    code: codes.get(id) ?? null,
  });
  return json({ users: [row(OWNER, "Owner (you)", true), ...users.results.map((u) => row(u.id, u.name, u.active === 1))] });
}

async function invite(request: Request, env: Env): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { name?: string } | null;
  const name = (body?.name ?? "").trim().slice(0, 80);
  if (!name) return json({ error: "Give the person a name, so you can tell the invites apart." }, 400);
  const code = generateCode();
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users (id, name, code_hash, active, created_at) VALUES (?, ?, ?, 1, ?)").bind(id, name, await hashCode(code), Date.now()),
    env.DB.prepare("INSERT INTO invite_codes (user_id, sealed) VALUES (?, ?)").bind(id, await sealCode(code, env.OWNER_TOKEN ?? "")),
  ]);
  return json({ id, name, code });
}

async function setActive(request: Request, env: Env): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { id?: string; active?: boolean } | null;
  if (!body?.id) return json({ error: "Which invite?" }, 400);
  const done = await env.DB.prepare("UPDATE users SET active = ? WHERE id = ?").bind(body.active ? 1 : 0, body.id).run();
  if (!done.meta.changes) return json({ error: "That invite was not found." }, 404);
  return json({ id: body.id, active: Boolean(body.active) });
}

async function listSessions(env: Env, url: URL): Promise<Response> {
  const user = url.searchParams.get("user") ?? "";
  const rows = await env.DB.prepare(
    `SELECT s.id, s.grp, s.turns, s.cost_micros, COALESCE(h.micros, 0) AS hearing_micros, COALESCE(a.micros, 0) AS ahead_micros, s.created_at, s.updated_at, c.body AS card
     FROM sessions s
     LEFT JOIN cards c ON c.session_id = s.id
     LEFT JOIN (SELECT session_id, SUM(cost_micros) AS micros FROM usage WHERE user_id = ?1 AND role = 'listen' GROUP BY session_id) h
       ON h.session_id = s.id
     LEFT JOIN (SELECT session_id, SUM(cost_micros) AS micros FROM usage WHERE user_id = ?1 AND role = 'ahead' GROUP BY session_id) a
       ON a.session_id = s.id
     WHERE s.user_id = ?1 ORDER BY s.updated_at DESC LIMIT 500`,
  )
    .bind(user)
    .all<{ id: string; grp: string; turns: number; cost_micros: number; hearing_micros: number; ahead_micros: number; created_at: number; updated_at: number; card: string | null }>();
  const dollars = (micros: number) => Math.round(micros / 10_000) / 100;
  return json({
    sessions: rows.results.map((r) => ({
      id: r.id,
      group: GROUPS[r.grp]?.name ?? r.grp,
      turns: r.turns,
      cost_usd: dollars(r.cost_micros + r.hearing_micros + r.ahead_micros),
      hearing_usd: dollars(r.hearing_micros),
      started: r.created_at,
      last: r.updated_at,
      card: r.card,
    })),
  });
}

async function readSession(env: Env, url: URL): Promise<Response> {
  const row = await env.DB.prepare("SELECT state FROM sessions WHERE id = ?")
    .bind(url.searchParams.get("id") ?? "")
    .first<{ state: string }>();
  if (!row) return json({ error: "That session was not found." }, 404);
  if (!row.state) return json({ lines: [], removed: true });
  const state = JSON.parse(row.state) as Session;
  const lines = state.lines.map((l) => ({ speaker: l.speaker, text: l.text.replace(/\s*\[Site note, not said by the trainee:[\s\S]*\]$/, "") }));
  return json({ lines });
}

// The days an unused conversation is kept, or null to keep it for good: KEEP_CONVERSATIONS_DAYS in
// wrangler.jsonc, where anything but a number above zero means for good.
const keepDays = (env: Env): number | null => {
  const days = Number(env.KEEP_CONVERSATIONS_DAYS);
  return Number.isFinite(days) && days > 0 ? days : null;
};

async function removeOldConversations(env: Env, now: number): Promise<number> {
  const days = keepDays(env);
  if (days === null) return 0;
  const done = await env.DB.prepare("UPDATE sessions SET state = '' WHERE state != '' AND updated_at < ?")
    .bind(now - days * 86_400_000)
    .run();
  return done.meta.changes ?? 0;
}

// Figures that can't be read leave the rest of the answer as it is.
const unread = (event: string) => (error: unknown) => {
  console.error(JSON.stringify({ event, error: String(error).slice(0, 300) }));
  return null;
};

// What an earlier start of the coach would save and waste, without the number of answers, for the release's check.
const soonerToTell = (db: D1Database, version: string) =>
  onceAMinute(db, "sooner-figures", version, () => soonerFigures(db, version));

/** How long the release's check waits for those figures, both together. */
const FIGURES_WAIT_MS = 3000;

// The release's check, with how long trainees waited and how much sooner the coach could be started.
async function coachChecked(request: Request, env: Env): Promise<Response> {
  const answer = noKey(env, request) ? { ok: false, why: "key" } : await coachCheck(env.DB, env.ANTHROPIC_API_KEY, liveVersion(env));
  // A read that hangs is left behind, since a release that gets no answer about the coach is undone.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => (timer = setTimeout(done, FIGURES_WAIT_MS, null)));
  const [waits, sooner] = await Promise.all([
    Promise.race([timesToTell(env.DB, liveVersion(env)).catch(unread("wait times not read")), late]),
    Promise.race([soonerToTell(env.DB, liveVersion(env)).catch(unread("early starts not read")), late]),
  ]);
  clearTimeout(timer);
  return json({ ...answer, ...(waits && { waits }), ...(sooner && { sooner }) });
}

async function nameHashesFor(request: Request, env: Env): Promise<Response> {
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const token = env.NAMES_TOKEN ?? "";
  if (token.length < 32 || !given || given.length > 200 || !same(given, token)) {
    if (given && (await refused(request, env)))
      return json({ error: "Too many wrong codes from here. Wait ten minutes and try again." }, 429);
    return json({ error: "Sign in first." }, 401);
  }
  if (request.method !== "GET") return json({ error: "Not found." }, 404);
  const users = await env.DB.prepare("SELECT name FROM users").all<{ name: string }>();
  return json(await nameHashes(users.results.map((u) => u.name)));
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
    // A browser can't put a header on a WebSocket, so the page says who it is in the socket's first message.
    if (pathname === "/api/listen-stream") return listenStreamed(request, env, ctx);
    if (pathname === "/api/name-hashes") return nameHashesFor(request, env);
    // The release asks this after a deploy, with no sign-in: the site's secrets never enter GitHub (measure/PLAN.md, 7).
    if (pathname === "/api/coach-check" && request.method === "POST" && !onSubscription(env, request))
      return coachChecked(request, env);
    const user = await whoIs(request, env);
    if (!user) {
      if (request.headers.get("authorization") && (await refused(request, env)))
        return json({ error: "Too many wrong codes from here. Wait ten minutes and try again." }, 429);
      return json({ error: "Sign in first." }, 401);
    }

    if (pathname === "/api/signin" && request.method === "POST") return signIn(request, env, user);

    if (pathname === "/api/turn" && request.method === "POST") return turn(request, env, user, ctx);
    if (pathname === "/api/listen" && request.method === "POST") return listen(request, env, user);
    if (pathname === "/api/status" && request.method === "GET") return status(env, user);
    if (pathname === "/api/session" && request.method === "GET") return sessionStands(env, user, new URL(request.url));
    if (pathname === "/api/cards" && request.method === "GET") return listCards(env, user);
    if (pathname.startsWith("/api/cards/") && request.method === "DELETE") return resetGroup(env, user, pathname.slice("/api/cards/".length));

    if (pathname.startsWith("/api/admin/")) {
      if (!user.owner) return json({ error: "Only the owner can do that." }, 403);
      if (pathname === "/api/admin/users" && request.method === "GET") return listUsers(env);
      if (pathname === "/api/admin/users" && request.method === "POST") return invite(request, env);
      if (pathname === "/api/admin/users/active" && request.method === "POST") return setActive(request, env);
      if (pathname === "/api/admin/signins" && request.method === "GET") return listSignins(env);
      if (pathname === "/api/admin/own-answers" && request.method === "GET") return json({ answers: await newestOwnAnswers(env.DB) });
      if (pathname === "/api/admin/sessions" && request.method === "GET") return listSessions(env, new URL(request.url));
      if (pathname === "/api/admin/session" && request.method === "GET") return readSession(env, new URL(request.url));
      if (pathname === "/api/admin/pause" && request.method === "POST") {
        const body = (await request.json().catch(() => null)) as { paused?: boolean } | null;
        await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('kill', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1")
          .bind(body?.paused ? "1" : "0")
          .run();
        return json({ paused: Boolean(body?.paused) });
      }
    }
    return json({ error: "Not found." }, 404);
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    const removed = await removeOldConversations(env, Date.now());
    console.log(JSON.stringify({ event: "old conversations removed", sessions: removed, kept_days: keepDays(env) }));
  },
} satisfies ExportedHandler<Env>;
