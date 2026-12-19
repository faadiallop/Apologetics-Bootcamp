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

const OLD = { id: "old-session", last: "So what would you ask him next?" };

const fake = `(() => {
  localStorage.setItem("invite-code", "code");
  localStorage.setItem("home-side", "train");
  localStorage.setItem("sessions", JSON.stringify({ islam: { id: ${JSON.stringify(OLD.id)}, last: ${JSON.stringify(OLD.last)}, at: Date.now() } }));
  window.__spoken = [];
  if (!window.SpeechSynthesisUtterance) window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const synth = {
    speak(u) { if (u.text.trim()) window.__spoken.push(u.text); setTimeout(() => u.onend && u.onend(), 10); },
    cancel() {}, pause() {}, resume() {},
    getVoices() { return []; },
  };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  let listens = 0;
  window.vad = { MicVAD: { async new(options) {
    return {
      async start() {
        if (++listens === 1) setTimeout(() => { options.onSpeechStart(); setTimeout(() => options.onSpeechEnd(new Float32Array(1600)), 50); }, 50);
      },
      async pause() {},
    };
  } } };
})();`;

const json = (status, body) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const scenarios = [
  { name: "A. The site no longer has the session: its words are not said, and a new one starts",
    check: json(404, { error: "That session was not found.", reason: "expired" }), fresh: true },
  { name: "B. The site has cleared what was said in it: the same",
    check: json(410, { error: "That session has ended.", reason: "expired" }), fresh: true },
  { name: "C. The session still stands: a resume turn is sent, and none of its old words are said",
    check: json(200, { group: "islam" }), fresh: false },
  { name: "D. The site cannot be reached for the question: it is picked up, and the turn will say",
    check: "abort", fresh: false },
];

const browser = await chromium.launch();
let failed = 0;
for (const sc of scenarios) {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript(fake);
  await page.route(/cdn\.jsdelivr\.net/, (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
  let asked = null, turn;
  const sent = new Promise((r) => (turn = r));
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/status") return route.fulfill(json(200, {}));
    if (url.pathname === "/api/listen") return route.fulfill(json(200, { text: "I would ask him why.", complete: true }));
    if (url.pathname === "/api/session") {
      asked = url.searchParams.get("id");
      return sc.check === "abort" ? route.abort() : route.fulfill(sc.check);
    }
    if (url.pathname === "/api/turn") {
      turn(JSON.parse(route.request().postData()));
      return route.fulfill(json(200, { session_id: "new-session", reply: "Welcome." }));
    }
    return route.fulfill(json(404, { error: "Not found." }));
  });
  await page.goto(BASE);
  await page.click('#groups [data-group="islam"]');
  await page.click("#start");
  const body = await Promise.race([sent, new Promise((r) => setTimeout(() => r("TIMEOUT"), 15000))]);
  const spoken = await page.evaluate(() => window.__spoken);
  const oldSaid = spoken.some((t) => /Picking up/.test(t) || t.includes(OLD.last));
  const ok = body !== "TIMEOUT" && asked === OLD.id && (sc.fresh
    ? !oldSaid && !body.session_id && body.group === "islam" && /^I want to train/.test(body.text)
    : !oldSaid && body.session_id === OLD.id && body.resume === true && body.text === "");
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${sc.name}\n      asked about: ${asked}\n      spoken: ${JSON.stringify(spoken)}\n      first turn: ${JSON.stringify(body)}`);
  await page.close();
}
await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
