import { mkdir, writeFile } from "node:fs/promises";

const URL_ =
  "https://raw.githubusercontent.com/faadiallop/foundations/main/plugins/thought-and-word/skills/thought-and-word-rules/SKILL.md";
const OUT = new URL("../fetched/thought-and-word-rules.md", import.meta.url);

const res = await fetch(URL_);
if (!res.ok) throw new Error(`could not fetch the rules index: ${res.status} from ${URL_}`);
const text = await res.text();
if (!text.includes("# Thought-and-Word Rules")) throw new Error(`what came from ${URL_} is not the rules index`);
await mkdir(new URL("./", OUT), { recursive: true });
await writeFile(OUT, text);
