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
// the pages' folder, under its version, and not kept in the repo.
const VOICE = new URL("../node_modules/phonon-tts/", import.meta.url);

async function copyVoice() {
  const { version } = JSON.parse(await readFile(new URL("package.json", VOICE), "utf8"));
  const out = new URL("../public/voice/", import.meta.url);
  await rm(out, { recursive: true, force: true });
  await cp(VOICE, new URL(`${version}/`, out), { recursive: true });
}

// GitHub refuses a request now and then: too many of them from an address that its machines share, or a failure of its
// own. This script asked only once, and in release run 51769552166 the copy of the site never started in two tries of
// the rounds. Where a refusal may pass, it asks again, for up to five minutes: no sooner than GitHub says, a minute after
// "too many requests" where GitHub gives no time (its own advice), and otherwise after some seconds, then longer. What a
// commit holds never changes, so any other answer is final.
export const KEEPS_ASKING_MS = 5 * 60_000;

async function ask(url, read, limit) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(limit) });
    if (res.ok) return { given: await read(res) };
    const after = Number(res.headers.get("retry-after")) || (res.status === 429 ? 60 : 0);
    return { refusal: res.status, mayPass: after > 0 || res.status >= 500, after: after * 1000 };
  } catch (error) {
    // Refused at each of several addresses, the cause has no message of its own, only a code.
    return { refusal: error.cause?.message || error.cause?.code || error.message, mayPass: true, after: 0 };
  }
}

export async function fetchSurely(what, url, read, limit = 20_000) {
  const until = Date.now() + KEEPS_ASKING_MS;
  for (let pause = 5_000; ; pause = Math.min(pause * 2, 60_000)) {
    const { given, refusal, mayPass, after } = await ask(url, read, limit);
    if (given !== undefined) return given;
    const wait = Math.max(pause, after);
    if (!mayPass || Date.now() + wait > until) throw new Error(`could not fetch ${what}: ${refusal} from ${url}`);
    console.error(`${new URL(url).host} did not give ${what} (${refusal}). Asking again in ${wait / 1000} seconds.`);
    await new Promise((r) => setTimeout(r, wait));
  }
}

export async function fetchRules(url) {
  const text = await fetchSurely("the rules index", url, (res) => res.text());
  if (!text.includes("# Thought-and-Word Rules")) throw new Error(`what came from ${url} is not the rules index`);
  return text;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const text = await fetchRules(rulesUrl(JSON.parse(await readFile(PINS, "utf8"))));
  await mkdir(new URL("./", OUT), { recursive: true });
  await writeFile(OUT, text);
  await copyVoice();
}
