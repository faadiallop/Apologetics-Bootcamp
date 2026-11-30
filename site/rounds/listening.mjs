// The page's listening, checked in a real browser with a real microphone pipeline.
//
// Chromium's stand-in microphone (a steady tone) feeds the page's own capture, and the site's end of
// the socket is played here, as the Worker does it (src/listen.ts). This checks what the page does:
// that it sends who it is and then 16-bit audio at 16 kHz, that it hands on what the site heard, and
// that pausing, the site's refusals and a lost socket each do what the README says. When he has
// finished speaking is judged by the speech model on the site, so it is not checked here.
//
// Free: no model or Worker is used. Run from site/rounds: node listening.mjs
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

// The coach's voice is stood in for, so that what he says ends at once.
const quietVoice = `(() => {
  const synth = { speak(u) { setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 0); }, cancel() {}, getVoices() { return []; } };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  localStorage.setItem("invite-code", "the-code");
})();`;

const withMic = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
let failed = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const result = (ok, name, detail) => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "\n      " + detail : ""}`); };

// A page whose site end of the socket is `site`, called with each socket the page opens.
async function open(browser, site, { clock = false, blocked = false } = {}) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (clock) await page.clock.install();
  await page.addInitScript(quietVoice);
  // A browser reports a microphone the trainee has blocked as NotAllowedError. Headless Chromium
  // can't be made to block it that way, so that refusal is stood in for.
  if (blocked) await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
  });
  const sockets = [];
  await page.routeWebSocket(/\/api\/listen$/, (ws) => {
    const s = { ws, hello: null, bytes: 0, first: 0, last: 0, closed: false };
    sockets.push(s);
    ws.onMessage((m) => {
      if (typeof m === "string") { s.hello = JSON.parse(m); return; }
      s.bytes += m.length; s.last = Date.now(); if (!s.first) s.first = s.last;
    });
    ws.onClose(() => { s.closed = true; });
    site(s, sockets.length);
  });
  await page.goto(BASE);
  // A training is begun by a tap, which is when the page opens the microphone.
  await page.evaluate(() => { session = "s1"; group = "islam"; openMic().catch(() => {}); });
  return { page, context, sockets, errors };
}

// A. The page says who it is, then streams 16-bit audio at 16 kHz; what the site heard is the answer.
{
  const { page, context, sockets, errors } = await open(withMic, (s) => setTimeout(() => {
    s.ws.send(JSON.stringify({ type: "speech" }));
    setTimeout(() => s.ws.send(JSON.stringify({ type: "heard", text: "God forbids the bowing to images" })), 2500);
  }, 500));
  const got = await page.evaluate(() => listen());
  const s = sockets[0];
  await sleep(200);
  const rate = s.bytes / ((s.last - s.first) / 1000);
  result(got === "God forbids the bowing to images", "A. What the site heard is the answer", JSON.stringify(got));
  result(s.hello && s.hello.token === "the-code" && s.hello.session_id === "s1", "A. The socket's first message says who is asking", JSON.stringify(s.hello));
  result(rate > 32000 * 0.85 && rate < 32000 * 1.15, "A. The audio is 16-bit at 16 kHz (32,000 bytes a second)", `${Math.round(rate)} bytes a second, ${s.bytes} in all`);
  result(s.closed, "A. The socket is closed once he is heard");
  result(errors.length === 0, "A. The page threw no errors", errors.join(" | "));
  await context.close();
}

// B. Pausing mid-answer closes the socket, drops what was half heard, and waits; resuming listens afresh.
{
  const { page, context, sockets } = await open(withMic, (s, n) => {
    if (n === 2) setTimeout(() => s.ws.send(JSON.stringify({ type: "heard", text: "and serving them" })), 800);
  });
  const got = await page.evaluate(async () => {
    const p = listen(); let settled = "pending"; p.then((x) => (settled = x));
    await new Promise((r) => setTimeout(r, 1200)); setMic(false);
    await new Promise((r) => setTimeout(r, 300));
    const paused = { settled, caption: document.getElementById("caption").textContent };
    setMic(true);
    return { paused, after: await p };
  });
  result(got.paused.settled === "pending" && /Paused/.test(got.paused.caption) && sockets[0].closed,
    "B. A pause tapped mid-answer closes the socket and waits", JSON.stringify(got.paused));
  result(sockets.length === 2 && got.after === "and serving them", "B. Resuming opens a new socket and hears the answer", JSON.stringify(got.after));
  await context.close();
}

// C. The site refuses to listen (an allowance used up): the training stops with that reason.
{
  const { page, context } = await open(withMic, (s) => setTimeout(() => {
    s.ws.send(JSON.stringify({ type: "refused", reason: "user-day", error: "You've used today's training allowance." }));
    s.ws.close();
  }, 300));
  const got = await page.evaluate(async () => {
    const words = await nextWords(() => true);
    return { words, title: document.getElementById("why-title").textContent };
  });
  result(got.words === null && got.title === "Today's allowance is used up", "C. A refusal stops the training with its reason", JSON.stringify(got));
  await context.close();
}

// D. The site stops after the longest an answer may take: the page waits for a tap.
{
  const { page, context } = await open(withMic, (s) => setTimeout(() => { s.ws.send(JSON.stringify({ type: "quiet" })); s.ws.close(); }, 300));
  const caption = await page.evaluate(async () => { listen(); await new Promise((r) => setTimeout(r, 800)); return document.getElementById("caption").textContent; });
  result(/Paused/.test(caption), "D. The site's \"quiet\" pauses listening", caption);
  await context.close();
}

// E. A minute with no speech: the page stops listening, since streamed audio is paid for, and waits for a tap.
{
  const { page, context, sockets } = await open(withMic, () => {}, { clock: true });
  await page.evaluate(() => { listen(); });
  await page.clock.runFor(61_000);
  const caption = await page.evaluate(() => document.getElementById("caption").textContent);
  await sleep(300);
  result(/Paused/.test(caption) && sockets[0].closed, "E. A minute of silence pauses listening and closes the socket", caption);
  await context.close();
}

// F. The site's end is lost: the training stops, "The coach couldn't hear you".
{
  const { page, context } = await open(withMic, (s) => setTimeout(() => s.ws.close(), 300));
  const title = await page.evaluate(async () => { await nextWords(() => true); return document.getElementById("why-title").textContent; });
  result(title === "The coach couldn't hear you", "F. A lost socket stops the training with its reason", title);
  await context.close();
}

// G. The microphone is blocked: the training stops, "The microphone is blocked", and nothing is streamed.
{
  const { page, context, sockets } = await open(withMic, () => {}, { blocked: true });
  const title = await page.evaluate(async () => { await nextWords(() => true); return document.getElementById("why-title").textContent; });
  await sleep(300);
  result(title === "The microphone is blocked" && sockets.every((s) => s.bytes === 0), "G. A blocked microphone stops the training with its reason", title);
  await context.close();
}

await withMic.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
