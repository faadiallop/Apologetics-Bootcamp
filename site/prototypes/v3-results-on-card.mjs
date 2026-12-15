// Version 3: the card keeps each tactic's results as a list; the counts are worked out from it on reading.
import { fromResults } from "./rules.mjs";
export const name = "Results kept on the card";
export async function setUp(db) {
  await db.exec("CREATE TABLE cards (user_id TEXT, grp TEXT, saved_at INTEGER, fields TEXT)");
}
async function card(db) {
  const row = await db.prepare("SELECT fields FROM cards ORDER BY saved_at DESC LIMIT 1").first();
  return row ? JSON.parse(row.fields) : { tactics: {} };
}
export async function record(db, round, at) {
  if (round.result === "left") return;
  const f = await card(db);
  const t = f.tactics[round.drill] ?? { results: [] };
  t.results = [...t.results, round.result === "pass"];
  f.tactics[round.drill] = t;
  await db.prepare("INSERT INTO cards VALUES ('u','islam',?,?)").bind(at, JSON.stringify(f)).run();
}
export async function progress(db, drill) {
  const t = (await card(db)).tactics[drill] ?? { results: [] };
  return { ...fromResults(drill, t.results), olderSetsKept: true };
}
