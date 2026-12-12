import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export function testerNames(files) {
  return files.filter((f) => f.endsWith(".md") && f !== "README.md").map((f) => f.slice(0, -3)).sort();
}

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
