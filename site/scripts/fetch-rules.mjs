import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// The thought-and-word rules index, at the foundations commit measure/pins.json names, so that the site
// and the tests that release it have the same rules. The pin moves only by a pull request (the owner,
// Dec 21, 2026; before it, the site took foundations' main at each deploy).
export function rulesUrl(pins) {
  if (!/^[0-9a-f]{40}$/.test(pins?.rules ?? "")) throw new Error("measure/pins.json names no rules commit");
  return `https://raw.githubusercontent.com/faadiallop/foundations/${pins.rules}/plugins/thought-and-word/skills/thought-and-word-rules/SKILL.md`;
}

const PINS = new URL("../../measure/pins.json", import.meta.url);
const OUT = new URL("../fetched/thought-and-word-rules.md", import.meta.url);

// The new voice's program, which the site serves itself: copied with its licences from its npm package into
// the pages' folder, under its version, and not kept in the repo. The package's threaded build is left out:
// it runs only on a cross-origin isolated page, which the site is not.
const VOICE = new URL("../node_modules/phonon-tts/", import.meta.url);

async function copyVoice() {
  const { version } = JSON.parse(await readFile(new URL("package.json", VOICE), "utf8"));
  const out = new URL("../public/voice/", import.meta.url);
  await rm(out, { recursive: true, force: true });
  await cp(VOICE, new URL(`${version}/`, out), { recursive: true, filter: (from) => !from.includes("wasm-threads") });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const url = rulesUrl(JSON.parse(await readFile(PINS, "utf8")));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`could not fetch the rules index: ${res.status} from ${url}`);
  const text = await res.text();
  if (!text.includes("# Thought-and-Word Rules")) throw new Error(`what came from ${url} is not the rules index`);
  await mkdir(new URL("./", OUT), { recursive: true });
  await writeFile(OUT, text);
  await copyVoice();
}
