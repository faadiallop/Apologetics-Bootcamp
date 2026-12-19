import { usd } from "./quota";

// A person's use is counted in sittings: a stretch of training, or a practice conversation,
// counted when it starts, on the same UTC day and month as the dollar limits under it.

export type Mode = "training" | "practice";

export const SITTINGS_A_DAY = 2;
export const SITTINGS_A_MONTH = 30;
export const IDLE_MS = 60 * 60_000;

export interface Caps {
  aimTurns: number;
  ceilingTurns: number;
  aimMicros: number;
  ceilingMicros: number;
  aimListenMs: number;
  partTurns: number | null;
}

export const CAPS: Record<Mode, Caps> = {
  training: { aimTurns: 40, ceilingTurns: 45, aimMicros: usd(0.9), ceilingMicros: usd(1), aimListenMs: 25 * 60_000, partTurns: 20 },
  practice: { aimTurns: 20, ceilingTurns: 25, aimMicros: usd(0.6), ceilingMicros: usd(0.7), aimListenMs: 12 * 60_000, partTurns: null },
};

const WIND_DOWN_TURNS_BEFORE = 5;
const WIND_DOWN_SHARE = 0.8;

export const utcDay = (d: Date) => d.toISOString().slice(0, 10);

export const SITTINGS_TABLE = [
  `CREATE TABLE IF NOT EXISTS sittings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     TEXT    NOT NULL,
  session_id  TEXT    NOT NULL,
  mode        TEXT    NOT NULL,
  day         TEXT    NOT NULL,
  started_at  INTEGER NOT NULL,
  last_at     INTEGER NOT NULL,
  turns       INTEGER NOT NULL DEFAULT 0,
  cost_micros INTEGER NOT NULL DEFAULT 0,
  listen_ms   INTEGER NOT NULL DEFAULT 0,
  closed_at   INTEGER
)`,
  "CREATE INDEX IF NOT EXISTS sittings_day ON sittings (user_id, day)",
  "CREATE INDEX IF NOT EXISTS sittings_session ON sittings (session_id)",
];

// The release deploys the Worker with no database step, so the Worker makes the table itself.
const made = new WeakSet<object>();
export async function ensureSittings(db: D1Database): Promise<void> {
  if (made.has(db)) return;
  await db.batch(SITTINGS_TABLE.map((sql) => db.prepare(sql)));
  made.add(db);
}

export interface Sitting {
  id: number;
  mode: string;
  started_at: number;
  last_at: number;
  turns: number;
  cost_micros: number;
  listen_ms: number;
  closed_at: number | null;
}

export async function latestSitting(db: D1Database, user: string, session: string): Promise<Sitting | null> {
  return db
    .prepare("SELECT id, mode, started_at, last_at, turns, cost_micros, listen_ms, closed_at FROM sittings WHERE user_id = ? AND session_id = ? ORDER BY id DESC LIMIT 1")
    .bind(user, session)
    .first<Sitting>();
}

// His listening, in time and cost, counted in the session's open sitting.
export function listened(db: D1Database, user: string, session: string, ms: number, micros: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE sittings SET listen_ms = listen_ms + ?1, cost_micros = cost_micros + ?2
       WHERE id = (SELECT MAX(id) FROM sittings WHERE user_id = ?3 AND session_id = ?4) AND closed_at IS NULL`,
    )
    .bind(Math.round(ms), micros, user, session);
}

export const idle = (s: Sitting, now: number) => s.closed_at === null && now - s.last_at > IDLE_MS;

export interface Started {
  today: number;
  month: number;
}

export async function sittingsStarted(db: D1Database, user: string, now: Date): Promise<Started> {
  const today = utcDay(now);
  const row = await db
    .prepare("SELECT COALESCE(SUM(CASE WHEN day = ?2 THEN 1 ELSE 0 END), 0) AS today, COUNT(*) AS month FROM sittings WHERE user_id = ?1 AND day >= ?3")
    .bind(user, today, today.slice(0, 8) + "01")
    .first<Started>();
  return { today: row?.today ?? 0, month: row?.month ?? 0 };
}

export const sittingsLeft = (started: Started) => ({
  today: Math.max(0, SITTINGS_A_DAY - started.today),
  month: Math.max(0, SITTINGS_A_MONTH - started.month),
});

const nextDay = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
const nextMonth = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

function local(when: Date, zone: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: zone, ...options }).format(when).replace(/\s/g, " ");
}

export interface Refusal {
  reason: string;
  error: string;
  opens_at: number;
}

export function refusal(started: Started, now: Date, zone: string): Refusal | null {
  const time = (d: Date) => local(d, zone, { hour: "numeric", minute: "2-digit" });
  if (started.month >= SITTINGS_A_MONTH) {
    const opens = nextMonth(now);
    return {
      reason: "sittings-month",
      error: `This month's sittings are used. They open again on ${local(opens, zone, { month: "long", day: "numeric" })} at ${time(opens)}. Your card is saved.`,
      opens_at: opens.getTime(),
    };
  }
  if (started.today >= SITTINGS_A_DAY) {
    const opens = nextDay(now);
    return { reason: "sittings-day", error: `Today's sittings are used. They open again at ${time(opens)}. Your card is saved.`, opens_at: opens.getTime() };
  }
  return null;
}

export interface Counts {
  // His turns in the sitting, this one included when it carries his words.
  turns: number;
  costMicros: number;
  listenMs: number;
  // Whether a lesson or a round is under way as the turn begins.
  inProgress: boolean;
}

export interface Plan {
  // This turn's reply is the sitting's last.
  closing: boolean;
  // Past the aim, with a lesson or round to finish: the sitting closes when it ends.
  overtime: boolean;
  windDown: boolean;
  // By its turns, or its cost before this turn, a part's end closes the sitting: the coach is told so.
  closeAtPartEnd: boolean;
  // The cost this turn must add for a part's end to close the sitting: 0 once it has run long enough,
  // null where a part's end closes nothing. The coach is told only once it is 0, since a turn's cost
  // is known only after its reply.
  partCloseMicros: number | null;
}

export function plan(c: Counts, caps: Caps = CAPS.training): Plan {
  const partCloseMicros =
    caps.partTurns === null ? null : c.turns >= caps.partTurns ? 0 : Math.max(0, caps.aimMicros / 2 - c.costMicros);
  const aimReached = c.turns >= caps.aimTurns || c.costMicros >= caps.aimMicros || c.listenMs >= caps.aimListenMs;
  const ceiling = c.turns >= caps.ceilingTurns || c.costMicros >= caps.ceilingMicros;
  return {
    closing: ceiling || (aimReached && !c.inProgress),
    overtime: aimReached && c.inProgress && !ceiling,
    windDown:
      c.turns >= caps.aimTurns - WIND_DOWN_TURNS_BEFORE ||
      c.costMicros > caps.aimMicros * WIND_DOWN_SHARE ||
      c.listenMs > caps.aimListenMs * WIND_DOWN_SHARE,
    closeAtPartEnd: partCloseMicros === 0,
    partCloseMicros,
  };
}

export function closesAfter(p: Plan, turn: { partEnded: boolean; roundEnded: boolean; spentMicros: number }): boolean {
  const partCloses = p.partCloseMicros !== null && turn.spentMicros >= p.partCloseMicros;
  return p.closing || (turn.partEnded && partCloses) || (p.overtime && (turn.partEnded || turn.roundEnded));
}
