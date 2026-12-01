// The page's two sheets (sign in, choose a group), checked in a real browser at four screen sizes.
//
// Only one sheet is ever shown. The group sheet used to be on the page from the start, and for a
// visitor not yet signed in it took over two seconds to slide away, in full view behind and below
// the sign-in sheet, like a second card under it. It now starts away, and a sheet that is away is
// hidden outright. Each scenario records whether any part of each sheet could be seen: a moment
// after the page loads, while a slide would still be under way, and after signing in.
//
// The group sheet also holds the language he trains in. The last scenario chooses Spanish there and
// checks that the page, the first words sent to the coach and the reason a training stops all follow.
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

// Spanish, chosen on the group sheet.
{
  const page = await browser.newPage({ viewport: { width: 390, height: 780 }, locale: "en-US" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(`window.vad = { MicVAD: { async new() { return { async start() {}, async pause() {} }; } } };`);
  await page.route(/cdn\.jsdelivr\.net/, (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
  let turn = null;
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/signin") return route.fulfill({ status: 200, contentType: "application/json", body: '{"name":"Sam","owner":false}' });
    // The coach is busy: the site gives its reason in English, and the page must say it in Spanish.
    if (path === "/api/turn") {
      turn = route.request().postDataJSON();
      return route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"The coach is busy. Try again in a moment.","reason":"busy"}' });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(BASE);
  await page.fill("#token", "CODE");
  await page.click("#signin > button");
  await page.click('#language button[data-lang="es"]');
  const sheet = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    title: document.querySelector("#choose-title").textContent,
    jw: document.querySelector('[data-group="jehovahs-witnesses"]').textContent.trim(),
    pressed: document.querySelector('#language [data-lang="es"]').getAttribute("aria-pressed"),
    kept: localStorage.getItem("language"),
    // Every word the page shows or says is there in both languages.
    sameKeys: JSON.stringify(Object.keys(STRINGS.en)) === JSON.stringify(Object.keys(STRINGS.es)),
    blank: [...document.querySelectorAll("[data-t]")].filter((el) => !el.textContent || el.textContent === "undefined").map((el) => el.dataset.t),
  }));
  await page.click('[data-group="islam"]');
  await page.locator("#choose:not(.gone) #why:not([hidden])").waitFor({ timeout: 10_000 }).catch(() => {});
  const why = await page.locator("#why-title").textContent();
  const checks = [
    ["the page is in Spanish", sheet.lang === "es" && sheet.title === "Elige tu entrenamiento" && sheet.jw === "Testigos de Jehová" && sheet.pressed === "true"],
    ["the choice is kept on the device", sheet.kept === "es"],
    ["every string is there in both languages", sheet.sameKeys && sheet.blank.length === 0],
    ["the coach is told Spanish, in Spanish", turn?.language === "es" && /^Quiero entrenarme para hablar con musulmanes/.test(turn?.text ?? "")],
    ["a refusal is shown in Spanish", why === "El entrenador está ocupado"],
    ["the page threw no errors", errors.length === 0],
  ];
  for (const [what, ok] of checks) {
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  In Spanish: ${what}`);
  }
  if (checks.some(([, ok]) => !ok)) console.log("      " + JSON.stringify({ sheet, turn, why, errors }));
  await page.close();
}

await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
