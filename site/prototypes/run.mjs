import { mkdirSync, writeFileSync } from "node:fs";
import { ROUNDS } from "./log.mjs";
import { freshDb } from "./db.mjs";
import { row, page } from "./panel.mjs";
const versions = [await import("./v1-counted-at-save.mjs"), await import("./v2-rounds-table.mjs"), await import("./v3-results-on-card.mjs")];
mkdirSync(new URL("./out/", import.meta.url), { recursive: true });
for (const [i, v] of versions.entries()) {
  const { mf, db } = await freshDb();
  await v.setUp(db);
  let at = 1;
  for (const r of ROUNDS) await v.record(db, r, at++);
  const q = await v.progress(db, "questions_that_make_the_point");
  const f = await v.progress(db, "finding_the_flaws");
  console.log(`v${i + 1} ${v.name}`);
  console.log(`  questions that make the point: ${q.inRow} of ${q.needed} in a row, cleared: ${q.cleared}`);
  console.log(`  finding the flaws: ${f.inRow} of 3 sets in a row; closed sets shown: ${JSON.stringify(f.sets)}; this set: ${JSON.stringify(f.current)}`);
  const html = page(v.name, row("Questions that make the point", q) + row("Finding the flaws", f), `Replayed: the ${ROUNDS.length} rounds of the Dec 14–15 Islam session, the last one left part-way.`);
  writeFileSync(new URL(`./out/v${i + 1}.html`, import.meta.url), html);
  await mf.dispose();
}
