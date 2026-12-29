import Anthropic from "@anthropic-ai/sdk";
import { coachRequest } from "./anthropic";
import { PRACTICE_TOPICS, moreFor, practiceMembers } from "./practice";
import { costMicros } from "./pricing";
import type { Usage } from "./pricing";

// Why the coach could not answer, and what is done with it. The trainee is shown one plain notice, never a code and
// never in the coach's voice (the owner, Dec 23, 2026: "that's supposed to just go as a label rather than the coach
// actually telling me that"); the owner's page is told the real reason.

/** "busy" clears by itself. The others stand until the owner acts: "credit" and "limit" are his Anthropic account's,
 *  "key" is the site's key, "request" is what the site sent, and "site" is a fault of the site's own. */
export type Why = "busy" | "credit" | "limit" | "key" | "request" | "site";

const SPEND_CODES = new Set(["enforced_spend_limit_reached", "contract_spend_limit_reached"]);

export function whyDown(error: unknown): Why {
  if (!(error instanceof Anthropic.APIError)) return "site";
  if (SPEND_CODES.has(error.errorCode ?? "")) return "limit";
  if (error.type === "billing_error" || error.status === 402) return "credit";
  if (error.status === 401 || error.status === 403) return "key";
  // Anthropic answers 400 both for an account with no credit and for a spending limit the owner set, as it does for a
  // request it cannot read, and gives neither a code, so here alone its words are read. Words it changes make the
  // reason "request", and the owner's page shows him those words either way.
  const said = saidBy(error);
  if (error.status === 400 && /credit balance/i.test(said)) return "credit";
  if (error.status === 400 && /(usage|spend(ing)?) limit/i.test(said)) return "limit";
  // No status: the connection failed, or the error came inside a stream that had begun.
  if (error.type === "invalid_request_error") return "request";
  if (error.status === undefined || error.status === 408 || error.status === 429 || error.status >= 500) return "busy";
  return "request";
}

const saidBy = (error: unknown): string =>
  error instanceof Anthropic.APIError ? (error.apiMessage ?? error.message) : error instanceof Error ? error.message : String(error);

/** What the page is told: a reason it has a notice for, and words for a page that has none. */
export const downAnswer = (why: Why) =>
  why === "busy"
    ? { status: 503, error: "The coach is busy. Try again in a moment.", reason: "busy" }
    : { status: 503, error: "The coach can't answer right now. Please try again later.", reason: "coach-down" };

const TROUBLE = "coach-trouble";
const CHECK = "coach-check";

const put = (db: D1Database, key: string, value: unknown) =>
  db.prepare("INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2").bind(key, JSON.stringify(value));

async function read<T>(db: D1Database, key: string): Promise<T | null> {
  const row = await db.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first<{ value: string }>();
  try {
    return row ? (JSON.parse(row.value) as T) : null;
  } catch {
    return null;
  }
}

export interface Trouble {
  why: Why;
  said: string;
  at: number;
}

/** Keeps the newest reason for the owner's page. A busy service is not kept: it clears by itself. */
export async function keepTrouble(db: D1Database, why: Why, error: unknown, at: number): Promise<void> {
  if (why !== "busy") await put(db, TROUBLE, { why, said: saidBy(error).slice(0, 300), at } satisfies Trouble).run();
}

/** The reason that still stands, or null once the coach has answered anyone since. */
export async function troubleNow(db: D1Database): Promise<Trouble | null> {
  const trouble = await read<Trouble>(db, TROUBLE);
  if (!trouble) return null;
  const since = await db.prepare("SELECT 1 AS one FROM usage WHERE role = 'coach' AND at > ? LIMIT 1").bind(trouble.at).first();
  return since ? null : trouble;
}

// ---- The release's check: one small real call, on the site's own key, with the coach's own settings and tools. The
// rounds before a release run on the owner's Claude plan, so nothing before it had tried the key or the request the
// site sends (Dec 23, 2026: a release passed every check, and the coach could not answer a quarter of an hour later).

const CHECK_TOKENS = 64;
const TRY_AGAIN_MS = 15_000;

/** The request the site sends, for a mode, with one line in place of the materials, which would cost ten times more. A
 *  practice's is the coach's, which holds all that the member's does and one block more, with the rows of one topic. */
export function checkRequest(mode: "training" | "practice") {
  const request = coachRequest("islam", mode, "coach", undefined, moreFor("islam", PRACTICE_TOPICS.islam[0], practiceMembers("islam")[0]));
  return {
    ...request,
    max_tokens: CHECK_TOKENS,
    system: request.system.map((s) => ({ ...s, text: "This is a check that you can be reached. Call no tool." })),
    cache_control: { type: "ephemeral" as const },
    messages: [{ role: "user" as const, content: "Say only: ready" }],
  };
}

interface Checked {
  version: string;
  at: number;
  why: Why | "ok" | null;
}

/** Whether the coach can answer, for anyone who asks, since the key never leaves the site and the answer names no one.
 *  It can't be made to spend: an answer is kept for as long as this version of the site is live, and a call that
 *  failed, which costs nothing, is made again at most every fifteen seconds. */
export async function coachCheck(db: D1Database, apiKey: string, version: string, now = Date.now()): Promise<{ ok: boolean; why?: Why }> {
  const claimed = await db
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2
       WHERE json_extract(value, '$.version') != ?3 OR (json_extract(value, '$.why') IS NOT 'ok' AND json_extract(value, '$.at') <= ?4)`,
    )
    .bind(CHECK, JSON.stringify({ version, at: now, why: null } satisfies Checked), version, now - TRY_AGAIN_MS)
    .run();
  if (!claimed.meta.changes) {
    const kept = await read<Checked>(db, CHECK);
    return kept?.why === "ok" ? { ok: true } : { ok: false, why: kept?.why ?? "busy" };
  }
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 30_000 });
  let why: Why | "ok" = "ok";
  try {
    for (const mode of ["training", "practice"] as const) {
      const res = await client.messages.stream(checkRequest(mode)).finalMessage();
      await spent(db, res.model, res.usage);
    }
  } catch (error) {
    why = whyDown(error);
    console.error(JSON.stringify({ event: "coach check failed", why, error: String(error).slice(0, 300) }));
    await keepTrouble(db, why, error, Date.now());
  }
  await put(db, CHECK, { version, at: now, why } satisfies Checked).run();
  return why === "ok" ? { ok: true } : { ok: false, why };
}

// Counted as the site's own, not as any trainee's or the owner's.
async function spent(db: D1Database, model: string, usage: Usage): Promise<void> {
  const at = Date.now();
  await db
    .prepare(
      `INSERT INTO usage (user_id, session_id, day, at, role, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_micros)
       VALUES ('site', 'coach-check', ?, ?, 'coach', ?, ?, ?, ?, ?, ?)`,
    )
    .bind(new Date(at).toISOString().slice(0, 10), at, model, usage.input_tokens ?? 0, usage.output_tokens ?? 0,
      usage.cache_read_input_tokens ?? 0, usage.cache_creation_input_tokens ?? 0, costMicros(model, usage))
    .run();
}
