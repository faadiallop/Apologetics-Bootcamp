// How much sooner the coach could be started than he is, and how often a start would be wasted because the trainee went
// on (blueprint #553, D6). The coach is asked once the hearing is sure that the trainee has finished. Each answer that
// the hearing ends is followed here at lower levels of sureness, from the model's own messages. A row holds the version
// and the figures: none of his words, and nothing of whose answer it was.

export const LEVELS = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8] as const;
/** Each start is a reply asked for, so a long answer with many pauses is given no more than these. */
const MOST_STARTS = 3;
/** Once a version has this many answers, no more are kept, so the table stays small. */
const KEPT = 1000;

/** For each level in turn: the milliseconds a start would have saved, and the starts that would have been wasted. */
export type Sooner = [savedMs: number, wasted: number][];

export interface Message {
  transcript?: unknown;
  end_of_turn_confidence?: unknown;
  audio_window_end?: unknown;
}

// Words that differ only in capitals or punctuation are the same words.
const same = (words: string) => words.toLowerCase().replace(/['’]/g, "").replace(/\p{P}/gu, " ").replace(/\s+/g, " ").trim();

/** Follows one answer. `hear` takes each of the model's messages; `ended` is asked once, after the one that ends the
 *  answer, and gives null where there is nothing to keep. */
export function follow() {
  let words = "", sureSaid = false, at: number | null = null;
  const levels = LEVELS.map((level) => ({ level, starts: 0, wasted: 0, standing: null as number | null }));
  return {
    hear(m: Message): void {
      at = typeof m.audio_window_end === "number" ? m.audio_window_end : null;
      const sure = typeof m.end_of_turn_confidence === "number" ? m.end_of_turn_confidence : null;
      if (sure !== null) sureSaid = true;
      if (typeof m.transcript === "string" && same(m.transcript) !== words) {
        words = same(m.transcript);
        for (const l of levels) if (l.standing !== null) { l.wasted++; l.standing = null; }
      }
      if (!words || sure === null || at === null) return;
      for (const l of levels)
        if (sure >= l.level && l.standing === null && l.starts < MOST_STARTS) { l.starts++; l.standing = at; }
    },
    ended(): Sooner | null {
      const end = at;
      if (!sureSaid || end === null) return null;
      return levels.map((l) => [l.standing === null ? 0 : Math.round((end - l.standing) * 1000), l.wasted]);
    },
  };
}

const TABLE = `CREATE TABLE IF NOT EXISTS early_starts (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  version TEXT    NOT NULL,
  levels  TEXT    NOT NULL
)`;

// The release deploys the Worker with no database step, so the Worker makes the table itself, as it does for the waits.
const made = new WeakSet<object>();
async function ensureSooner(db: D1Database): Promise<void> {
  if (made.has(db)) return;
  await db.prepare(TABLE).run();
  made.add(db);
}

export async function keepSooner(db: D1Database, version: string, sooner: Sooner): Promise<void> {
  await ensureSooner(db);
  await db
    .prepare("INSERT INTO early_starts (version, levels) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM early_starts WHERE version = ?1) < ?3")
    .bind(version, JSON.stringify(sooner), KEPT)
    .run();
}
