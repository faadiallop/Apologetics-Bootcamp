import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { fetchSurely } from "./fetch-rules.mjs";

// The new voice's model and voices, which the site serves itself. Until Dec 25, 2026 the page fetched them from Hugging
// Face, which sends the large ones from another host (us.aws.cdn.hf.co); on the owner's phone the download failed at
// once in two browsers, though huggingface.co itself opened there. Each file is fetched at a fixed commit, checked
// against its hash, and kept out of the repo.
const MODEL = "https://huggingface.co/gradium/phonon-31m-en/resolve/92741c5b07d085ff840e26fea8ce43110b87852f/";
const VOICES = "https://huggingface.co/gradium/phonon-voices/resolve/6eb682034a8b7ddf8b0cc14664975b93f1bcb403/voices/";
export const VOICE_FILES = [
  { url: MODEL + "model.q8.gguf", sha256: "a7d9aad2cd6dc66473f24a08bc6d2939030ef4d751ef82349361fbef3272dbae", parts: 3 },
  { url: MODEL + "tokenizer.json", sha256: "691a00068fa7b989f2f3e5ae5daa2d1a5bb319f2d5360deafcfb19a8bb6e7936" },
  { url: MODEL + "config.json", sha256: "b5d0f88353638370d94035b7d73d7d6577c0554d78f8d7ecfd40490aae39ae85" },
  { url: VOICES + "qIxlZ7Ei8KvWlyQH.safetensors", sha256: "6e04b84d3ae8751b22bca0a4f63936f9cb648f4f2182b2d0788071ea1c0b68a1" },
  { url: VOICES + "d9XCyhjo4JhkHF1d.safetensors", sha256: "eab20e4f159b48cfbc01b1885804e24f681f80e7a64f909182763a4e3361bee8" },
  { url: VOICES + "bXwrkHhURL1VFJdG.safetensors", sha256: "a879938aa9a2df0a8220bdadef88137929f71e887bd91e7db205bd5fa11661d2" },
];
// Cloudflare serves no asset over 25 MiB, so the model is cut into parts, which the page puts together again.
export const PART_BYTES = 24 * 1024 * 1024;

// Under the start of the model's commit, which is also in the page's VOICE_VERSION.
export const OUT = new URL(`../public/voice-files/${MODEL.match(/resolve\/(.{7})/)[1]}/`, import.meta.url);
const NOTICE = `The files here are Phonon 31M and three of its voices, by Gradium, under the Apache License 2.0 (LICENSE-APACHE):
https://huggingface.co/gradium/phonon-31m-en and https://huggingface.co/gradium/phonon-voices
model.q8.gguf is cut into parts, to be joined in order. Nothing else in them is changed.
`;

export const partsOf = ({ url, parts }) => {
  const name = url.split("/").pop();
  return parts ? Array.from({ length: parts }, (_, i) => `${name}.${i + 1}`) : [name];
};
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function held(file, out) {
  try { return hash(Buffer.concat(await Promise.all(partsOf(file).map((name) => readFile(new URL(name, out)))))) === file.sha256; }
  catch { return false; }
}

export async function fetchVoice(files = VOICE_FILES, out = OUT) {
  await mkdir(out, { recursive: true });
  for (const file of files) {
    if (await held(file, out)) continue;
    const bytes = await fetchSurely("a file of the new voice", file.url, async (res) => Buffer.from(await res.arrayBuffer()), 120_000);
    if (hash(bytes) !== file.sha256) throw new Error(`what came from ${file.url} is not the file this site was tried with`);
    const names = partsOf(file);
    if (Math.max(1, Math.ceil(bytes.length / PART_BYTES)) !== names.length) throw new Error(`${file.url} does not fit in ${names.length} parts`);
    for (const [i, name] of names.entries()) {
      const at = new URL(name, out);
      await writeFile(new URL(`${name}.partly`, out), bytes.subarray(i * PART_BYTES, (i + 1) * PART_BYTES));
      await rename(new URL(`${name}.partly`, out), at);
    }
  }
  await copyFile(new URL("../node_modules/phonon-tts/LICENSE-APACHE", import.meta.url), new URL("LICENSE-APACHE", out));
  await writeFile(new URL("NOTICE.txt", out), NOTICE);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await fetchVoice();
