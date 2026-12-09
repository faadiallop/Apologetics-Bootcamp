// The website's server. Every request for a model passes through here, where the
// key is held, the caller is checked, and the budget is checked before anything is spent.

import Anthropic from "@anthropic-ai/sdk";
import { makeBridgeModels, makeModels } from "./anthropic";
import { generateCode, hashCode, openCode, sealCode, same } from "./auth";
import { GROUP_IDS, checkCard, dayIn, freshCard, mergeCard, zoneOf } from "./card";
import type { GroupId } from "./card";
import { newSession, resumeTurn, sameDrillTurn, takeTurn } from "./engine";
import type { Keep, Session } from "./engine";
import { lengthOf } from "./length";
import { GROUPS } from "./materials";
import { nameHashes } from "./names";
import { HEARING_DAY, STREAM_HEARING, STREAM_MODEL, STREAM_RATE, relay, usedUpToday } from "./stream";
import type { Ending, Hello, Opened, Socket } from "./stream";
import { HEAR_MODEL, LONGEST_BYTES, SHORTEST_BYTES, hear } from "./listen";
import type { SpeechModels } from "./listen";
import { costMicros, hearCostMicros, streamCostMicros } from "./pricing";
import type { Usage } from "./pricing";
import { check, daysLeftInMonth, limitsFromEnv, nearing, siteDailyAllowance } from "./quota";
import type { Spend } from "./quota";

export interface Env {
  DB: D1Database;
  /** Workers AI, for the models that hear the trainee (listen.ts). */
  AI: SpeechModels;
  ANTHROPIC_API_KEY: string;
  /** The owner's own sign-in. Everyone else signs in with an invite code (see auth.ts). */
  OWNER_TOKEN: string;
  /** Opens GET /api/name-hashes and nothing else: the privacy check's own token. Unset, that address is shut. */
  NAMES_TOKEN?: string;
  /** How the site hears the trainee: "whisper" (the default) or "flux", streamed. See wrangler.jsonc. */
  HEARING?: string;
  /**
   * "claude-code" has the coach answer through Claude Code on the owner's own subscription, by way of
   * a bridge on his machine (COACH_BRIDGE_URL, http://127.0.0.1:8788 unless set). Obeyed only when the
   * site is reached at a local address, so it can never take effect on the live site. See local/README.md.
   */
  COACH_ENGINE?: string;
  COACH_BRIDGE_URL?: string;
  [limit: string]: unknown;
}

const MAX_MESSAGE = 1500;

/** Said when the site has no key for the coach, at sign-in and at a turn, so no one signs in to a coach that cannot answer. */
const NO_KEY = "The site isn't set up yet: it has no key for the coach. Tell the person who runs it.";
/** Whether the coach runs through Claude Code on this machine, not the API (Env.COACH_ENGINE). */
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
const onSubscription = (env: Env, request: Request) =>
  env.COACH_ENGINE === "claude-code" && LOCAL_HOSTS.has(new URL(request.url).hostname);
const noKey = (env: Env, request: Request) => !onSubscription(env, request) && !(env.ANTHROPIC_API_KEY ?? "").trim();
const OWNER = "owner";

interface User {
  id: string;
  name: string;
  owner: boolean;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });

/** Who is asking: the owner, an invited trainee whose invite still stands, or no one. */
async function whoIs(request: Request, env: Env): Promise<User | null> {
  return whoHolds((request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim(), env);
}

/** Who holds this code: the owner, an invited trainee whose invite still stands, or no one. */
async function whoHolds(given: string, env: Env): Promise<User | null> {
  if (!given || given.length > 200) return null;
  if (same(given, env.OWNER_TOKEN ?? "")) return { id: OWNER, name: "Owner", owner: true };
  const row = await env.DB.prepare("SELECT id, name FROM users WHERE code_hash = ? AND active = 1")
    .bind(await hashCode(given))
    .first<{ id: string; name: string }>();
  return row ? { id: row.id, name: row.name, owner: false } : null;
}

/** Where a request came from, as a short tag that can't be turned back into an address. */
async function placeOf(request: Request, env: Env): Promise<{ country: string; tag: string }> {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const tag = (await hashCode(ip + "|" + (env.OWNER_TOKEN ?? ""))).slice(0, 10);
  const country = (request as Request & { cf?: { country?: string } }).cf?.country ?? "";
  return { country, tag };
}

const TRIES = 20;
const TRIES_WINDOW = 10 * 60_000;

/** Write down a refused code. Returns true when this place has guessed too often to be let try again yet. */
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

const day = (d: Date) => d.toISOString().slice(0, 10);

async function killed(env: Env): Promise<boolean> {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'kill'").first<{ value: string }>();
  return row?.value === "1";
}

/** What has been spent this month. The site's totals leave out the owner, who pays his own way (see quota.check). */
async function spendSoFar(env: Env, user: string, now: Date): Promise<Spend> {
  const today = day(now);
  const totals = await env.DB.prepare(
    `SELECT
       COALESCE(SUM(CASE WHEN user_id = ?1 AND day = ?2 THEN cost_micros END), 0) AS userDay,
       COALESCE(SUM(CASE WHEN user_id = ?1 THEN cost_micros END), 0) AS userMonth,
       COALESCE(SUM(CASE WHEN day = ?2 AND user_id != ?5 THEN cost_micros END), 0) AS siteDay,
       COALESCE(SUM(CASE WHEN user_id != ?5 THEN cost_micros END), 0) AS siteMonth,
       COUNT(DISTINCT CASE WHEN user_id = ?1 AND role = 'coach' AND at > ?4 THEN at END) AS turnsLastMinute
     FROM usage WHERE day >= ?3`,
  )
    .bind(user, today, today.slice(0, 8) + "01", now.getTime() - 60_000, OWNER)
    .first<Spend>();
  return {
    userDay: totals?.userDay ?? 0,
    userMonth: totals?.userMonth ?? 0,
    siteDay: totals?.siteDay ?? 0,
    siteMonth: totals?.siteMonth ?? 0,
    turnsLastMinute: totals?.turnsLastMinute ?? 0,
  };
}

/** Fields as kept in the database: a card's JSON, or nothing when it can't be read. */
const parsed = (text: string | null | undefined): Record<string, unknown> | null => {
  if (!text) return null;
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/** His newest card for a group: its words, and the newest fields kept for that group (they may come from an earlier card). */
async function newestCard(env: Env, user: string, group: string): Promise<{ body: string | null; fields: Record<string, unknown> | null }> {
  const body = await env.DB.prepare("SELECT body FROM cards WHERE user_id = ? AND grp = ? ORDER BY saved_at DESC LIMIT 1")
    .bind(user, group)
    .first<{ body: string }>();
  const withFields = await env.DB.prepare(
    "SELECT fields FROM cards WHERE user_id = ? AND grp = ? AND fields IS NOT NULL ORDER BY saved_at DESC LIMIT 1",
  )
    .bind(user, group)
    .first<{ fields: string }>();
  return { body: body?.body ?? null, fields: parsed(withFields?.fields) };
}

/**
 * His progress in every group, for the page: each group's newest valid fields, when its newest card was
 * saved, and when he last trained in it. Never the written card.
 */
async function listCards(env: Env, user: User): Promise<Response> {
  const cards = await env.DB.prepare("SELECT grp, fields, saved_at FROM cards WHERE user_id = ? ORDER BY saved_at DESC")
    .bind(user.id)
    .all<{ grp: string; fields: string | null; saved_at: number }>();
  const turns = await env.DB.prepare("SELECT grp, MAX(updated_at) AS last FROM sessions WHERE user_id = ? GROUP BY grp")
    .bind(user.id)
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
    groups[g] = { fields, saved_at: rows[0]?.saved_at ?? null, last_turn_at: last };
  }
  return json({ groups });
}

/**
 * Start a group again, at his own asking: his cards for it are removed, and his sessions in it with what
 * was said in them, so the site knows him there as one who never trained. Both go or neither. What those
 * sessions cost stays in `usage`, so no allowance comes back. His other groups, and other people's
 * progress, are not touched. Asked twice, it does nothing the second time.
 */
async function resetGroup(env: Env, user: User, group: string): Promise<Response> {
  if (!(GROUP_IDS as readonly string[]).includes(group)) return json({ error: "That group was not found." }, 404);
  const [cards, sessions] = await env.DB.batch([
    env.DB.prepare("DELETE FROM cards WHERE user_id = ? AND grp = ?").bind(user.id, group),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND grp = ?").bind(user.id, group),
  ]);
  console.log(JSON.stringify({ event: "progress reset", user: user.id, group, cards: cards?.meta.changes ?? 0, sessions: sessions?.meta.changes ?? 0 }));
  return new Response(null, { status: 204 });
}

/** The share of his allowance left, the smaller of the day's and the month's, from 0 to 1. */
function allowanceLeft(limits: ReturnType<typeof limitsFromEnv>, spend: Spend): number {
  const left = (used: number, of: number) => (of > 0 ? Math.max(0, 1 - used / of) : 1);
  return Math.round(Math.min(left(spend.userDay, limits.userDaily), left(spend.userMonth, limits.userMonthly)) * 1000) / 1000;
}

/** One event of a streamed turn, as a server-sent event. */
const event = (body: unknown) => new TextEncoder().encode(`data: ${JSON.stringify(body)}\n\n`);

/**
 * A turn is answered as a stream of events. Each `say` event carries the next words of the reply as
 * they are written, so the page can speak the first sentence while the rest is on its way. One `end`
 * event closes it, with what a turn used to return whole, or with the error and its status.
 * A turn refused before anything is spent is still answered as plain JSON, with its status.
 */
type SessionRow = { grp: string; state: string; turns: number; updated_at: number };

/** One of his own sessions that can still go on, or the refusal to give when it cannot. */
async function ownSession(env: Env, user: User, id: string): Promise<SessionRow | Response> {
  const row = await env.DB.prepare("SELECT grp, state, turns, updated_at FROM sessions WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .first<SessionRow>();
  if (!row) return json({ error: "That session was not found.", reason: "expired" }, 404);
  if (!row.state) return json({ error: "That session has ended. Start a new one; your card carries your progress over.", reason: "expired" }, 410);
  return row;
}

/**
 * Whether a session the page kept can be picked up: asked before the page says its last words
 * again, so that words from a session the site no longer has are never spoken.
 */
async function sessionStands(env: Env, user: User, url: URL): Promise<Response> {
  const found = await ownSession(env, user, url.searchParams.get("id") ?? "");
  return found instanceof Response ? found : json({ group: found.grp });
}

async function turn(request: Request, env: Env, user: User, ctx: ExecutionContext): Promise<Response> {
  const body = (await request.json().catch(() => null)) as
    | { session_id?: string; group?: string; text?: string; wait_ms?: unknown; resume?: unknown; again?: unknown; tz?: unknown }
    | null;
  // How long he waited for the coach's first sound on the turn before this one, as the page heard it.
  const previousWait = typeof body?.wait_ms === "number" && body.wait_ms >= 0 && body.wait_ms < 600_000 ? Math.round(body.wait_ms) : undefined;
  let text = (body?.text ?? "").trim();
  // A trainee coming back to a session that stopped says nothing: the coach is told to carry on (resumeTurn).
  const resuming = body?.resume === true && Boolean(body?.session_id);
  // After a round, he asked on the screen for the same drill again (sameDrillTurn).
  const again = resuming && body?.again === true;
  // His own time zone, so "today" and "a later day" are his, not the server's.
  const zone = zoneOf(body?.tz);
  if (!text && !resuming) return json({ error: "Say something first." }, 400);
  if (text.length > MAX_MESSAGE) return json({ error: `Keep a message under ${MAX_MESSAGE} characters.` }, 400);
  if (await killed(env)) return json({ error: "Training is paused for now.", reason: "paused" }, 503);
  if (noKey(env, request)) return json({ error: NO_KEY, reason: "no key" }, 503);

  const now = new Date();
  const today = dayIn(now, zone);
  let id = body?.session_id;
  let group = body?.group ?? "";
  let session: Session;

  if (id) {
    const found = await ownSession(env, user, id);
    if (found instanceof Response) return found;
    const row = found;
    group = row.grp;
    session = JSON.parse(row.state) as Session;
    const laterDay = dayIn(row.updated_at, zone) !== today;
    if (again) text = sameDrillTurn(session);
    else if (resuming) text = resumeTurn(session, laterDay, today);
    // A session picked up again on a later day: the coach dates his card from today, not the day it began.
    else if (laterDay) text += `\n\n[Site note, not said by the trainee: today is ${today}. He has come back to this session after a break.]`;
  } else {
    if (!GROUPS[group]) return json({ error: "Choose a group first.", groups: Object.keys(GROUPS) }, 400);
    id = crypto.randomUUID();
    const newest = await newestCard(env, user.id, group);
    session = newSession(newest.body, today, newest.fields);
  }
  const sessionId = id;

  const limits = limitsFromEnv(env as Record<string, string | undefined>);
  const before = await spendSoFar(env, user.id, now);
  const verdict = check(limits, before, daysLeftInMonth(now), user.owner);
  if (!verdict.ok) {
    console.warn(JSON.stringify({ event: "limit reached", user: user.id, reason: verdict.reason }));
    return json({ error: verdict.message, reason: verdict.reason, session_id: body?.session_id }, 429);
  }

  // How long the trainee waited, for the log: until the first word could be spoken, until each
  // model call was back, and until the turn was over. Counted from when the turn arrived.
  const began = now.getTime();
  let firstWordMs: number | null = null;
  const used: { role: string; model: string; usage: Usage; cost: number; doneMs: number }[] = [];
  const record = (role: "coach", model: string, usage: Usage) =>
    used.push({ role, model, usage, cost: costMicros(model, usage), doneMs: Date.now() - began });
  const models = onSubscription(env, request)
    ? makeBridgeModels(env.COACH_BRIDGE_URL || "http://127.0.0.1:8788", id, group, record)
    : makeModels(env.ANTHROPIC_API_KEY, group, record, env.COACH_THINKING === "between_tools" ? "between_tools" : "adaptive");

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  // A page that has gone away is no reason to stop: the turn is still finished and written down.
  const send = (body: unknown) => writer.write(event(body)).catch(() => {});

  // A save is merged onto his newest card for the group and checked whole before it is kept. Fields that
  // break the schema are not kept (this session's last good ones stay), and the coach is told why.
  let cardWrite: { body: string; fields: string | null } | null = null;
  const keep: Keep = async (save) => {
    const newest = await newestCard(env, user.id, group);
    const own = await env.DB.prepare("SELECT body, fields FROM cards WHERE session_id = ?")
      .bind(sessionId)
      .first<{ body: string; fields: string | null }>();
    const first = await env.DB.prepare("SELECT MIN(created_at) AS at FROM sessions WHERE user_id = ? AND grp = ?")
      .bind(user.id, group)
      .first<{ at: number | null }>();
    const startedAt = first?.at ? dayIn(first.at, zone) : today;
    const merged = mergeCard(newest.fields ?? freshCard(group as GroupId, startedAt), save.fields, save.objections);
    const problems = checkCard(merged);
    const card = save.card ?? own?.body ?? newest.body ?? "";
    if (!problems.length) cardWrite = { body: card, fields: JSON.stringify(merged) };
    else if (save.card) cardWrite = { body: card, fields: own?.fields ?? null };
    if (problems.length) console.warn(JSON.stringify({ event: "card fields refused", user: user.id, session: sessionId, problems: problems.slice(0, 12) }));
    return { card, fields: problems.length ? null : merged, problems };
  };

  const work = (async () => {
    let result: Awaited<ReturnType<typeof takeTurn>> | null = null;
    let failure: unknown = null;
    try {
      result = await takeTurn(session, text, models, (words) => {
        if (firstWordMs === null && words.trim()) firstWordMs = Date.now() - began;
        void send({ say: words });
      }, keep);
    } catch (error) {
      failure = error;
    }

    // Whatever was spent is written down, even when the turn failed part-way.
    const spent = used.reduce((sum, u) => sum + u.cost, 0);
    const writes = used.map((u) =>
      env.DB.prepare(
        `INSERT INTO usage (user_id, session_id, day, at, role, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_micros)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        user.id, id, day(now), now.getTime(), u.role, u.model,
        u.usage.input_tokens ?? 0, u.usage.output_tokens ?? 0,
        u.usage.cache_read_input_tokens ?? 0, u.usage.cache_creation_input_tokens ?? 0, u.cost,
      ),
    );
    if (result) {
      writes.push(
        env.DB.prepare(
          `INSERT INTO sessions (id, user_id, grp, state, turns, cost_micros, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6, ?6)
           ON CONFLICT(id) DO UPDATE SET state = ?4, turns = turns + 1, cost_micros = cost_micros + ?5, updated_at = ?6`,
        ).bind(id, user.id, group, JSON.stringify(session), spent, now.getTime()),
      );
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

    // The server's log of a turn: who, which session, what it cost and what failed. Never what was said.
    // How long the reply was is logged only: nothing trims it or asks again.
    const length = result ? lengthOf(result.reply) : undefined;
    console.log(JSON.stringify({
      event: result ? "turn" : "turn failed",
      user: user.id,
      session: id,
      group,
      in_round: result ? session.roundStart !== null : undefined,
      words: length?.words,
      sentences: length?.sentences,
      round: result?.round,
      drill: session.drill ?? undefined,
      card_saved: result?.kept ? (result.kept.problems.length ? "fields refused" : "saved") : undefined,
      cut_off: result?.cutOff,
      calls: used.map((u) => u.role + ":" + u.model),
      thinking: env.COACH_THINKING === "between_tools" ? "between_tools" : "adaptive",
      first_word_ms: firstWordMs,
      previous_wait_ms: previousWait,
      call_done_ms: used.map((u) => u.doneMs),
      ms: Date.now() - began,
      cost_usd: spent / 1_000_000,
      error: failure instanceof Error ? failure.name + ": " + failure.message.slice(0, 300) : undefined,
    }));

    if (!result) {
      if (failure instanceof Anthropic.RateLimitError) return { status: 503, error: "The coach is busy. Try again in a moment.", reason: "busy" };
      if (failure instanceof Anthropic.AuthenticationError) return { status: 500, error: "The site's key was refused." };
      if (failure instanceof Anthropic.APIError) return { status: 502, error: `The coach could not answer (${failure.status}).` };
      return { status: 500, error: "Something went wrong." };
    }
    const after = { ...before, userDay: before.userDay + spent, userMonth: before.userMonth + spent };
    return {
      status: 200,
      session_id: id,
      reply: result.reply,
      in_round: session.roundStart !== null,
      round: result.round,
      // What the latest round drills, as the coach named it (a tactic's id, full_conversation or bridge).
      drill: session.drill ?? null,
      cost_usd: spent / 1_000_000,
      // Whether his card was saved in this turn, so the page can show his progress afresh.
      card_saved: Boolean(cardWrite),
      // How much of his allowance is left, the smaller of the day's and the month's; none for the owner.
      allowance_left: user.owner ? null : allowanceLeft(limits, after),
      // Said aloud after the reply, once, when this turn used up most of an allowance.
      warning: nearing(limits, before, after, user.owner),
    };
  })()
    .catch((error) => {
      console.error(JSON.stringify({ event: "turn failed", user: user.id, session: id, error: String(error).slice(0, 300) }));
      return { status: 500, error: "Something went wrong." };
    })
    .then(async (end) => {
      await send({ end });
      await writer.close().catch(() => {});
    });
  // The work is finished even if the page stops reading part-way.
  ctx.waitUntil(work);

  return new Response(readable, {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store" },
  });
}

/**
 * Hear one piece of the trainee's answer: raw 16-bit PCM at 16 kHz in the body. The same checks as a
 * turn come first (the pause switch and the spending limits). What it cost is written down as a
 * `listen` row, which counts against the same limits. What he said is never logged.
 */
async function listen(request: Request, env: Env, user: User): Promise<Response> {
  if (await killed(env)) return json({ error: "Training is paused for now.", reason: "paused" }, 503);
  const now = new Date();
  const verdict = check(limitsFromEnv(env as Record<string, string | undefined>), await spendSoFar(env, user.id, now), daysLeftInMonth(now), user.owner);
  if (!verdict.ok) return json({ error: verdict.message, reason: verdict.reason }, 429);

  const pcm = new Uint8Array(await request.arrayBuffer());
  if (pcm.length > LONGEST_BYTES) return json({ error: "That was too long to hear in one piece." }, 413);
  // Too short to hold a word: nothing was said.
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
  const session = (request.headers.get("x-session") ?? "").slice(0, 64);
  await env.DB.prepare(
    "INSERT INTO usage (user_id, session_id, day, at, role, model, cost_micros) VALUES (?, ?, ?, ?, 'listen', ?, ?)",
  ).bind(user.id, session, day(now), now.getTime(), HEAR_MODEL, cost).run();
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

/** How the site hears the trainee: "whisper" (src/listen.ts, the default) or "flux", streamed (src/stream.ts). */
const hearing = (env: Env) => (env.HEARING === "flux" ? "flux" : "whisper");

/**
 * Open the streaming speech model for one answer, once the page has said who it is, after the same checks
 * as a turn: the code, the pause switch and the spending limits. What the audio cost is written down at the
 * end, as a `listen` row, which counts against the same limits. What he said is never logged.
 */
async function openStream(hello: Hello, request: Request, env: Env, ctx: ExecutionContext): Promise<Opened> {
  const user = await whoHolds(hello.token.slice(0, 201), env);
  if (!user) {
    if (hello.token) await refused(request, env);
    return { refused: { reason: "signed-out", error: "Sign in first." } };
  }
  if (await killed(env)) return { refused: { reason: "paused", error: "Training is paused for now." } };
  const now = new Date();
  const verdict = check(limitsFromEnv(env as Record<string, string | undefined>), await spendSoFar(env, user.id, now), daysLeftInMonth(now), user.owner);
  if (!verdict.ok) return { refused: { reason: verdict.reason, error: verdict.message } };

  const began = Date.now();
  let res: Response;
  try {
    res = (await env.AI.run(STREAM_MODEL, { encoding: "linear16", sample_rate: String(STREAM_RATE), ...STREAM_HEARING }, { websocket: true })) as Response;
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
  const session = hello.session_id.slice(0, 64);
  return {
    upstream: upstream as unknown as Socket,
    spent: async ({ bytes, decidedMs }: Ending) => {
      const cost = streamCostMicros(bytes);
      const at = new Date();
      const write = env.DB.prepare(
        "INSERT INTO usage (user_id, session_id, day, at, role, model, cost_micros) VALUES (?, ?, ?, ?, 'listen', ?, ?)",
      ).bind(user.id, session, day(at), at.getTime(), STREAM_MODEL, cost).run();
      ctx.waitUntil(write);
      await write;
      console.log(JSON.stringify({
        event: "streamed", user: user.id, session, seconds: Math.round((bytes / (STREAM_RATE * 2)) * 10) / 10,
        connect_ms: connectMs, decided_ms: decidedMs, cost_usd: cost / 1_000_000,
      }));
    },
  };
}

/** One answer, streamed: a WebSocket that the page opens while the coach listens, when HEARING is "flux". */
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
  return json({
    name: user.name,
    owner: user.owner,
    hearing: hearing(env),
    // The owner trains on his own key with no allowance; the limits below are those of the people he invites.
    allowance: !user.owner,
    paused: await killed(env),
    spent_usd: { you_today: dollars(spend.userDay), you_month: dollars(spend.userMonth), site_today: dollars(spend.siteDay), site_month: dollars(spend.siteMonth) },
    limits_usd: {
      you_today: dollars(limits.userDaily),
      you_month: dollars(limits.userMonthly),
      site_today: dollars(siteDailyAllowance(limits, spend.siteMonth, daysLeftInMonth(now))),
      site_month: dollars(limits.siteMonthly),
    },
    keep_conversations_days: keepDays(env),
    groups: Object.fromEntries(Object.entries(GROUPS).map(([id, g]) => [id, g.name])),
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

/** One person's sessions, newest first, with the card each one saved. Owner only. */
async function listSessions(env: Env, url: URL): Promise<Response> {
  const user = url.searchParams.get("user") ?? "";
  const rows = await env.DB.prepare(
    `SELECT s.id, s.grp, s.turns, s.cost_micros, s.created_at, s.updated_at, c.body AS card
     FROM sessions s LEFT JOIN cards c ON c.session_id = s.id
     WHERE s.user_id = ? ORDER BY s.updated_at DESC LIMIT 100`,
  )
    .bind(user)
    .all<{ id: string; grp: string; turns: number; cost_micros: number; created_at: number; updated_at: number; card: string | null }>();
  return json({
    sessions: rows.results.map((r) => ({
      id: r.id,
      group: GROUPS[r.grp]?.name ?? r.grp,
      turns: r.turns,
      cost_usd: Math.round(r.cost_micros / 10_000) / 100,
      started: r.created_at,
      last: r.updated_at,
      card: r.card,
    })),
  });
}

/** One session's conversation, line by line. Owner only. */
async function readSession(env: Env, url: URL): Promise<Response> {
  const row = await env.DB.prepare("SELECT state FROM sessions WHERE id = ?")
    .bind(url.searchParams.get("id") ?? "")
    .first<{ state: string }>();
  if (!row) return json({ error: "That session was not found." }, 404);
  if (!row.state) return json({ lines: [], removed: true });
  const state = JSON.parse(row.state) as Session;
  // The site's own notes to the coach are left out: the trainee never said or heard them.
  const lines = state.lines.map((l) => ({ speaker: l.speaker, text: l.text.replace(/\s*\[Site note, not said by the trainee:[\s\S]*\]$/, "") }));
  return json({ lines });
}

const keepDays = (env: Env): number => {
  const days = Number(env.KEEP_CONVERSATIONS_DAYS);
  return Number.isFinite(days) && days > 0 ? days : 14;
};

/**
 * Remove what was said in sessions that have been idle longer than the keeping time.
 * The session's row stays, with its group, turns and cost, and so does its card.
 */
async function removeOldConversations(env: Env, now: number): Promise<number> {
  const done = await env.DB.prepare("UPDATE sessions SET state = '' WHERE state != '' AND updated_at < ?")
    .bind(now - keepDays(env) * 86_400_000)
    .run();
  return done.meta.changes ?? 0;
}

/**
 * The trainees' names as salted hashes, for the repo's privacy check (src/names.ts). Opened only by
 * NAMES_TOKEN, a token of its own that opens nothing else, and never by the owner's or a trainee's.
 * Every name is hashed, a paused trainee's too, with a fresh salt each time.
 */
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
    const user = await whoIs(request, env);
    if (!user) {
      // A request with no code at all is not a guess, so only a refused code is written down.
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
