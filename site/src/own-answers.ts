// Each answer the coach gave of his own, where no row of the bank answered the stalled moment, is kept for the owner to
// read (blueprint #511, D5, C23, C24): the date, the group, the member's line, the answer, the line to say, and the rows
// and verses it rests on. Nothing of the trainee's goes with it: not his lines, his name or his account.

export const OWN_ANSWERS_TABLE = [
  `CREATE TABLE IF NOT EXISTS own_answers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  day         TEXT    NOT NULL,
  grp         TEXT    NOT NULL,
  member_line TEXT    NOT NULL,
  answer      TEXT    NOT NULL,
  try_saying  TEXT    NOT NULL,
  rests_on    TEXT    NOT NULL
)`,
];

// The release deploys the Worker with no database step, so the Worker makes the table itself, as it does for sittings.
const made = new WeakSet<object>();
export async function ensureOwnAnswers(db: D1Database): Promise<void> {
  if (made.has(db)) return;
  await db.batch(OWN_ANSWERS_TABLE.map((sql) => db.prepare(sql)));
  made.add(db);
}

/** What the ending hands over of an answer of his own: the moment as the member said it, the answer, the words to say,
 *  and what it rests on, one to a line. */
export interface OwnKept {
  member_line: string;
  answer: string;
  try_saying: string;
  rests_on: string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The member's line with each name the trainee has (his account's and those he gave) taken out, with the comma that set it off. */
export function withoutNames(line: string, names: string[]): string {
  let out = line;
  for (const name of names.filter((n) => n.trim())) {
    const n = escape(name.trim());
    out = out
      .replace(new RegExp(`(^|[.?!]\\s+)${n},\\s*`, "gi"), "$1")
      .replace(new RegExp(`\\s*,\\s*${n}(?![\\p{L}])`, "giu"), "")
      .replace(new RegExp(`(?<![\\p{L}])${n}(?![\\p{L}])\\s*`, "giu"), "");
  }
  return out.replace(/\s+/g, " ").replace(/\s+([,.?!])/g, "$1").replace(/^[a-z]/, (c) => c.toUpperCase()).trim();
}

export function keepOwnAnswer(db: D1Database, day: string, group: string, own: OwnKept): D1PreparedStatement {
  return db
    .prepare("INSERT INTO own_answers (day, grp, member_line, answer, try_saying, rests_on) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(day, group, own.member_line, own.answer, own.try_saying, own.rests_on);
}

export interface OwnAnswerRow {
  day: string;
  group: string;
  member_line: string;
  answer: string;
  try_saying: string;
  rests_on: string;
}

/** The newest hundred, newest first. */
export async function newestOwnAnswers(db: D1Database): Promise<OwnAnswerRow[]> {
  await ensureOwnAnswers(db);
  const rows = await db
    .prepare("SELECT day, grp, member_line, answer, try_saying, rests_on FROM own_answers ORDER BY id DESC LIMIT 100")
    .all<{ day: string; grp: string; member_line: string; answer: string; try_saying: string; rests_on: string }>();
  return rows.results.map(({ grp, ...rest }) => ({ day: rest.day, group: grp, member_line: rest.member_line, answer: rest.answer, try_saying: rest.try_saying, rests_on: rest.rests_on }));
}
