// The voice the coach speaks with, checked in a real browser with a stand-in for each browser's list of
// voices. Each list below is the English voices that browser offers, in its own order, written down from
// its documentation and from what pages report of it; the names are what the page sees. The check
// fails when the page would pick a poorer voice than the best one on the list (pickVoice in public/index.html).
//
// Free: no model or Worker is used. Run from site/rounds: node voices.mjs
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

// [name, lang, default, voiceURI]; voiceURI is the name where the browser gives no other.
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

// The Spanish voices each browser offers, beside its English ones. A trainee who trains in Spanish
// hears a Spanish voice, a Latin American one before Spain's unless Spain is his own.
const edgeSpanish = [
  ...edge,
  V("Microsoft Helena - Spanish (Spain)", "es-ES"),
  V("Microsoft Alvaro Online (Natural) - Spanish (Spain)", "es-ES"),
  V("Microsoft Dalia Online (Natural) - Spanish (Mexico)", "es-MX"),
  V("Microsoft Jorge Online (Natural) - Spanish (Mexico)", "es-MX"),
];
const chromeWindowsSpanish = [
  ...chromeWindows,
  V("Microsoft Sabina - Spanish (Mexico)", "es-MX"),
  V("Google español", "es-ES"),
  V("Google español de Estados Unidos", "es-US"),
];
const iphoneSpanish = [
  ...iphoneWithDownloads,
  V("Mónica", "es-ES", false, "com.apple.voice.compact.es-ES.Monica"),
  V("Paulina", "es-MX", false, "com.apple.voice.compact.es-MX.Paulina"),
  V("Paulina (Enhanced)", "es-MX", false, "com.apple.voice.enhanced.es-MX.Paulina"),
];
const cases = [
  { name: "Edge: Andrew, not the first natural voice listed", voices: edge, lang: "en-US", want: "Microsoft AndrewMultilingual Online (Natural) - English (United States)" },
  { name: "Edge, a trainee in Britain: still Andrew, the newest", voices: edge, lang: "en-GB", want: "Microsoft AndrewMultilingual Online (Natural) - English (United States)" },
  { name: "Edge without its newest voices: never the child voice", voices: edge.filter((v) => !/Andrew|Ava/.test(v.name)), lang: "en-US", want: "Microsoft Aria Online (Natural) - English (United States)" },
  { name: "Chrome on Windows: Google's voice, not the system's", voices: chromeWindows, lang: "en-US", want: "Google US English" },
  { name: "Chrome on Windows, a trainee in Britain: Google UK", voices: chromeWindows, lang: "en-GB", want: "Google UK English Female" },
  { name: "Mac with nothing downloaded: Samantha, not Albert", voices: macNoDownloads, lang: "en-US", want: "Samantha" },
  { name: "iPhone with voices downloaded: Premium first", voices: iphoneWithDownloads, lang: "en-US", want: "Zoe (Premium)" },
  { name: "Android: the voice the trainee set as his default", voices: android, lang: "en-GB", want: "English United States" },
  { name: "No voices yet: none, and the browser's own is used", voices: [], lang: "en-US", want: null },
  { name: "Spanish on Edge: a natural Latin American voice, not Spain's or an English one", voices: edgeSpanish, lang: "en-US", language: "es", want: "Microsoft Dalia Online (Natural) - Spanish (Mexico)" },
  { name: "Spanish on Edge, a trainee in Spain: Spain's natural voice", voices: edgeSpanish, lang: "es-ES", language: "es", want: "Microsoft Alvaro Online (Natural) - Spanish (Spain)" },
  { name: "Spanish on Chrome on Windows: Google's Latin American voice", voices: chromeWindowsSpanish, lang: "en-US", language: "es", want: "Google español de Estados Unidos" },
  { name: "Spanish on an iPhone: the Enhanced voice", voices: iphoneSpanish, lang: "en-US", language: "es", want: "Paulina (Enhanced)" },
  { name: "Spanish with no Spanish voice: none, and the browser's own is used", voices: edge, lang: "en-US", language: "es", want: null },
  { name: "English chosen on Edge with Spanish voices too: still Andrew", voices: edgeSpanish, lang: "es-MX", language: "en", want: "Microsoft AndrewMultilingual Online (Natural) - English (United States)" },
];

const browser = await chromium.launch();
let failed = 0;
for (const c of cases) {
  const context = await browser.newContext({ locale: c.lang });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript(([voices, language]) => {
    Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => voices });
    // The language he chose on the group sheet, kept as the page keeps it.
    if (language) localStorage.setItem("language", language);
  }, [c.voices, c.language]);
  await page.goto(BASE);
  const got = await page.evaluate(() => (pickVoice() || { name: null }).name);
  const ok = got === c.want;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.name}\n      got:  ${JSON.stringify(got)}${ok ? "" : "\n      want: " + JSON.stringify(c.want)}`);
  await context.close();
}
await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
