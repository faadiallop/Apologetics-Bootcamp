// A browser that can't speak, checked in a real browser at three screen sizes.
//
// Android's WebView has no speech synthesis, so DuckDuckGo on Android, and the browsers inside other
// apps, can't train. The page touched speech synthesis as it loaded, so there its script stopped and
// nothing was shown: no sheet and no word of why. It must say instead that this browser can't train,
// and name three that can. DuckDuckGo also lays the page out taller than the screen while its address
// bar shows, and the page never scrolls, so the bottom of the page is cut off: what it says must stand
// clear of that strip (HIDDEN).
//
// Free: no model or Worker is used. Run from site/rounds: node no-speech.mjs
import { chromium } from "playwright";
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

// DuckDuckGo's address bar is 56 device-independent pixels; a little more is kept clear.
const HIDDEN = 64;
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/142.0.0.0 Mobile Safari/537.36 DuckDuckGo/5";

// What a trainee sees: the note's words, and whether all of it lies above the cut-off strip.
const looked = (hidden) => {
  const p = document.getElementById("cannot"), r = p.getBoundingClientRect();
  return { says: p.hidden ? null : p.textContent, clear: !p.hidden && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight - hidden };
};

const SCENARIOS = [
  ["DuckDuckGo on an Android phone", 412, 915, ANDROID, /Chrome, Edge or Samsung Internet/],
  ["a short Android phone", 360, 640, ANDROID, /Chrome, Edge or Samsung Internet/],
  ["a wide screen", 1280, 800, undefined, /Chrome, Edge or Safari/],
];
const browser = await chromium.launch();
let failed = 0;
for (const [name, width, height, userAgent, browsers] of SCENARIOS) {
  const page = await browser.newPage({ viewport: { width, height }, userAgent });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // As in Android's WebView: no speech synthesis at all.
  await page.addInitScript(`delete Window.prototype.speechSynthesis; delete window.speechSynthesis; delete window.SpeechSynthesisUtterance;
    window.vad = { MicVAD: { async new() { return { async start() {}, async pause() {} }; } } };`);
  await page.route(/cdn\.jsdelivr\.net/, (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
  await page.route("**/api/**", (route) => route.fulfill({ status: 401, contentType: "application/json", body: '{"error":"Sign in first."}' }));
  await page.goto(BASE);
  await page.waitForTimeout(300);
  const seen = await page.evaluate(looked, HIDDEN);
  const ok = seen.clear && browsers.test(seen.says || "") && errors.length === 0;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  On ${name} (${width} by ${height}): says it can't train, above the bottom ${HIDDEN} pixels
      ${JSON.stringify(seen)}${errors.length ? "\n      page errors: " + errors.join("; ") : ""}`);
  await page.close();
}
await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
