// The page's listening, checked in a real browser with stand-ins for its voice detector and for the
// site's hearing.
//
// The page marks the trainee's speech with a voice detector, sends each piece he says (up to a pause
// of PAUSE_MS) to /api/listen, and takes his answer as finished when the site says his voice has
// finished, or when he has been quiet for MORE_MS (see "listening" in public/index.html).
// Each scenario below is his speech as timed phrases. The stand-in detector reports speech starting
// and, PAUSE_MS after a phrase with no other close behind it, hands the piece over, as the real one
// does. The stand-in site answers each piece after `hear` ms with its words and whether it finished.
//
// Not checked here: the real detector and the real models. Those were tried by hand with a sound
// file as the microphone (site/README.md, "Check a change").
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

// opts: hear (ms the site takes to hear a piece), blocked (the microphone is refused),
// refuse ({status, reason}: the site will not hear him)
const fake = (phrases, opts) => `(() => {
  const HEAR = ${opts.hear ?? 300}, BLOCKED = ${Boolean(opts.blocked)}, REFUSE = ${JSON.stringify(opts.refuse ?? null)};
  const phrases = ${JSON.stringify(phrases)};
  let t0 = null; window.__log = []; window.__sent = [];
  const now = () => performance.now() - t0;
  const log = (m) => window.__log.push(Math.round(now()) + "ms " + m);
  const said = [];   // the pieces handed to the page, in order; the site hears them in that order

  window.vad = { MicVAD: { async new(options) {
    if (BLOCKED) throw Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
    let timers = [];
    return {
      async start() {
        if (t0 === null) t0 = performance.now();
        log("start()");
        const from = now(), gap = options.redemptionMs;
        const at = (t, f) => timers.push(setTimeout(f, Math.max(0, t - now())));
        // Phrases still to come, joined into pieces wherever the gap between two is under the pause.
        const pieces = [];
        for (const p of phrases) {
          if (p.end <= from) continue;
          const last = pieces[pieces.length - 1];
          if (last && p.start - last.end < gap) { last.text += " " + p.text; last.end = p.end; last.complete = p.complete; }
          else pieces.push({ ...p });
        }
        for (const piece of pieces) {
          at(Math.max(from, piece.start) + 100, () => { log("speech starts"); options.onSpeechStart(); });
          at(piece.end + gap, () => { log("piece: " + piece.text); said.push(piece); options.onSpeechEnd(new Float32Array(1600)); });
        }
      },
      async pause() { log("pause()"); timers.forEach(clearTimeout); timers = []; },
    };
  } } };

  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, init) => {
    if (!String(url).includes("/api/listen")) return realFetch(url, init);
    const piece = said.shift();
    window.__sent.push(piece.text);
    await new Promise((r) => setTimeout(r, piece.hear ?? HEAR));
    if (piece.fail) return new Response(JSON.stringify({ error: "The coach couldn't hear you just then.", reason: "unheard" }), { status: 502 });
    if (REFUSE) return new Response(JSON.stringify({ error: "refused", reason: REFUSE.reason }), { status: REFUSE.status });
    log("heard: " + (piece.noise ? "(no words)" : piece.text) + (piece.complete ? " [finished]" : ""));
    return new Response(JSON.stringify({ text: piece.noise ? "" : piece.text, complete: Boolean(piece.complete) }), { status: 200 });
  };
})();`;

// The CDN scripts are not loaded: the stand-in above takes the detector's place.
const withoutCdn = (page) => page.route(/cdn\.jsdelivr\.net/, (route) => route.fulfill({ contentType: "text/javascript", body: "" }));

const S = (text, start, end, more = {}) => ({ text, start, end, ...more });
const scenarios = [
  { name: "A. One pause of 1.5 s", want: "God forbids the bowing to images and serving them as well",
    phrases: [S("God forbids the bowing to images", 500, 2500), S("and serving them as well", 4000, 5500)] },
  { name: "B. Short breaths (0.4 s) are one piece", want: "The first thing is that they bow down and the second is that they serve them",
    pieces: 1,
    phrases: [S("The first thing", 500, 1300), S("is that they bow down", 1700, 2800), S("and the second", 3200, 3900), S("is that they serve them", 4300, 5400)] },
  { name: "C. Two pauses of 1.7 s", want: "First I would ask him what he means by that and then how he came to that conclusion",
    phrases: [S("First I would ask him", 500, 1800), S("what he means by that", 3500, 4700), S("and then how he came to that conclusion", 6400, 8400)] },
  { name: "D. Pause of 4 s: he has finished", want: "God forbids the bowing to images", before: 5200,
    phrases: [S("God forbids the bowing to images", 500, 2500), S("and serving them as well", 6500, 8000)] },
  // His voice says he has finished: the answer goes as soon as it is heard, with no further wait.
  { name: "E. His voice has finished: sent at once", want: "How do you know it was changed", before: 3700,
    phrases: [S("How do you know it was changed", 500, 2500, { complete: true })] },
  { name: "F. The same ending without that verdict waits the full two seconds", want: "How do you know it was changed", after: 4400,
    phrases: [S("How do you know it was changed", 500, 2500)] },
  // The site says he finished, but by the time it says so he is speaking again: wait for him.
  { name: "G. Finished, but he goes on", want: "How do you know it was changed and who changed it",
    phrases: [S("How do you know it was changed", 500, 2500, { complete: true }), S("and who changed it", 3300, 4500, { complete: true })] },
  // A slow hearing: his second piece is said before the first comes back as finished. Both are his answer.
  { name: "H. A later piece already said is not dropped", want: "How do you know it was changed and who changed it",
    phrases: [S("How do you know it was changed", 500, 2500, { complete: true, hear: 2500 }), S("and who changed it", 3300, 4500)] },
  { name: "I. A noise with no words, then an answer", want: "Bowing down and serving",
    phrases: [S("(a cough)", 500, 900, { noise: true, complete: true }), S("Bowing down and serving", 5000, 6500)] },
  { name: "J. Microphone blocked", blocked: true, want: "error not-allowed", phrases: [] },
  { name: "K. The site will not hear him: the reason is passed on", refuse: { status: 429, reason: "user-day" }, want: "error refused user-day",
    phrases: [S("God forbids the bowing", 500, 2000)] },
];

const browser = await chromium.launch();
let failed = 0;
for (const sc of scenarios) {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await withoutCdn(page);
  await page.addInitScript(fake(sc.phrases, sc));
  await page.goto(BASE);
  const got = await page.evaluate(async () => {
    const began = performance.now();
    const words = await Promise.race([
      listen().then((x) => x, (e) => "error " + e.message + (e.reason ? " " + e.reason : "")),
      new Promise((r) => setTimeout(() => r("TIMEOUT"), 30000)),
    ]);
    return { words, ms: Math.round(performance.now() - began), pieces: window.__sent.length };
  });
  const ok = got.words === sc.want && (!sc.before || got.ms < sc.before) && (!sc.after || got.ms > sc.after) && (!sc.pieces || got.pieces === sc.pieces);
  if (!ok) failed++;
  const limits = [sc.before && `before ${sc.before} ms`, sc.after && `after ${sc.after} ms`, sc.pieces && `${sc.pieces} piece(s)`].filter(Boolean).join(", ");
  console.log(`${ok ? "PASS" : "FAIL"}  ${sc.name}  (${got.ms} ms, ${got.pieces} piece(s))\n      got:  ${JSON.stringify(got.words)}${ok ? "" : "\n      want: " + JSON.stringify(sc.want) + (limits ? ", " + limits : "")}`);
  if (process.env.VERBOSE || !ok) for (const l of await page.evaluate(() => window.__log)) console.log("        " + l);
  await page.close();
}

// Pausing mid-answer drops what was half heard and waits; resuming listens afresh.
{
  const page = await browser.newPage();
  await withoutCdn(page);
  await page.addInitScript(fake([S("God forbids the bowing", 500, 2000), S("Bowing down and serving", 5000, 6500, { complete: true })], {}));
  await page.goto(BASE);
  const got = await page.evaluate(async () => {
    const p = listen(); let settled = "pending"; p.then((x) => (settled = x));
    await new Promise((r) => setTimeout(r, 1200)); setMic(false);
    await new Promise((r) => setTimeout(r, 300));
    const paused = { settled, caption: document.getElementById("caption").textContent };
    // He resumes once the phrase he paused in is over; a phrase resumed in is heard from there on.
    await new Promise((r) => setTimeout(r, 1000));
    setMic(true);
    return { paused, resumed: await p };
  });
  const ok = got.paused.settled === "pending" && /Paused/.test(got.paused.caption) && got.resumed === "Bowing down and serving";
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  L. Pause tapped mid-answer: nothing sent, waits; resumed, it hears what comes next  ${JSON.stringify(got)}`);
  await page.close();
}
// The site fails to hear a piece: he is asked to say it again, and the training goes on.
{
  const page = await browser.newPage();
  await withoutCdn(page);
  await page.addInitScript(fake([S("God forbids", 500, 2000, { fail: true }), S("God forbids the bowing", 6000, 7500, { complete: true })], {}));
  // A voice that says each piece at once and writes it down.
  await page.addInitScript(`window.__spoken = []; Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
    speak(u) { window.__spoken.push(u.text); setTimeout(() => u.onend && u.onend(), 0); }, cancel() {}, getVoices() { return []; } } });`);
  await page.goto(BASE);
  const got = await page.evaluate(async () => ({ words: await nextWords(() => true), spoken: window.__spoken.join(" ") }));
  const ok = got.words === "God forbids the bowing" && /say it again/.test(got.spoken);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  M. A piece the site fails to hear: he is asked again, and then heard  ${JSON.stringify(got)}`);
  await page.close();
}
// Streamed hearing (HEARING = "flux"): the socket for his answer is opened while the coach says his
// last piece, so that the site's speech model is connected when he begins; no voice is sent before
// the coach listens. A stand-in socket answers once it has his voice; a stand-in voice takes 1.5 s
// a piece. With `loseFirst`, the early socket is lost before he is listened to, and a new one is used.
const streamed = (loseFirst) => `(() => {
  window.__ws = []; let t0 = performance.now(); const t = () => Math.round(performance.now() - t0);
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
    speak(u) { setTimeout(() => u.onend && u.onend(), 1500); }, cancel() {}, getVoices() { return []; } } });
  window.WebSocket = class {
    static CONNECTING = 0; static OPEN = 1;
    constructor() {
      this.n = window.__ws.length; this.readyState = 0; this.voice = 0;
      window.__ws.push({ opened: t(), hello: null, firstVoice: null });
      setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 200);
    }
    send(data) {
      const rec = window.__ws[this.n];
      if (typeof data === "string") { rec.hello = t(); if (${Boolean(loseFirst)} && this.n === 0) setTimeout(() => this.close(), 300); return; }
      if (rec.firstVoice === null) rec.firstVoice = t();
      if (++this.voice === 10) setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify({ type: "heard", text: "Bowing down and serving" }) }), 100);
    }
    close() { if (this.readyState === 3) return; this.readyState = 3; this.onclose && this.onclose(); }
  };
})();`;
for (const [name, loseFirst] of [["N. Streamed: opened during the coach's last piece, no voice before listening", false], ["O. Streamed: an early socket lost before listening is replaced", true]]) {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await withoutCdn(page);
  await page.addInitScript(streamed(loseFirst));
  await page.goto(BASE);
  const got = await page.evaluate(async () => {
    hearingMode = "flux"; token = "code";
    // The microphone: 80 ms pieces, passed on only while the coach listens, as the real capture does.
    openStreamMic = () => { setInterval(() => streaming && streaming.send(new ArrayBuffer(2560)), 80); return Promise.resolve(); };
    const t0 = performance.now();
    await say("The first sentence. The last sentence.");
    const listened = Math.round(performance.now() - t0);
    const words = await Promise.race([listenStreamed(), new Promise((r) => setTimeout(() => r("TIMEOUT"), 10000))]);
    return { words, listened, sockets: window.__ws };
  });
  const s = got.sockets, used = s[s.length - 1];
  const ok = got.words === "Bowing down and serving" && s[0].opened >= 1400 && s[0].opened < got.listened - 1000 && s[0].hello !== null
    && s.every((x) => x.firstVoice === null || x.firstVoice >= got.listened) && used.firstVoice !== null
    && s.length === (loseFirst ? 2 : 1);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${JSON.stringify(got)}`);
  await page.close();
}
await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
