import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const S = "C:/Users/Faa Diallo/proof-new/site/", R = "C:/Users/Faa Diallo/practice-runs/";
const { conversationLines } = await import(pathToFileURL(S + "src/point-check.ts").href);
const { pointPlace, nearestPlace, markPoint } = await import(pathToFileURL(S + "src/ending-parts.mjs").href);
const { cases } = JSON.parse(readFileSync(S + "rounds/point-check-cases.json", "utf8"));
for (const c of cases) {
  const t = JSON.parse(readFileSync(`${R}${c.run}/${c.file ?? c.group}.json`, "utf8")).transcript.filter((l) => ["trainee", "site"].includes(l.speaker));
  const last = t.map((l) => l.speaker).lastIndexOf("site");
  const lines = conversationLines(t.filter((_, i) => i !== last).map((l) => ({ role: l.speaker === "trainee" ? "user" : "assistant", content: l.text })));
  const exact = pointPlace(c.point, lines), p = exact ?? nearestPlace(c.point, lines);
  const why = !p ? "NO PLACE" : exact ? "exact" : "nearest";
  console.log(`${why} line ${p ? p.at + 1 : "-"} of ${lines.length} | ${c.group} ${c.run} | label ${c.answered}${c.clear === false ? " unclear" : ""} ${c.confirmed_by ? "confirmed" : ""} | ${c.point.slice(0, 90)}`);
  if (!p) t.forEach((l, i) => { if (/we all|anointed Christians|decent\?|bearer of burdens/.test(l.text)) console.log(`   ${i === last ? "[LAST, left out] " : ""}${i + 1}. ${l.speaker}: ${l.text.slice(0, 600)}`); });
  if (/remnant could|disfellowshipped/.test(c.point)) lines.slice(p.at).filter((l, i) => !i || l.startsWith("Trainee")).forEach((l) => console.log("   " + l.slice(0, 450)));
}
