import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const S = "C:/Users/Faa Diallo/proof-new/site/", R = "C:/Users/Faa Diallo/practice-runs/";
const { conversationLines } = await import(pathToFileURL(S + "src/point-check.ts").href);
const { pointPlace, nearestPlace, markPoint } = await import(pathToFileURL(S + "src/ending-parts.mjs").href);
const { cases } = JSON.parse(readFileSync(S + "rounds/point-check-cases.json", "utf8"));
const want = ["disfellowshipped", "'we all'", "Ezekiel 18", "foundation of living", "'our' is the nations", "righteous remnant", "gates of hell means"];
for (const c of cases.filter((c) => want.some((w) => c.point.includes(w)))) {
  const t = JSON.parse(readFileSync(`${R}${c.run}/${c.file ?? c.group}.json`, "utf8")).transcript.filter((l) => ["trainee", "site"].includes(l.speaker));
  const last = t.map((l) => l.speaker).lastIndexOf("site");
  const lines = conversationLines(t.filter((_, i) => i !== last).map((l) => ({ role: l.speaker === "trainee" ? "user" : "assistant", content: l.text })));
  const exact = pointPlace(c.point, lines), p = exact ?? nearestPlace(c.point, lines);
  console.log(`\n### ${c.group} ${c.run}: "${c.point}" label ${c.answered}; ${exact ? "exact" : "nearest"} line ${p?.at + 1} of ${lines.length}`);
  if (p) lines.slice(p.at, p.at + 3).forEach((l, i) => console.log("  " + (i ? l : markPoint(lines, p.at, p.quote)[p.at]).slice(0, 700)));
}
