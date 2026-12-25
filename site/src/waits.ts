// How long a trainee waited for the first sound of the coach's voice, kept for each version of the site, so that whoever
// releases can see whether the wait became shorter or longer (blueprint #553, D5). A row holds the version, the kind of
// conversation and the milliseconds, with no time and no name: the order of the rows tells which version came first.

import type { Mode } from "./sittings";

/** Once a version has this many of a kind, no more of that kind are kept, so the table stays small. */
const KEPT_OF_A_KIND = 1000;

export const WAITS_TABLE = [
  `CREATE TABLE IF NOT EXISTS waits (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  version TEXT    NOT NULL,
  mode    TEXT    NOT NULL,
  ms      INTEGER NOT NULL
)`,
  "CREATE INDEX IF NOT EXISTS waits_kind ON waits (version, mode, ms)",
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
    .prepare("INSERT INTO waits (version, mode, ms) SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM waits WHERE version = ?1 AND mode = ?2) < ?4")
    .bind(version, mode, ms, KEPT_OF_A_KIND)
    .run();
}
