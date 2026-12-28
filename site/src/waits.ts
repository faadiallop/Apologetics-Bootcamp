// How long a trainee waited for the first sound of the coach's voice, kept for each version of the site, so that whoever
// releases can see whether the wait became shorter or longer (blueprint #553, D5). A row holds the version, the kind of
// conversation and the milliseconds, with no time and no name: the order of the rows tells which version came first.
// Before the release that brought this table, the page counted from the last loud sound, which could come after his last
// word. Those waits are too short to compare with, so they stay in the table "waits", which nothing reads any more.

import type { Mode } from "./sittings";

/** Once a version has this many of a kind, no more of that kind are kept, so the table stays small. */
const KEPT_OF_A_KIND = 1000;

export const WAITS_TABLE = [
  `CREATE TABLE IF NOT EXISTS waits_from_last_word (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  version TEXT    NOT NULL,
  mode    TEXT    NOT NULL,
  ms      INTEGER NOT NULL
)`,
  "CREATE INDEX IF NOT EXISTS waits_from_last_word_kind ON waits_from_last_word (version, mode, ms)",
];

// The release deploys the Worker with no database step, so the Worker makes the table itself, as it does for sittings.
const made = new WeakSet<object>();
export async function ensureWaits(db: D1Database): Promise<void> {
  if (made.has(db)) return;
  await db.batch(WAITS_TABLE.map((sql) => db.prepare(sql)));
  made.add(db);
}

export async function keepWait(db: D1Database, version: string, mode: Mode, ms: number): Promise<void> {
  await ensureWaits(db);
  await db
    .prepare("INSERT INTO waits_from_last_word (version, mode, ms) SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM waits_from_last_word WHERE version = ?1 AND mode = ?2) < ?4")
    .bind(version, mode, ms, KEPT_OF_A_KIND)
    .run();
}

/** Under this many replies of a kind, a version's times are too few to say. */
const ENOUGH = 100;

export interface Times {
  /** The median, and the wait that one reply in ten is longer than, in whole milliseconds. */
  median_ms: number;
  p90_ms: number;
}
export type Figures = { replies: number } & Partial<Times>;
export type WaitFigures = Record<Mode, { live: Figures; before: Figures | null }>;

async function timesOf(db: D1Database, version: string, mode: Mode): Promise<Times> {
  const rows = await db.prepare("SELECT ms FROM waits_from_last_word WHERE version = ? AND mode = ? ORDER BY ms").bind(version, mode).all<{ ms: number }>();
  const ms = rows.results.map((r) => r.ms);
  const n = ms.length;
  return { median_ms: Math.round((ms[Math.floor((n - 1) / 2)]! + ms[Math.ceil((n - 1) / 2)]!) / 2), p90_ms: ms[Math.ceil((9 * n) / 10) - 1]! };
}

/** For training and for practice: the live version's figures, and those of the newest version that took in its first
 *  wait, of either kind, before the live one did and that has enough of that kind. A live version with no wait yet comes
 *  after all the others. */
export async function waitFigures(db: D1Database, live: string): Promise<WaitFigures> {
  await ensureWaits(db);
  const { results } = await db
    .prepare("SELECT version, mode, COUNT(*) AS replies, MIN(id) AS first FROM waits_from_last_word GROUP BY version, mode")
    .all<{ version: string; mode: Mode; replies: number; first: number }>();
  const began = new Map<string, number>();
  for (const row of results) began.set(row.version, Math.min(row.first, began.get(row.version) ?? Infinity));
  const liveBegan = began.get(live) ?? Infinity;
  const figures = async (version: string, mode: Mode, replies: number): Promise<Figures> =>
    replies < ENOUGH ? { replies } : { replies, ...(await timesOf(db, version, mode)) };
  const of = async (mode: Mode) => {
    const before = results
      .filter((r) => r.mode === mode && r.replies >= ENOUGH && began.get(r.version)! < liveBegan)
      .sort((a, b) => began.get(b.version)! - began.get(a.version)!)[0];
    return {
      live: await figures(live, mode, results.find((r) => r.version === live && r.mode === mode)?.replies ?? 0),
      before: before ? await figures(before.version, mode, before.replies) : null,
    };
  };
  return { training: await of("training"), practice: await of("practice") };
}

/** What anyone may be told of the waits: the times where there are any, and never how many replies there were. */
export type ToldWaits = Partial<Record<"live" | "before", Partial<Record<Mode, Times>>>>;

const KEPT_TIMES = "wait-times";
const WORK_AGAIN_MS = 60_000;

function told(figures: WaitFigures): ToldWaits | null {
  const out: ToldWaits = {};
  for (const when of ["live", "before"] as const)
    for (const mode of ["training", "practice"] as const) {
      const { median_ms, p90_ms } = figures[mode][when] ?? {};
      if (median_ms !== undefined && p90_ms !== undefined) (out[when] ??= {})[mode] = { median_ms, p90_ms };
    }
  return Object.keys(out).length ? out : null;
}

/** What anyone may ask for: worked out once a minute at most for a version, and kept between under `key`. What was kept
 *  for another version is not given. */
export async function onceAMinute<T>(db: D1Database, key: string, version: string, work: () => Promise<T>, now = Date.now()): Promise<T | null> {
  // The one that claims the minute works them out. Meanwhile the others are given what is kept for this version.
  const claimed = await db
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value =
         CASE WHEN json_extract(value, '$.version') = ?3 THEN json_set(value, '$.at', ?4) ELSE ?2 END
       WHERE json_extract(value, '$.version') != ?3 OR json_extract(value, '$.at') <= ?5`,
    )
    .bind(key, JSON.stringify({ version, at: now, kept: null }), version, now, now - WORK_AGAIN_MS)
    .run();
  if (!claimed.meta.changes) {
    const row = await db.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first<{ value: string }>();
    return row ? (JSON.parse(row.value) as { kept: T | null }).kept : null;
  }
  const kept = await work();
  // A release that has deployed meanwhile has claimed the row for its own version, which this leaves alone.
  await db.prepare("UPDATE settings SET value = ?1 WHERE key = ?2 AND json_extract(value, '$.version') = ?3")
    .bind(JSON.stringify({ version, at: now, kept }), key, version)
    .run();
  return kept;
}

/** The times for a release's check. */
export const timesToTell = (db: D1Database, version: string): Promise<ToldWaits | null> =>
  onceAMinute(db, KEPT_TIMES, version, async () => told(await waitFigures(db, version)));
