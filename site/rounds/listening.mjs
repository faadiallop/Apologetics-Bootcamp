import { chromium } from "playwright";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { relay } from "../src/stream.ts";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const server = createServer((req, res) => {
  const p = join(publicDir, new URL(req.url, "http://x").pathname.replace(/\/$/, "/index.html"));
  if (!existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": extname(p) === ".html" ? "text/html" : "text/plain" });
  res.end(readFileSync(p));
}).listen(0);
const BASE = `http://localhost:${server.address().port}/index.html`;

const fake = (phrases, opts) => `(() => {
  const HEAR = ${opts.hear ?? 300}, BLOCKED = ${Boolean(opts.blocked)}, REFUSE = ${JSON.stringify(opts.refuse ?? null)};
  const phrases = ${JSON.stringify(phrases)};
  let t0 = null; window.__log = []; window.__sent = [];
  const now = () => performance.now() - t0;
  const log = (m) => window.__log.push(Math.round(now()) + "ms " + m);
  const said = [];

  window.vad = { MicVAD: { async new(options) {
    if (BLOCKED) throw Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
    let timers = [], listening = false;
    return {
      async start() {
        listening = true;
        if (t0 === null) t0 = performance.now();
        log("start()");
        const from = now(), gap = options.redemptionMs;
        const at = (t, f) => timers.push(setTimeout(f, Math.max(0, t - now())));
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
      async pause() {
        log("pause()"); timers.forEach(clearTimeout); timers = [];
        const half = listening && phrases.find((p) => p.start < now() && now() < p.end);
        listening = false;
        if (half && options.submitUserSpeechOnPause) { said.push({ ...half, text: half.text.split(" ").slice(0, 2).join(" ") }); options.onSpeechEnd(new Float32Array(1600)); }
      },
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
  { name: "E. His voice has finished: sent at once", want: "How do you know it was changed", before: 3700,
    phrases: [S("How do you know it was changed", 500, 2500, { complete: true })] },
  { name: "F. The same ending without that verdict waits the full two seconds", want: "How do you know it was changed", after: 4400,
    phrases: [S("How do you know it was changed", 500, 2500)] },
  { name: "G. Finished, but he goes on", want: "How do you know it was changed and who changed it",
    phrases: [S("How do you know it was changed", 500, 2500, { complete: true }), S("and who changed it", 3300, 4500, { complete: true })] },
  { name: "H. A later piece already said is not dropped", want: "How do you know it was changed and who changed it",
    phrases: [S("How do you know it was changed", 500, 2500, { complete: true, hear: 2500 }), S("and who changed it", 3300, 4500)] },
  { name: "I. A noise with no words, then an answer", want: "Bowing down and serving",
    phrases: [S("(a cough)", 500, 900, { noise: true, complete: true }), S("Bowing down and serving", 5000, 6500)] },
  { name: "J. Microphone blocked", blocked: true, want: "error not-allowed", phrases: [] },
  { name: "K. The site will not hear him: the reason is passed on", refuse: { status: 429, reason: "user-day" }, want: "error refused user-day",
    phrases: [S("God forbids the bowing", 500, 2000)] },
];

// The speech model, stood in for behind the site's own relay: it hears any sound as a word, ends a turn after two seconds'
// worth of silence, and counts the sound it hears.
async function hearingModel(page) {
  const heard = { loudMs: 0 };
  await page.routeWebSocket(/listen-stream/, (ws) => {
    const handlers = { message: [], close: [], error: [] };
    const socketOf = (on, h) => ({ ...on, addEventListener: (type, f) => h[type].push(f), fire: (type, data) => h[type].forEach((f) => f({ data })) });
    const client = socketOf({ send: (d) => ws.send(d), close: () => ws.close() }, handlers);
    let words = "", silence = 0;
    const model = socketOf({ close() {}, send(sound) {
      const loud = new Int16Array(sound).some((v) => Math.abs(v) > 600);
      const ms = sound.byteLength / 32;
      silence = loud ? 0 : silence + ms;
      if (loud) heard.loudMs += ms;
      const says = (event) => model.fire("message", JSON.stringify({ event, transcript: words }));
      if (loud) { const first = !words; words = "How do you know"; says(first ? "StartOfTurn" : "Update"); }
      if (words && silence >= 2000) says("EndOfTurn");
    } }, { message: [], close: [], error: [] });
    relay(client, async () => ({ upstream: model, spent: async () => {} }));
    ws.onMessage((m) => client.fire("message", typeof m === "string" ? m : new Uint8Array(m).buffer));
    ws.onClose(() => client.fire("close"));
  });
  return heard;
}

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

{
  const page = await browser.newPage();
  await withoutCdn(page);
  await page.addInitScript(fake([S("God forbids the bowing", 500, 2000), S("Bowing down and serving", 5000, 6500, { complete: true })], {}));
  await page.goto(BASE);
  const got = await page.evaluate(async () => {
    enterLive("islam");
    const p = listen();
    await new Promise((r) => setTimeout(r, 1200)); setMic(false);
    const caption = document.getElementById("live-head").textContent;
    const sent = await p;
    const next = listen(); let settled = "pending"; next.then((x) => (settled = x));
    await new Promise((r) => setTimeout(r, 300));
    const waits = { settled, caption: document.getElementById("live-head").textContent };
    await new Promise((r) => setTimeout(r, 1000));
    setMic(true);
    return { caption, sent, waits, resumed: await next };
  });
  const ok = got.caption === "Sending what you said…" && got.sent === "God forbids"
    && got.waits.settled === "pending" && /^Mic off/.test(got.waits.caption) && got.resumed === "Bowing down and serving";
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  L. Mute tapped mid-answer: what he said is sent; muted at his next turn, it waits; unmuted, it hears what comes next  ${JSON.stringify(got)}`);
  await page.close();
}
{
  const page = await browser.newPage();
  await withoutCdn(page);
  await page.addInitScript(fake([S("God forbids", 500, 2000, { fail: true }), S("God forbids the bowing", 6000, 7500, { complete: true })], {}));
  await page.addInitScript(`window.__spoken = []; Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
    speak(u) { window.__spoken.push(u.text); setTimeout(() => u.onend && u.onend(), 0); }, cancel() {}, getVoices() { return []; } } });`);
  await page.goto(BASE);
  const got = await page.evaluate(async () => ({ words: await nextWords(() => true), spoken: window.__spoken.join(" ") }));
  const ok = got.words === "God forbids the bowing" && /say it again/.test(got.spoken);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  M. A piece the site fails to hear: he is asked again, and then heard  ${JSON.stringify(got)}`);
  await page.close();
}
{
  // The page's own capture on a phone's screen, with the browser's test microphone (a beep each second) and the
  // site's own relay. Only the speech model is stood in for: it hears any sound as a word, and ends a turn after
  // two seconds' worth of silence.
  const beeping = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
  const context = await beeping.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await withoutCdn(page);
  const socketOf = (on) => {
    const handlers = { message: [], close: [], error: [] };
    return { ...on, addEventListener: (type, f) => handlers[type].push(f), fire: (type, data) => handlers[type].forEach((f) => f({ data })) };
  };
  await page.routeWebSocket(/listen-stream/, (ws) => {
    const client = socketOf({ send: (d) => ws.send(d), close: () => ws.close() });
    let words = "", silence = 0;
    const model = socketOf({ close() {}, send(sound) {
      const loud = new Int16Array(sound).some((v) => Math.abs(v) > 600);
      silence = loud ? 0 : silence + sound.byteLength / 32;
      const says = (event) => model.fire("message", JSON.stringify({ event, transcript: words }));
      if (loud) { const first = !words; words = "How do you know"; says(first ? "StartOfTurn" : "Update"); }
      if (words && silence >= 2000) says("EndOfTurn");
    } });
    relay(client, async () => ({ upstream: model, spent: async () => {} }));
    ws.onMessage((m) => client.fire("message", typeof m === "string" ? m : new Uint8Array(m).buffer));
    ws.onClose(() => client.fire("close"));
  });
  await page.goto(BASE);
  await page.evaluate(() => { enterLive("islam"); live.inRound = true; window.__turn = listenStreamed(); });
  const heardSomething = await page.waitForFunction(() => lastPieceEnd !== null, null, { timeout: 15_000 }).then(() => true, () => false);
  const tapped = Date.now();
  await page.tap("#mute");
  const sending = await page.evaluate(() => {
    const head = document.getElementById("live-head");
    return { head: head.textContent, fits: head.scrollWidth <= head.clientWidth && document.documentElement.scrollWidth <= innerWidth, button: document.getElementById("mute").getAttribute("aria-label") };
  });
  const words = await page.evaluate(() => window.__turn.catch((e) => "error " + e.message));
  const ms = Date.now() - tapped;
  const ok = heardSomething && sending.head === "Sending what you said…" && sending.fits && sending.button === "Unmute" && words === "How do you know" && ms < 1500;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  N. Streamed hearing on a phone's screen: Mute after he speaks sends his words at once  ${JSON.stringify({ heardSomething, sending, words, ms })}`);
  await beeping.close();
}
{
  // https://bugs.webkit.org/show_bug.cgi?id=218815
  const tones = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await tones.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await withoutCdn(page);
  await page.addInitScript(() => {
    const Real = window.AudioContext;
    const room = new Real();
    const mics = (window.__mics = []);
    window.__contexts = [];
    window.AudioContext = class extends Real { constructor() { super(); window.__contexts.push(this); } };
    navigator.mediaDevices.getUserMedia = async () => {
      await room.resume();
      const tone = room.createOscillator(), gain = room.createGain(), out = room.createMediaStreamDestination();
      gain.gain.value = 0;
      tone.connect(gain).connect(out);
      tone.start();
      const track = out.stream.getAudioTracks()[0];
      let muted = false;
      Object.defineProperty(track, "muted", { get: () => muted });
      mics.push({
        track,
        say(ms) { if (muted) return; gain.gain.value = 0.3; setTimeout(() => { gain.gain.value = 0; }, ms); },
        mute() { muted = true; gain.disconnect(); track.dispatchEvent(new Event("mute")); },
      });
      return out.stream;
    };
  });
  const SPOKEN_MS = 600;
  const heard = await hearingModel(page);
  await page.goto(BASE);
  await page.evaluate(() => { enterLive("islam"); live.inRound = true; hearingMode = "flux"; });
  const turn = async (muteWhen) => {
    heard.loudMs = 0;
    const had = await page.evaluate((when) => {
      if (when === "before") window.__mics.at(-1).mute();
      const had = window.__mics.length;
      window.__turn = nextWords(() => true);
      return had;
    }, muteWhen);
    const listeningTo = muteWhen ? had + 1 : had || 1;
    if (muteWhen === "during") { await page.waitForTimeout(500); await page.evaluate(() => window.__mics.at(-1).mute()); }
    const opened = await page.waitForFunction((n) => window.__mics.length >= n, listeningTo, { timeout: 3000 }).then(() => true, () => false);
    await page.waitForTimeout(500);
    await page.evaluate((ms) => window.__mics.at(-1).say(ms), SPOKEN_MS);
    const words = await page.evaluate(() => Promise.race([window.__turn, new Promise((r) => setTimeout(() => r("TIMEOUT"), 6000))]));
    return { words, opened, loudMs: heard.loudMs };
  };
  const got = { first: await turn(), before: await turn("before"), during: await turn("during") };
  Object.assign(got, await page.evaluate(() => ({
    asked: window.__mics.length,
    letGo: window.__mics.slice(0, -1).every((m) => m.track.readyState === "ended"),
    contexts: window.__contexts.map((c) => c.state),
  })));
  const heardOnceNotDoubled = (t) => t.words === "How do you know" && t.opened && t.loudMs >= SPOKEN_MS - 160 && t.loudMs <= SPOKEN_MS + 240;
  const ok = [got.first, got.before, got.during].every(heardOnceNotDoubled) && got.asked === 3 && got.letGo && got.contexts.join() === "running";
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  O. C1: a microphone the browser mutes, before a turn and during one, is opened again and heard once  ${JSON.stringify(got)}`);
  await tones.close();
}
{
  // A coach's turn of 70 seconds, in real time. The iPhone is stood in for: it mutes the microphone a second and a half
  // after the voice starts, and puts up a box when it is asked for one more than a minute after it was last live.
  const tones = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await tones.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await withoutCdn(page);
  await page.addInitScript(() => {
    const room = new AudioContext();
    const mics = (window.__mics = []);
    const isLive = (m) => !m.track.muted && m.track.readyState === "live";
    let lastLive = null;
    window.__boxes = 0;
    window.__spoken = [];
    setInterval(() => { if (mics.some(isLive)) lastLive = performance.now(); }, 100);
    navigator.mediaDevices.getUserMedia = async () => {
      if (lastLive !== null && !mics.some(isLive) && performance.now() - lastLive > 60000) { window.__boxes++; return new Promise(() => {}); }
      await room.resume();
      const tone = room.createOscillator(), gain = room.createGain(), out = room.createMediaStreamDestination();
      gain.gain.value = 0;
      tone.connect(gain).connect(out);
      tone.start();
      const track = out.stream.getAudioTracks()[0];
      let muted = false;
      Object.defineProperty(track, "muted", { get: () => muted });
      lastLive = performance.now();
      mics.push({
        track,
        say(ms) { if (muted) return; gain.gain.value = 0.3; setTimeout(() => { gain.gain.value = 0; }, ms); },
        mute() { lastLive = performance.now(); muted = true; gain.disconnect(); track.dispatchEvent(new Event("mute")); },
      });
      return out.stream;
    };
    let speaking = null;
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
      getVoices: () => [],
      cancel() { speaking = null; },
      speak(u) {
        speaking = u;
        window.__spoken.push(u.text);
        setTimeout(() => u.onstart && u.onstart(), 0);
        setTimeout(() => { if (speaking === u) mics.filter(isLive).forEach((m) => m.mute()); }, 1500);
        setTimeout(() => { if (speaking === u) { speaking = null; u.onend && u.onend(); } }, 10000);
      },
    } });
  });
  const heard = await hearingModel(page);
  await page.goto(BASE);
  const SPOKEN_MS = 600;
  await page.evaluate(() => { enterLive("islam"); live.inRound = true; hearingMode = "flux"; window.__turn = nextWords(() => true); });
  await page.waitForFunction(() => window.__mics.length === 1, null, { timeout: 3000 });
  await page.waitForTimeout(500);
  await page.evaluate((ms) => window.__mics.at(-1).say(ms), SPOKEN_MS);
  const first = await page.evaluate(() => window.__turn);
  heard.loudMs = 0;
  const began = Date.now();
  await page.evaluate(() => say(Array.from({ length: 7 }, (_, i) => `This is sentence ${i + 1} of a long turn of the coach's. `).join("")));
  const seconds = Math.round((Date.now() - began) / 1000);
  await page.evaluate(() => { window.__turn = nextWords(() => true); });
  await page.waitForTimeout(1000);
  await page.evaluate((ms) => window.__mics.at(-1).say(ms), SPOKEN_MS);
  const words = await page.evaluate(() => Promise.race([window.__turn, new Promise((r) => setTimeout(() => r("TIMEOUT"), 6000))]));
  const got = { first, words, seconds, loudMs: heard.loudMs, ...(await page.evaluate(() => ({ boxes: window.__boxes, asked: window.__mics.length, parts: window.__spoken.length }))) };
  const ok = got.first === "How do you know" && got.words === "How do you know" && got.seconds >= 70 && got.boxes === 0 && got.asked >= 2 && got.parts === 7
    && got.loudMs >= SPOKEN_MS - 160 && got.loudMs <= SPOKEN_MS + 240;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  P. C8: a coach's turn of 70 seconds brings up no box, and what he then says reaches the site once  ${JSON.stringify(got)}`);
  await tones.close();
}
await browser.close();
server.close();
// The check of a held reply (held-reply.mjs, #562) is run from here so that it runs on every pull request with this one:
// the job that runs this file is in .github/workflows, which the app that builds these changes may not write.
if (spawnSync(process.execPath, [fileURLToPath(new URL("held-reply.mjs", import.meta.url))], { stdio: "inherit" }).status !== 0) failed++;
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
