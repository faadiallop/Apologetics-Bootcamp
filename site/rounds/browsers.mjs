// The page must never be left showing only the bars. In DuckDuckGo for Android it was: that browser
// has no speechSynthesis, the script stopped at its first use of it, and neither the sign-in sheet
// nor the line saying the browser can't train was ever shown. bare-browser.mjs tries that one browser
// in Chromium; this tries every feature the page uses, in both engines, at four screen sizes.
//
// Each engine Playwright has (Chromium, as in Chrome, Edge, Brave, Opera, Vivaldi and Samsung
// Internet; WebKit, as in Safari and every browser on an iPhone) loads the page at several screen
// sizes, once as it is and once with each feature it uses taken away. Every time, the page must
// raise no error and show, wholly on screen, the sign-in sheet if the browser has all it needs to
// train, or else the line that says it can't train here.
//
// Free: no model or Worker is used. Run from site/rounds: node browsers.mjs
// Needs: npx playwright install chromium webkit
import { chromium, webkit } from "playwright";
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const server = createServer((req, res) => {
  const p = join(publicDir, new URL(req.url, "http://x").pathname.replace(/\/$/, "/index.html"));
  if (!existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": extname(p) === ".html" ? "text/html" : "text/plain" });
  res.end(readFileSync(p));
}).listen(0);
const BASE = `http://localhost:${server.address().port}/index.html`;

// The voice detector comes from jsDelivr; here a stand-in takes its place, unless it is the thing taken away.
const DETECTOR = `window.vad = { MicVAD: { async new() { return { async start() {}, async pause() {} }; } } };`;
// Playwright's own WebKit build for Windows has no speech, microphone or Web Audio, though Safari
// has all three. Where the engine lacks one, a silent stand-in takes its place, so the sign-in sheet
// is still tried in WebKit. Where the engine has it, it is left alone.
const VOICE = `if (!("speechSynthesis" in window)) {
  window.speechSynthesis = { getVoices: () => [], speak() {}, cancel() {}, addEventListener() {} };
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
}
if (!navigator.mediaDevices) Object.defineProperty(Navigator.prototype, "mediaDevices", { configurable: true, get: () => ({ async getUserMedia() { throw new Error("no microphone here"); } }) });
if (!window.AudioWorkletNode) window.AudioWorkletNode = class {};`;
const LACKING = [
  ["nothing", DETECTOR + VOICE],
  ["speech (DuckDuckGo for Android)", DETECTOR + "delete window.speechSynthesis; delete Window.prototype.speechSynthesis; delete window.SpeechSynthesisUtterance;"],
  ["the microphone (a page not served securely)", DETECTOR + "delete Navigator.prototype.mediaDevices;"],
  ["audio processing (AudioWorklet)", DETECTOR + "delete window.AudioWorkletNode;"],
  ["the voice detector (blocked by a content blocker)", ""],
  // Not needed to train, only to place the bars as a sheet changes size: such a browser still trains.
  ["ResizeObserver (an older browser)", DETECTOR + VOICE + "delete window.ResizeObserver;"],
];
const SIZES = [["a phone", 390, 780], ["a small phone, address bar and buttons both showing", 360, 560], ["a tablet", 820, 1100], ["a wide screen", 1280, 800]];

// What the page shows, and whether each part lies wholly on the screen.
const shown = () => {
  const whole = (el) => {
    const r = el.getBoundingClientRect(), style = getComputedStyle(el);
    const drawn = !el.hidden && !el.closest("[hidden]") && style.visibility !== "hidden" && style.display !== "none" && r.height > 0;
    return drawn && r.top >= 0 && r.bottom <= innerHeight + 0.5 && r.left >= 0 && r.right <= innerWidth + 0.5;
  };
  const sheet = document.getElementById("signin");
  return {
    able: Boolean(window.vad && navigator.mediaDevices && window.AudioWorkletNode && "speechSynthesis" in window),
    signin: whole(sheet) && !sheet.classList.contains("gone"),
    cannot: whole(document.getElementById("cannot")),
  };
};

let failed = 0, ran = 0;
for (const [engineName, engine] of [["Chromium", chromium], ["WebKit", webkit]]) {
  const browser = await engine.launch();
  for (const [lacking, init] of LACKING) {
    for (const [size, width, height] of SIZES) {
      const page = await browser.newPage({ viewport: { width, height } });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript(init);
      await page.emulateMedia({ reducedMotion: "reduce" });   // sheets appear at once
      await page.route(/cdn\.jsdelivr\.net/, (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
      await page.route("**/api/**", (route) => route.fulfill({ status: 401, contentType: "application/json", body: '{"error":"Sign in first."}' }));
      await page.goto(BASE);
      await page.waitForTimeout(400);
      const s = await page.evaluate(shown);
      // Whether the browser has all the page needs is read from the page itself, so a case that
      // takes a feature away is also checked to have taken it.
      const needed = lacking === "nothing" || lacking.startsWith("ResizeObserver");
      const want = needed === s.able && (s.able ? s.signin && !s.cannot : s.cannot && !s.signin);
      const ok = want && errors.length === 0;
      ran++;
      if (!ok) failed++;
      console.log(`${ok ? "PASS" : "FAIL"}  ${engineName}, lacking ${lacking}, on ${size} (${width} by ${height}): ${s.signin ? "sign-in sheet" : s.cannot ? "the line that it can't train here" : "neither"}${errors.length ? `; errors: ${errors.join(" | ")}` : ""}`);
      await page.close();
    }
  }
  await browser.close();
}
server.close();
console.log(failed ? `\n${failed} of ${ran} failed` : `\nall ${ran} passed`);
process.exit(failed ? 1 : 0);
