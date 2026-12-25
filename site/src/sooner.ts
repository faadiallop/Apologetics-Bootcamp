// How much sooner the coach could be started than he is, and how often a start would be wasted because the trainee went
// on (blueprint #553, D6). Each answer is followed as it is heard (`follow`, src/stream.ts); here it is kept and the
// figures are worked out. A row holds the version and the figures: none of his words, and nothing of whose answer it was.

import { LEVELS } from "./stream";
import type { Sooner } from "./stream";

export type { Sooner };

/** Once a version has this many answers, no more are kept, so the table stays small. */
const KEPT = 1000;

const TABLE = [
  `CREATE TABLE IF NOT EXISTS early_starts (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  version TEXT    NOT NULL,
  levels  TEXT    NOT NULL
)`,
  // At every answer one version's rows are counted, and the table grows with every release.
  "CREATE INDEX IF NOT EXISTS early_starts_version ON early_starts (version)",
];

// The release deploys the Worker with no database step, so the Worker makes the table itself, as it does for the waits.
const made = new WeakSet<object>();
async function ensureSooner(db: D1Database): Promise<void> {
  if (made.has(db)) return;
  for (const statement of TABLE) await db.prepare(statement).run();
  made.add(db);
}

export async function keepSooner(db: D1Database, version: string, sooner: Sooner): Promise<void> {
  await ensureSooner(db);
  await db
    .prepare("INSERT INTO early_starts (version, levels) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM early_starts WHERE version = ?1) < ?3")
    .bind(version, JSON.stringify(sooner), KEPT)
    .run();
}

/** Under this many answers, a version's figures are too few to say. */
const ENOUGH = 100;

export interface Level {
  level: number;
  /** The median, over all the answers, of the time a start there would save, in whole milliseconds. */
  median_ms: number;
  wasted_per_100: number;
}
/** The figures of one version, or where no version has enough, the live one's answers so far and no levels. */
export type SoonerFigures = { answers: number; levels?: Level[] };

/** The live version's figures once it has enough answers, and until then those of the newest before it that has. A
 *  version is as new as its first answer here; a live version with none yet comes after all the others. */
export async function soonerFigures(db: D1Database, live: string): Promise<SoonerFigures> {
  await ensureSooner(db);
  const { results } = await db
    .prepare("SELECT version, COUNT(*) AS answers, MIN(id) AS first FROM early_starts GROUP BY version ORDER BY first DESC")
    .all<{ version: string; answers: number; first: number }>();
  const now = results.find((r) => r.version === live);
  const given = now && now.answers >= ENOUGH ? now : results.find((r) => r.answers >= ENOUGH && r.first < (now?.first ?? Infinity));
  if (!given) return { answers: now?.answers ?? 0 };
  const rows = await db.prepare("SELECT levels FROM early_starts WHERE version = ?").bind(given.version).all<{ levels: string }>();
  const answers = rows.results.map((r) => JSON.parse(r.levels) as Sooner);
  const n = answers.length;
  return {
    answers: n,
    levels: LEVELS.map((level, i) => {
      const saved = answers.map((a) => a[i]![0]).sort((a, b) => a - b);
      const wasted = answers.reduce((sum, a) => sum + a[i]![1], 0);
      return {
        level,
        median_ms: Math.round((saved[Math.floor((n - 1) / 2)]! + saved[Math.ceil((n - 1) / 2)]!) / 2),
        wasted_per_100: Math.round((100 * wasted) / n),
      };
    }),
  };
}
