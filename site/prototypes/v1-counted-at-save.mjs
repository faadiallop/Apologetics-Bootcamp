// Version 1: the Worker counts at each save. The card holds the counts and the current set's rounds only.
import { BY_SETS, needed } from "./rules.mjs";
export const name = "Counted at each save";
export async function setUp(db) {
  await db.exec("CREATE TABLE cards (user_id TEXT, grp TEXT, saved_at INTEGER, fields TEXT)");
}
async function card(db) {
  const row = await db.prepare("SELECT fields FROM cards ORDER BY saved_at DESC LIMIT 1").first();
  return row ? JSON.parse(row.fields) : { tactics: {} };
}
export async function record(db, round, at) {
  if (round.result === "left") return; // not counted
  const f = await card(db);
  const t = f.tactics[round.drill] ?? { passes_in_row: 0, sets_in_row: 0, set_rounds: [] };
  const pass = round.result === "pass";
  if (BY_SETS.includes(round.drill)) {
    t.set_rounds = [...t.set_rounds, pass];
    if (t.set_rounds.length === 3) {
      t.sets_in_row = t.set_rounds.filter(Boolean).length >= 2 ? t.sets_in_row + 1 : 0;
      t.last_set = t.set_rounds;
      t.set_rounds = [];
    }
  } else t.passes_in_row = pass ? t.passes_in_row + 1 : 0;
  f.tactics[round.drill] = t;
  await db.prepare("INSERT INTO cards VALUES ('u','islam',?,?)").bind(at, JSON.stringify(f)).run();
}
export async function progress(db, drill) {
  const t = (await card(db)).tactics[drill];
  if (!BY_SETS.includes(drill)) return { by: "rounds", inRow: t.passes_in_row, needed: needed(drill), cleared: t.passes_in_row >= needed(drill) };
  // Only the set just closed and the one under way are kept, so the panel can show no older set.
  return { by: "sets", inRow: t.sets_in_row, needed: 3, cleared: t.sets_in_row >= 3, sets: t.last_set ? [t.last_set] : [], current: t.set_rounds, olderSetsKept: false };
}
