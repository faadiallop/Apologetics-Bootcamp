// The page's two sheets (sign in, choose a group), checked in a real browser at four screen sizes.
//
// Only one sheet is ever shown. The group sheet used to be on the page from the start, and for a
// visitor not yet signed in it took over two seconds to slide away, in full view behind and below
// the sign-in sheet, like a second card under it. It now starts away, and a sheet that is away is
// hidden outright. Each scenario records whether any part of each sheet could be seen: a moment
// after the page loads, while a slide would still be under way, and after signing in.
//
// Free: no model or Worker is used. Run from site/rounds: node sheets.mjs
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

// A sheet can be seen when it is drawn (not hidden) and some part of it, or of its shadow, lies on the screen.
const seen = () => Object.fromEntries([...document.querySelectorAll(".sheet")].map((s) => {
  const r = s.getBoundingClientRect(), style = getComputedStyle(s);
  const drawn = !s.hidden && style.visibility !== "hidden" && style.display !== "none";
  return [s.id, drawn && r.top - 60 < innerHeight && r.bottom > 0];
}));

const SIZES = [["a phone", 390, 780], ["a short phone", 390, 560], ["a tablet", 820, 1100], ["a wide screen", 1280, 800]];
const browser = await chromium.launch();
let failed = 0;
for (const [name, width, height] of SIZES) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript(`window.vad = { MicVAD: { async new() { return { async start() {}, async pause() {} }; } } };`);
  await page.route(/cdn\.jsdelivr\.net/, (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
  let signedIn = false;
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/signin") { signedIn = true; return route.fulfill({ status: 200, contentType: "application/json", body: '{"name":"Sam","owner":false}' }); }
    if (!signedIn) return route.fulfill({ status: 401, contentType: "application/json", body: '{"error":"Sign in first."}' });
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.goto(BASE);
  await page.waitForTimeout(300);   // far less than a sheet takes to slide (--fade, 2.4 s)
  const before = await page.evaluate(seen);
  await page.emulateMedia({ reducedMotion: "reduce" });   // from here the sheets move at once
  await page.fill("#token", "CODE");
  await page.click("#signin > button");
  await page.waitForTimeout(500);
  const after = await page.evaluate(seen);
  const ok = before.signin && !before.choose && after.choose && !after.signin;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  On ${name} (${width} by ${height}): one sheet at a time\n      before signing in: ${JSON.stringify(before)}\n      after: ${JSON.stringify(after)}`);
  await page.close();
}
await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
