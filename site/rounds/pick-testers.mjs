// Which tester rounds a run trains as, from what the run was asked for.
//
// "all" or "true" (what a release passes) means every tester; blank, "none" or "false" means
// none; anything else is tester names, such as "zealous,arguer", which are the file names in
// rounds/testers/ without ".md". An unknown name is an error, so a typo never spends a run on
// the wrong testers or on none.
//
// Usage, from site/: node rounds/pick-testers.mjs "zealous,arguer"
// prints one round file a line, or exits 1 with the reason.

import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** The tester names in a list of file names: every .md file but README. */
export function testerNames(files) {
  return files.filter((f) => f.endsWith(".md") && f !== "README.md").map((f) => f.slice(0, -3)).sort();
}

/** { names } to train as, in the order asked, or { error }. */
export function pickTesters(asked, known) {
  const words = String(asked ?? "").split(/[\s,]+/).map((w) => w.trim().toLowerCase()).filter(Boolean);
  if (words.length === 0 || (words.length === 1 && ["none", "false"].includes(words[0]))) return { names: [] };
  if (words.length === 1 && ["all", "true"].includes(words[0])) return { names: [...known] };
  const unknown = words.filter((w) => !known.includes(w));
  if (unknown.length) return { error: `No tester named ${unknown.join(", ")}. The testers are: ${known.join(", ")}.` };
  return { names: [...new Set(words)] };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "testers");
  const { names, error } = pickTesters(process.argv[2], testerNames(readdirSync(dir)));
  if (error) {
    console.error(error);
    process.exit(1);
  }
  for (const name of names) console.log(`rounds/testers/${name}.md`);
}
