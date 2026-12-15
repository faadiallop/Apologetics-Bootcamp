// Version 2: each round is a row of its own; the counts are worked out from the rows on reading.
import { fromResults } from "./rules.mjs";
export const name = "A table of rounds";
export async function setUp(db) {
  await db.exec("CREATE TABLE rounds (user_id TEXT, grp TEXT, drill TEXT, ended_at INTEGER, result TEXT)");
}
export async function record(db, round, at) {
  await db.prepare("INSERT INTO rounds VALUES ('u','islam',?,?,?)").bind(round.drill, at, round.result).run();
}
export async function progress(db, drill) {
  const { results } = await db.prepare("SELECT result FROM rounds WHERE user_id='u' AND grp='islam' AND drill=? AND result != 'left' ORDER BY ended_at").bind(drill).all();
  return { ...fromResults(drill, results.map((r) => r.result === "pass")), olderSetsKept: true };
}
