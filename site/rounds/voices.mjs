import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const server = createServer((req, res) => {
  const p = join(publicDir, new URL(req.url, "http://x").pathname.replace(/\/$/, "/index.html"));
  if (!existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(readFileSync(p));
}).listen(0);
const BASE = `http://localhost:${server.address().port}/index.html`;

const V = (name, lang, isDefault = false, voiceURI = name) => ({ name, lang, default: isDefault, voiceURI, localService: true });
const edge = [
  V("Microsoft David - English (United States)", "en-US", true),
  V("Microsoft Zira - English (United States)", "en-US"),
  V("Microsoft Natasha Online (Natural) - English (Australia)", "en-AU"),
  V("Microsoft Libby Online (Natural) - English (United Kingdom)", "en-GB"),
  V("Microsoft Ryan Online (Natural) - English (United Kingdom)", "en-GB"),
  V("Microsoft Ana Online (Natural) - English (United States)", "en-US"),
  V("Microsoft Aria Online (Natural) - English (United States)", "en-US"),
  V("Microsoft AndrewMultilingual Online (Natural) - English (United States)", "en-US"),
  V("Microsoft Andrew Online (Natural) - English (United States)", "en-US"),
  V("Microsoft Ava Online (Natural) - English (United States)", "en-US"),
  V("Microsoft Guy Online (Natural) - English (United States)", "en-US"),
];
const chromeWindows = [
  V("Microsoft David - English (United States)", "en-US", true),
  V("Microsoft Mark - English (United States)", "en-US"),
  V("Microsoft Zira - English (United States)", "en-US"),
  V("Google Deutsch", "de-DE"),
  V("Google US English", "en-US"),
  V("Google UK English Female", "en-GB"),
  V("Google UK English Male", "en-GB"),
];
const macNoDownloads = [
  V("Albert", "en-US", false, "com.apple.speech.synthesis.voice.Albert"),
  V("Bad News", "en-US", false, "com.apple.speech.synthesis.voice.BadNews"),
  V("Daniel", "en-GB", false, "com.apple.voice.compact.en-GB.Daniel"),
  V("Eddy (English (US))", "en-US", false, "com.apple.eloquence.en-US.Eddy"),
  V("Samantha", "en-US", true, "com.apple.voice.compact.en-US.Samantha"),
  V("Zarvox", "en-US", false, "com.apple.speech.synthesis.voice.Zarvox"),
];
const iphoneWithDownloads = [
  V("Daniel", "en-GB", false, "com.apple.voice.compact.en-GB.Daniel"),
  V("Evan (Enhanced)", "en-US", false, "com.apple.voice.enhanced.en-US.Evan"),
  V("Samantha", "en-US", true, "com.apple.voice.compact.en-US.Samantha"),
  V("Zoe (Premium)", "en-US", false, "com.apple.voice.premium.en-US.Zoe"),
];
const android = [
  V("English United Kingdom", "en_GB", false),
  V("English United States", "en_US", true),
  V("Français France", "fr_FR"),
];

const cases = [
  { name: "Edge: Andrew, not the first natural voice listed", voices: edge, lang: "en-US", want: "Microsoft AndrewMultilingual Online (Natural) - English (United States)", member: "Microsoft Ava Online (Natural) - English (United States)" },
  { name: "Edge, a trainee in Britain: still Andrew, the newest", voices: edge, lang: "en-GB", want: "Microsoft AndrewMultilingual Online (Natural) - English (United States)", member: "Microsoft Ava Online (Natural) - English (United States)" },
  { name: "Edge without its newest voices: never the child voice", voices: edge.filter((v) => !/Andrew|Ava/.test(v.name)), lang: "en-US", want: "Microsoft Aria Online (Natural) - English (United States)", member: "Microsoft Guy Online (Natural) - English (United States)" },
  { name: "Chrome on Windows: Google's voice, not the system's", voices: chromeWindows, lang: "en-US", want: "Google US English", member: "Google UK English Female" },
  { name: "Chrome on Windows, a trainee in Britain: Google UK", voices: chromeWindows, lang: "en-GB", want: "Google UK English Female", member: "Google UK English Male" },
  { name: "Mac with nothing downloaded: Samantha, not Albert", voices: macNoDownloads, lang: "en-US", want: "Samantha", member: "Daniel" },
  { name: "iPhone with voices downloaded: Premium first", voices: iphoneWithDownloads, lang: "en-US", want: "Zoe (Premium)", member: "Evan (Enhanced)" },
  { name: "Android: the voice the trainee set as his default", voices: android, lang: "en-GB", want: "English United States", member: "English United Kingdom" },
  { name: "No voices yet: none, and the browser's own is used", voices: [], lang: "en-US", want: null, member: null },
];

const browser = await chromium.launch();
let failed = 0;
for (const c of cases) {
  const context = await browser.newContext({ locale: c.lang });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript((voices) => {
    Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => voices });
  }, c.voices);
  await page.goto(BASE);
  const got = await page.evaluate(() => (pickVoice() || { name: null }).name);
  const member = await page.evaluate(() => { const coach = pickVoice(); return (coach && pickVoice(coach) || { name: null }).name; });
  const ok = got === c.want && member === c.member;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.name}\n      got:  ${JSON.stringify([got, member])}${ok ? "" : "\n      want: " + JSON.stringify([c.want, c.member])}`);
  await context.close();
}
// C29: who speaks for whom, heard from the page as it says a reply that brings a member in.
const BRIAN = V("Microsoft Brian Online (Natural) - English (United States)", "en-US");
const ANDREW = "Microsoft AndrewMultilingual Online (Natural) - English (United States)";
const AVA = "Microsoft Ava Online (Natural) - English (United States)";
const withBrian = [BRIAN, ...edge];
const HIS_OR_HERS = { woman: "You're at a bus stop, and a woman waits there. Here's Amina.", man: "You're at a bus stop, and a man waits there. Here's Yusuf." };
const reply = (who) => `${HIS_OR_HERS[who]} <member>Excuse me.</member>`;
const members = [
  { name: "C29: on Edge the coach stays Andrew, though Brian is listed first, and a woman is Ava", voices: withBrian, who: "woman", want: [ANDREW, AVA] },
  { name: "C29: on Edge a man is Brian", voices: withBrian, who: "man", want: [ANDREW, BRIAN.name] },
  { name: "C29: on Edge without Brian, a man's voice is chosen as before", voices: edge, who: "man", want: [ANDREW, AVA] },
  { name: "C29: on Edge without Ava, a woman's voice is chosen as before", voices: withBrian.filter((v) => !/Ava/.test(v.name)), who: "woman", want: [ANDREW, BRIAN.name] },
  { name: "C29: elsewhere a woman's voice is chosen as before", voices: chromeWindows, who: "woman", want: ["Google US English", "Google UK English Female"] },
  { name: "C29: elsewhere a man's voice is chosen as before", voices: chromeWindows, who: "man", want: ["Google US English", "Google UK English Female"] },
];
for (const c of members) {
  const context = await browser.newContext({ locale: "en-US" });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript((voices) => {
    window.__said = [];
    Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => voices });
    Object.defineProperty(window.speechSynthesis, "speak", { value: (u) => { window.__said.push(u.voice?.name ?? null); setTimeout(() => u.onend?.(), 0); } });
    // A real utterance takes only the browser's own voices.
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  }, c.voices);
  await page.goto(BASE);
  // The coach's two sentences of setup, then the member's one.
  const got = await page.evaluate(async (text) => { await say(text); return window.__said; }, reply(c.who));
  const heard = [...new Set(got.slice(0, -1)), got.at(-1)];
  const ok = JSON.stringify(heard) === JSON.stringify(c.want);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.name}${ok ? "" : "\n      got:  " + JSON.stringify(got) + "\n      want: " + JSON.stringify(c.want)}`);
  await context.close();
}
// The new voice, with a stand-in that notes who is asked to say each sentence, on a device that has it.
const NOTES = `export class PhononTTS {
  static async load() {
    return { sampleRate: 24000, dispose() {}, synth: async () => new Float32Array(48000),
      async *stream(text, { voice }) { window.__said.push(voice); yield new Float32Array(2400); } };
  }
}`;
for (const [who, want] of [["woman", "Hadley"], ["man", "Miles"]]) {
  const context = await browser.newContext({ locale: "en-US" });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript(() => {
    window.__said = [];
    Object.defineProperty(navigator, "gpu", { configurable: true, value: { requestAdapter: async () => ({}) } });
  });
  await page.route("https://huggingface.co/**", (route) => route.fulfill({ body: "voice bytes", headers: { "access-control-allow-origin": "*" } }));
  await page.route("**/voice/*/index.js", (route) => route.fulfill({ contentType: "text/javascript", body: NOTES }));
  await page.goto(BASE);
  await page.evaluate(async () => {
    const cache = await caches.open(VOICE_CACHE);
    for (const url of VOICE_FILES) await cache.put(url, new Response("voice bytes"));
    for (const [key, value] of [["voice-trial", "1"], ["voice-kept", VOICE_VERSION], ["voice-tried", VOICE_VERSION]]) localStorage.setItem(key, value);
  });
  await page.reload();
  await page.waitForFunction(() => !document.getElementById("voice-foot").hidden);
  await page.evaluate((text) => { say(text); }, reply(who));
  await page.waitForFunction(() => window.__said.length >= 3, null, { timeout: 8000 }).catch(() => {});
  const got = await page.evaluate(() => window.__said);
  const ok = JSON.stringify(got) === JSON.stringify(["Preston", "Preston", want]);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  C29: in the new voice a ${who} is ${want}${ok ? "" : "\n      got:  " + JSON.stringify(got)}`);
  await context.close();
}
// C6: who is offered the new voice. `list` is what the browser's list of voices holds, `after` how many
// milliseconds it takes to come (never, if null), and `toAll` stands for the site offering the voice to everyone.
const PLAIN = chromeWindows, NATURAL = edge, PREMIUM = iphoneWithDownloads;
const NEURAL = [V("Azure Neural en-US", "en-US", true)];
const offers = [
  { name: "C6: offered to everyone, a browser with plain voices is offered it", list: PLAIN, toAll: true, want: true },
  { name: "C6: a browser whose best voice is natural is not", list: NATURAL, toAll: true, want: false },
  { name: "C6: nor one whose best is neural", list: NEURAL, toAll: true, want: false },
  { name: "C6: nor one whose best is premium", list: PREMIUM, toAll: true, want: false },
  { name: "C6: the trial link offers it where the voices are natural", list: NATURAL, search: "?voice=new", want: true },
  { name: "C6: a browser without WebGPU is never offered it", list: PLAIN, search: "?voice=new", toAll: true, gpu: false, want: false },
  { name: "C6: a natural list that comes late is waited for", list: NATURAL, after: 1500, toAll: true, want: false },
  { name: "C6: a plain list that comes late is waited for", list: PLAIN, after: 1500, toAll: true, want: true },
  { name: "C6: with no list, the page decides after three seconds", list: [], after: null, toAll: true, want: true, notBefore: 2500 },
];
for (const c of offers) {
  const context = await browser.newContext({ locale: "en-US" });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript(({ list, after, gpu }) => {
    let come = after === undefined;
    Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => (come ? list : []) });
    Object.defineProperty(navigator, "gpu", { configurable: true, value: gpu === false ? undefined : { requestAdapter: async () => ({}) } });
    window.__bring = () => { come = true; speechSynthesis.dispatchEvent(new Event("voiceschanged")); };
  }, c);
  await page.goto(BASE + (c.search ?? ""));
  const offered = () => page.evaluate(() => /more human voices/.test(document.getElementById("voice-home")?.textContent ?? ""));
  const began = Date.now();
  await page.evaluate((toAll) => { if (toAll) { offeredToAll = true; decideVoice(); } }, c.toAll);
  let early = false;
  if (c.after !== undefined) {
    await page.waitForTimeout(c.after ?? c.notBefore);
    early = await offered();
    if (c.after !== null) await page.evaluate(() => window.__bring());
  }
  await page.waitForTimeout(c.after === null ? 3600 - (Date.now() - began) : 300);
  const got = await offered();
  const ok = got === c.want && !early;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.name}${ok ? "" : "\n      got:  " + JSON.stringify({ offered: got, early })}`);
  await context.close();
}
// C7: the silent try, with a stand-in for the voice. The stand-in takes `takes[n]` milliseconds to make the n-th
// sentence asked of it, each sentence lasting two seconds; `hide` hides the page during that sentence.
const STAND_IN = `export class PhononTTS {
  static async load(options) {
    window.__loads.push(options);
    return { sampleRate: 24000, dispose() {}, async synth(text) {
      const n = window.__made.push(text) - 1;
      if (n === window.__hide) { window.__setHidden(true); setTimeout(() => window.__setHidden(false), window.__plan[n] + 200); }
      await new Promise((r) => setTimeout(r, window.__plan[n] ?? 0));
      return new Float32Array(48000);
    } };
  }
}`;
const tries = [
  { name: "C7: a second sentence made in under half the time it lasts keeps the voice", takes: [10, 600], kept: true, made: 2 },
  { name: "C7: only the second sentence is timed", takes: [1600, 100], kept: true, made: 2 },
  { name: "C7: one that takes more than half removes the files", takes: [10, 1400], kept: false, made: 2 },
  { name: "C7: a try during which the page was hidden doesn't count, and is made again", takes: [10, 1400, 10, 100], hide: 1, kept: true, made: 4 },
];
for (const c of tries) {
  const context = await browser.newContext({ locale: "en-US" });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript(({ takes, hide }) => {
    Object.defineProperty(navigator, "gpu", { configurable: true, value: { requestAdapter: async () => ({}) } });
    Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => [{ name: "Microsoft David", lang: "en-US", voiceURI: "david", default: true }] });
    Object.assign(window, { __plan: takes, __hide: hide, __loads: [], __made: [], __played: 0 });
    const speak = speechSynthesis.speak.bind(speechSynthesis);
    speechSynthesis.speak = (u) => { window.__played++; speak(u); };
    for (const name of ["AudioContext", "Audio"]) window[name] = class { constructor() { window.__played++; } };
    let hidden = false;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    window.__setHidden = (to) => { hidden = to; document.dispatchEvent(new Event("visibilitychange")); };
  }, c);
  await page.route("https://huggingface.co/**", (route) => route.fulfill({ body: "voice bytes", headers: { "access-control-allow-origin": "*" } }));
  await page.route("**/voice/*/index.js", (route) => route.fulfill({ contentType: "text/javascript", body: STAND_IN }));
  await page.goto(BASE + "?voice=new");
  const see = () => page.evaluate(async () => ({
    offered: /more human voices/.test(document.getElementById("voice-home").textContent),
    stored: (await caches.has("phonon-tts-v1")) ? (await (await caches.open("phonon-tts-v1")).keys()).length : 0,
    made: window.__made.length, played: window.__played,
  }));
  await page.locator('#voice-home [data-voice="get"]').evaluate((b) => b.click());
  await page.waitForFunction((n) => window.__made.length >= n, c.made, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(2000);
  const got = await see();
  let ok = got.made === c.made && got.played === 0 && got.stored === (c.kept ? 6 : 0) && !got.offered;
  if (!c.kept) {
    await page.reload();
    await page.waitForTimeout(500);
    const later = await see();
    ok = ok && !later.offered && later.stored === 0;
    got.offeredLater = later.offered;
  }
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.name}${ok ? "" : "\n      got:  " + JSON.stringify(got)}`);
  await context.close();
}
await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
