// The real new voice (blueprint #537) in a real browser, run by hand: the program and the files, about 67 MB,
// that the site serves, downloaded by the page as a trainee's tap does it. Each of the voices says a sentence, and the time to the first sound
// and how many times faster than speech it was made are printed. Nothing is played. It runs on the graphics
// chip where the browser offers one, and on the processor otherwise, and says which.
//   (cd .. && node scripts/fetch-rules.mjs && node scripts/fetch-voice.mjs)   (once, to put both in public/)
//   node real-voice.mjs
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm" };
// The two headers the site serves the page with (public/_headers).
const ISOLATED = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "credentialless" };
const server = createServer((req, res) => {
  const p = join(publicDir, new URL(req.url, "http://x").pathname.replace(/\/$/, "/index.html"));
  if (!existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { ...ISOLATED, "content-type": TYPES[extname(p)] ?? "text/plain" });
  res.end(readFileSync(p));
}).listen(0);

const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu"] });
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  const got = await page.evaluate(async () => {
    const { PhononTTS } = await window.importVoice(VOICE_PROGRAM);
    let began = performance.now();
    await storeVoice(new AbortController().signal);
    const tts = await PhononTTS.load({ lang: "en", model: VOICE_SPEC, voices: [COACH_VOICE, WOMAN_VOICE, MAN_VOICE], device: "auto", threads: VOICE_CORES });
    const load = (performance.now() - began) / 1000;
    // The first sentence a device makes pays for its warming up, as the page's silent try has it.
    await tts.synth("Good morning.");
    const said = [];
    for (const [who, voice, text] of [
      ["the coach", COACH_VOICE, "Good morning, and welcome to the boot camp. Who will you speak with today?"],
      ["a man", MAN_VOICE, "Peace, my friend. Sit down and tell me what you believe about God."],
      ["a woman", WOMAN_VOICE, "Excuse me, is that a Bible? My brother says parts of it were added."],
    ]) {
      began = performance.now();
      let first = null, samples = 0;
      for await (const pcm of tts.stream(text, { voice })) {
        first ??= performance.now() - began;
        samples += pcm.length;
      }
      const made = (performance.now() - began) / 1000, lasts = samples / tts.sampleRate;
      said.push({ who, voice, first: Math.round(first), lasts, made });
    }
    return { load, device: tts.device, why: tts.deviceReason, threads: tts.threads, said };
  });
  console.log(`Downloaded and started in ${got.load.toFixed(1)} s. Runs on: ${got.device === "webgpu" ? "the graphics chip (WebGPU)" : `the processor only, ${got.threads} thread(s)`} (${got.why}).`);
  for (const s of got.said) {
    console.log(`${s.voice} (${s.who}): first sound after ${s.first} ms; ${s.lasts.toFixed(2)} s of speech made in ${s.made.toFixed(2)} s, ${(s.lasts / s.made).toFixed(2)} times faster than speech.`);
  }
  if (got.said.some((s) => !(s.lasts > 0.5))) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
