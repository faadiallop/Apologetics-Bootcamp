import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
// The two headers the site serves the page with (public/_headers).
const ISOLATED = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "credentialless" };
const server = createServer((req, res) => {
  const p = join(publicDir, new URL(req.url, "http://x").pathname.replace(/\/$/, "/index.html"));
  if (!existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { ...ISOLATED, "content-type": extname(p) === ".html" ? "text/html" : "text/plain" });
  res.end(readFileSync(p));
}).listen(0);
const BASE = `http://localhost:${server.address().port}/index.html`;

const fake = `(() => {
  window.__t0 = performance.now();
  window.__spoken = [];
  window.SpeechRecognition = class {};
  if (!window.SpeechSynthesisUtterance) window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  let live = null;
  const synth = {
    speak(u) {
      live = u;
      window.__spoken.push({ text: u.text, at: window.__now(), member: u.pitch < 1 });
      const hold = window.__hold || 0;
      setTimeout(() => { if (live === u) u.onstart && u.onstart(); }, hold);
      setTimeout(() => { if (live === u) { live = null; u.onend && u.onend(); } }, hold + 300);
    },
    cancel() { live = null; }, pause() {}, resume() {},
    getVoices() { return []; },
  };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });

  window.__reply = (events, breakAt) => new Response(new ReadableStream({
    start(c) {
      const enc = new TextEncoder();
      for (const [ms, body] of events) setTimeout(() => c.enqueue(enc.encode("data: " + JSON.stringify(body) + "\\n\\n")), ms);
      const last = Math.max(0, ...events.map((e) => e[0]));
      if (breakAt) setTimeout(() => c.error(new Error("broken")), breakAt);
      else setTimeout(() => c.close(), last + 10);
    },
  }), { headers: { "content-type": "text/event-stream" } });
  window.__now = () => Math.round(performance.now() - window.__t0);
})();`;

// The stand-in for the new voice (#537). It makes speech twice as fast as it is spoken, in pieces of 1, 2, 4 and 8
// frames of 80 ms as the real one does, each sentence lasting `__seconds`, after `__hold` milliseconds. Every
// sample carries the number of the sentence it belongs to, so that what is played can be told apart.
const STAND_IN = `export class PhononTTS {
  static async load() {
    window.__loads = (window.__loads || 0) + 1;
    return { sampleRate: 24000, dispose() {},
      async synth() { return new Float32Array(48000); },
      async *stream(text, { voice, signal } = {}) {
        const made = { text, voice, began: performance.now(), done: null };
        const n = window.__made.push(made);
        if (n === window.__fail) throw new Error("the voice failed");
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        await sleep(window.__hold || 0);
        const stalled = () => new Promise(() => {});
        if (n === window.__stall) await stalled();
        for (let left = Math.max(1, Math.round((window.__seconds || 0.16) / 0.08)), next = 1; left > 0; next = Math.min(8, next * 2)) {
          const frames = Math.min(next, left);
          left -= frames;
          await sleep(frames * 40);
          if (signal?.aborted) return;
          yield new Float32Array(frames * 1920).fill(n / 1000);
          if (n === window.__stallAfter) await stalled();
        }
        made.done = performance.now();
      } };
  }
}`;
// Records each sound the page schedules, and counts a sentence as spoken when its first sound is heard.
const player = `(() => {
  Object.assign(window, { __made: [], __sounds: [], __browser: [] });
  Object.defineProperty(navigator, "gpu", { configurable: true, value: { requestAdapter: async () => ({}) } });
  // A plain browser voice to fall back to, which the real utterance would refuse to hold.
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const voices = [{ name: "Microsoft David", lang: "en-US", voiceURI: "david", default: true }];
  speechSynthesis.getVoices = () => voices;
  speechSynthesis.speak = (u) => { if (u.text.trim()) window.__browser.push(u.text); setTimeout(() => u.onend && u.onend(), 0); };
  const { start, stop } = AudioBufferSourceNode.prototype;
  AudioBufferSourceNode.prototype.start = function (at) {
    const n = Math.round(this.buffer.getChannelData(0)[0] * 1000), made = window.__made[n - 1], context = this.context;
    const first = !window.__sounds.some((s) => s.n === n);
    const sound = (this.__sound = { n, voice: made.voice, at, end: at + this.buffer.duration, called: performance.now(), stopped: null, context });
    window.__sounds.push(sound);
    if (first) setTimeout(() => {
      sound.heard = performance.now();
      if (sound.stopped === null) window.__spoken.push({ text: made.text, at: window.__now(), member: made.voice === "Miles", voice: made.voice });
    }, Math.max(0, (at - context.currentTime) * 1000));
    return start.call(this, at);
  };
  AudioBufferSourceNode.prototype.stop = function (...a) {
    if (this.__sound) this.__sound.stopped ??= this.context.currentTime;
    return stop.apply(this, a);
  };
})();`;
const VOICES = ["the browser's voice", "the new voice"];
let voice = VOICES[0];

const END = { status: 200, session_id: "s", reply: "whole" };
const texts = (got) => got.spoken.map((s) => s.text);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const scenarios = [
  {
    name: "A. The first sentence is spoken while the rest is still arriving",
    events: [[0, { say: "Hello there. " }], [500, { say: "How are " }], [900, { say: "you?" }], [1500, { end: END }]],
    ok: (got) => same(texts(got), ["Hello there.", "How are you?"]) && got.spoken[0].at < 400 && got.end.status === 200,
  },
  {
    name: "B. A sentence that arrives in pieces is spoken whole, and \"3.5\" is not cut",
    events: [[0, { say: "It is 3" }], [100, { say: ".5 miles" }], [200, { say: ". Go" }], [300, { say: " now." }], [400, { end: END }]],
    ok: (got) => same(texts(got), ["It is 3.5 miles.", "Go now."]),
  },
  {
    name: "C. Marks meant for the eye are not spoken",
    events: [[0, { say: "**Good.**\n\n" }], [50, { say: "# Next\n\nAsk him why." }], [100, { end: END }]],
    ok: (got) => same(texts(got), ["Good.", "Next Ask him why."]),
  },
  {
    name: "D. A reply that breaks off says so with status 0, after speaking what came",
    events: [[0, { say: "One. Two" }]],
    breakAt: 200,
    ok: (got) => got.end.status === 0 && same(texts(got), ["One.", "Two"]),
  },
  {
    name: "E. An error that ends the stream is handed back with its status",
    events: [[0, { end: { status: 503, error: "The coach is busy. Try again in a moment.", reason: "busy" } }]],
    ok: (got) => got.end.status === 503 && got.end.reason === "busy" && got.spoken.length === 0,
  },
  {
    name: "H. The member's words, between his marks, are spoken in his own voice, even when a mark arrives in pieces",
    events: [[0, { say: "Here's Bilal at his table. <mem" }], [100, { say: "ber>Peace, my friend. Sit" }], [200, { say: " down.</mem" }],
      [300, { say: "ber>\n\nTime out" }], [400, { say: ". Ask him why.<member>Go on, then.</member>" }], [500, { end: END }]],
    ok: (got) => same(texts(got), ["Here's Bilal at his table.", "Peace, my friend.", "Sit down.", "Time out.", "Ask him why.", "Go on, then."])
      && same(got.spoken.map((s) => s.member), [false, true, true, false, false, true]),
  },
  {
    name: "J. A reference written for the eye is said as a person says it, even when it arrives in pieces",
    events: [[0, { say: "Salvation is from the Jews (John 4" }], [100, { say: ":22). Read Matthew 27:57" }],
      [200, { say: "–60 aloud. It is 10:30 now." }], [300, { end: END }]],
    ok: (got) => same(texts(got), ["Salvation is from the Jews John 4, verse 22.", "Read Matthew 27, verses 57 to 60 aloud.", "It is 10:30 now."]),
  },
];

const browser = await chromium.launch();
let failed = 0;
const report = (ok, name, got) => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}\n      got:  ${JSON.stringify(got)}`);
};
const open = async (sent) => {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  if (sent) page.context().on("request", (r) => sent.push(decodeURIComponent(r.url()) + " " + (r.postData() ?? "")));
  await page.addInitScript(fake);
  if (voice === VOICES[0]) { await page.goto(BASE); return page; }
  // A device that has the new voice: its files stored, and the silent try passed.
  await page.addInitScript(player);
  await page.route("https://huggingface.co/**", (route) => route.fulfill({ body: "voice bytes", headers: { "access-control-allow-origin": "*" } }));
  await page.route("**/voice/*/index.js", (route) => route.fulfill({ contentType: "text/javascript", body: STAND_IN }));
  await page.goto(BASE);
  await page.evaluate(async () => {
    const cache = await caches.open(VOICE_CACHE);
    for (const url of VOICE_FILES) await cache.put(url, new Response("voice bytes"));
    for (const [key, value] of [["voice-kept", VOICE_VERSION], ["voice-tried", VOICE_VERSION]]) localStorage.setItem(key, value);
  });
  await page.reload();
  await page.waitForFunction(() => !document.getElementById("voice-foot").hidden);
  await page.evaluate(() => { window.__t0 = performance.now(); });
  return page;
};

{
  const page = await browser.newPage();
  await page.goto(BASE);
  report(await page.evaluate(() => crossOriginIsolated), "The page may use several cores, with the headers the site serves it with", true);
  await page.close();
}

// C12: every case the browser's voice is held to, run with each voice.
for (const which of VOICES) {
voice = which;
console.log(`\nC12, with ${voice}:`);
for (const sc of scenarios) {
  const page = await open();
  const got = await page.evaluate(async ({ events, breakAt }) => {
    const end = await hear(window.__reply(events, breakAt));
    return { end, spoken: window.__spoken };
  }, { events: sc.events, breakAt: sc.breakAt });
  report(sc.ok(got), sc.name, got);
  await page.close();
}

{
  const page = await open();
  const got = await page.evaluate(async () => {
    const reply = window.__reply([[0, { say: "One. Two. Three. " }], [1000, { say: "Four. " }], [1200, { end: { status: 200 } }]]);
    enterLive("islam");
    let over = null;
    const turn = hear(reply).then((end) => { over = window.__now(); return end; });
    // The new voice's first sound comes a moment later than the stand-in browser's, so it is cut once two are heard.
    if (window.__made) for (let i = 0; i < 100 && window.__spoken.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
    else await new Promise((r) => setTimeout(r, 400));
    stopSpeaking();
    await new Promise((r) => setTimeout(r, 100));
    const caption = document.getElementById("live-head").textContent, overAtCut = over;
    const end = await turn;
    return { end, caption, overAtCut, over, spoken: window.__spoken };
  });
  const ok = same(texts(got), ["One.", "Two."]) && /Thinking/.test(got.caption) && got.overAtCut === null && got.over >= 1200 && got.end.status === 200;
  report(ok, "F. Cut short mid-reply: the rest is not spoken, and the turn ends when the reply is whole", got);
  await page.close();
}

{
  const page = await open();
  const got = await page.evaluate(async () => { await say("First. Second!"); return { spoken: window.__spoken }; });
  report(same(texts(got), ["First.", "Second!"]), "G. A whole text is still spoken sentence by sentence", got);
  await page.close();
}

{
  const page = await open();
  const got = await page.evaluate(async () => { await say("Here he is. <member>Peace. Who sent you?</member>"); return { spoken: window.__spoken }; });
  const ok = same(texts(got), ["Here he is.", "Peace.", "Who sent you?"]) && same(got.spoken.map((s) => s.member), [false, true, true]);
  report(ok, "I. A whole text keeps the member's voice and drops his marks", got);
  await page.close();
}

// C13: the wait is timed to the first sound he hears, and the hearing connection is opened as the last sentence begins.
{
  const page = await open();
  const got = await page.evaluate(async () => {
    const opened = [];
    window.WebSocket = class { static CONNECTING = 0; static OPEN = 1; readyState = 0; constructor() { opened.push(window.__now()); } send() {} close() {} };
    hearingMode = "flux";
    token = "code";
    window.__hold = 500;
    window.__t0 = performance.now();
    waitFrom = performance.now();
    await hear(window.__reply([[0, { say: "One. Two. " }], [50, { end: { status: 200 } }]]));
    const heard = window.__sounds?.[0] ? Math.round(window.__sounds[0].heard - window.__t0) : window.__hold;
    return { wait: takeWait(), heard, last: window.__spoken[1]?.at, opened };
  });
  const ok = got.wait >= 450 && Math.abs(got.wait - got.heard) <= 80 && got.opened.length === 1 && Math.abs(got.opened[0] - got.last) <= 80;
  report(ok, "C13: the wait is timed to the first sound, and hearing is opened as the last sentence begins", got);
  await page.close();
}
}
voice = VOICES[1];

// C10 and C11: every word is made on the device, none is sent, and the coach is Preston, the member Miles.
{
  const sent = [];
  const page = await open(sent);
  const got = await page.evaluate(async () => {
    await hear(window.__reply([[0, { say: "Here's Bilal at his table. <member>Peace, my friend.</member> Time out. Ask him why." }], [100, { end: { status: 200 } }]]));
    return { spoken: window.__spoken, browser: window.__browser };
  });
  const words = ["Here's Bilal at his table.", "Peace, my friend.", "Time out.", "Ask him why."];
  const carried = sent.filter((r) => words.some((w) => r.includes(w)) || /Bilal|Peace|friend/.test(r));
  report(same(texts(got), words) && got.browser.length === 0 && carried.length === 0 && sent.some((r) => /voice\/.*index\.js/.test(r)),
    "C10: every word is made on the device, and no request for the voice carries any", { spoken: texts(got), browser: got.browser, carried });
  report(same(got.spoken.map((s) => s.voice), ["Preston", "Miles", "Preston", "Preston"]),
    "C11: the coach is Preston, and the words between the member's marks are Miles's", got.spoken.map((s) => s.voice));
  await page.close();
}

// C14: heard from the first piece while the rest is made, the next made meanwhile, and no gap.
{
  const page = await open();
  const got = await page.evaluate(async () => {
    window.__seconds = 2;
    await hear(window.__reply([[0, { say: "The first sentence. The second one. And the third. " }], [100, { end: { status: 200 } }]]));
    const s = window.__sounds, made = window.__made;
    const firstEnds = Math.max(...s.filter((x) => x.n === 1).map((x) => x.end));
    return {
      sounds: s.length,
      gaps: s.slice(1).map((x, i) => Math.round((x.at - s[i].end) * 1000)).filter((ms) => ms > 1),
      beforeMade: s.length > 0 && made[0].done !== null && s[0].heard < made[0].done,
      nextMeanwhile: s.length > 0 && made[1].began < s[0].called + (firstEnds - s[0].at) * 1000,
    };
  });
  report(got.sounds >= 12 && got.gaps.length === 0 && got.beforeMade && got.nextMeanwhile,
    "C14: a sentence is heard from its first piece, the next is made while it plays, and no gap falls", got);
  await page.close();
}

// C15: the live screen follows what is heard.
{
  const page = await open();
  const got = await page.evaluate(async () => {
    window.__seconds = 0.8;
    window.__hold = 600;
    enterLive("islam");
    setMode(MODES.thinking);
    const seen = [];
    const watch = setInterval(() => {
      const now = window.__sounds.at(-1)?.context.currentTime ?? 0;
      const on = window.__sounds.find((s) => now > s.at + 0.1 && now < s.end - 0.1);
      seen.push({ head: document.getElementById("live-head").textContent, on: on?.voice ?? null, before: window.__sounds.length === 0,
        bar: Number(document.querySelector(".orb i").style.getPropertyValue("--s")) });
    }, 20);
    await hear(window.__reply([[0, { say: "Here's Bilal. <member>Peace to you.</member> Time out now." }], [50, { end: { status: 200 } }]]));
    clearInterval(watch);
    const s = window.__sounds;
    const overAfter = s.length ? Math.round((s[0].context.currentTime - s.at(-1).end) * 1000) : null;
    const bars = seen.filter((x) => x.on).map((x) => x.bar);
    return {
      early: seen.filter((x) => x.before && /speaking/.test(x.head)).length,
      coach: [...new Set(seen.filter((x) => x.on === "Preston").map((x) => x.head))],
      member: [...new Set(seen.filter((x) => x.on === "Miles").map((x) => x.head))],
      barsMove: bars.length ? Math.round((Math.max(...bars) - Math.min(...bars)) * 100) : 0,
      overAfter,
    };
  });
  report(got.early === 0 && same(got.coach, ["Coach is speaking"]) && same(got.member, ["Bilal is speaking"]) && got.barsMove >= 5 && got.overAfter >= 0,
    "C15: the screen names who is heard, the bars move as he speaks, and the turn ends after the last sound", got);
  await page.close();
}

// C16: each of the four silences the voice at the tap, and nothing more of the reply is heard.
const LONG = "One is here. Two is here. Three is here. Four is here. ";
const taps = [
  { name: "Again", button: "#centre", says: LONG, when: () => document.getElementById("centre").textContent === "Again" && document.getElementById("centre").getAttribute("aria-disabled") !== "true" },
  { name: "Time out", button: "#centre", says: "Here's Bilal. <member>" + LONG, when: () => /Bilal is speaking/.test(document.getElementById("live-head").textContent) },
  { name: "Back to the member", button: "#back-to-member", says: "Here's Bilal. <member>Hello.</member> " + LONG, when: () => !document.getElementById("back-to-member").hidden },
  { name: "End", button: "#end", says: LONG, when: () => true },
];
for (const tap of taps) {
  const page = await open();
  await page.evaluate((says) => {
    window.__seconds = 1;
    enterLive("islam");
    setMode(MODES.thinking);
    hear(window.__reply([[0, { say: says }], [300, { end: { status: 200, reply: "whole" } }], [2500, { say: "Five is here. " }]]));
  }, tap.says);
  await page.waitForFunction(() => window.__spoken.length >= 1, null, { timeout: 8000 }).catch(() => {});
  await page.waitForFunction(tap.when, null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(400);
  const at = await page.evaluate((button) => {
    const tapped = { now: window.__sounds.at(-1)?.context.currentTime ?? 0, sounds: window.__sounds.length, spoken: window.__spoken.length };
    document.querySelector(button).click();
    return tapped;
  }, tap.button);
  await page.waitForTimeout(3000);
  const got = await page.evaluate((at) => ({
    before: at.spoken,
    stillSounding: window.__sounds.filter((s) => (s.stopped ?? s.end) > at.now + 0.02 && !(s.stopped !== null && s.stopped <= at.now + 0.02)).length,
    scheduledAfter: window.__sounds.length - at.sounds,
    spokenAfter: window.__spoken.length - at.spoken,
  }), at);
  report(got.before >= 1 && got.stillSounding === 0 && got.scheduledAfter === 0 && got.spokenAfter === 0,
    `C16: ${tap.name} silences the new voice at the tap`, got);
  await page.close();
}

// C22: a new voice that fails leaves the rest of the sitting to the browser's voice.
const THREE = "One is here. Two is here. Three is here. ";
const said = (got) => ({ made: got.spoken.map((s) => s.text), browser: got.browser });
// Speaks `THREE` with the stand-in set up to fail, and gives what each voice said and how long the turn took.
const failing = async (page, settings) => page.evaluate(async ({ settings, three }) => {
  Object.assign(window, settings);
  const began = performance.now();
  await hear(window.__reply([[0, { say: three }], [100, { end: { status: 200 } }]]));
  return { spoken: window.__spoken, browser: window.__browser, took: Math.round(performance.now() - began) };
}, { settings, three: THREE });

{
  const page = await open();
  const got = await failing(page, { __fail: 2 });
  const later = await page.evaluate(async () => {
    await say("Four is here.");
    const loads = window.__loads;
    setMode(MODES.idle);
    await new Promise((r) => setTimeout(r, 300));
    return { browser: window.__browser, loads, after: window.__loads, home: document.getElementById("voice-home").textContent };
  });
  report(same(got.spoken.map((s) => s.text), ["One is here."]) && same(got.browser, ["Two is here.", "Three is here."]),
    "C22: a voice that reports an error leaves the rest of the reply to the browser's voice, from the sentence that failed", said(got));
  report(later.browser.at(-1) === "Four is here." && later.loads === 1 && later.after === 2 && !/can't run/.test(later.home),
    "C22: the browser's voice speaks for the rest of the sitting, and the failed voice is loaded afresh before the next", later);
  await page.close();
}

for (const [name, settings, made] of [["gives no sound", { __stall: 2 }, ["One is here."]], ["stops partway through a sentence", { __stallAfter: 2 }, ["One is here.", "Two is here."]]]) {
  const page = await open();
  const got = await failing(page, settings);
  report(same(got.spoken.map((s) => s.text), made) && same(got.browser, ["Two is here.", "Three is here."]) && got.took >= 5000 && got.took < 8000,
    `C22: a voice that ${name} for five seconds leaves the rest to the browser's voice, from that sentence`, { ...said(got), took: got.took });
  await page.close();
}

for (const [name, stop, go] of [
  ["the page is hidden", () => window.__hidden(true), () => window.__hidden(false)],
  ["its sound is interrupted, as by a phone call", () => audio.suspend(), () => audio.resume()],
]) {
  const page = await open();
  await page.evaluate(({ three }) => {
    window.__hidden = (hidden) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    window.__stall = 2;
    hear(window.__reply([[0, { say: three }], [100, { end: { status: 200 } }]]));
  }, { three: THREE });
  await page.waitForFunction(() => window.__made.length === 2);
  await page.evaluate(stop);
  await page.waitForTimeout(6000);
  const during = await page.evaluate(() => [...window.__browser]);
  await page.evaluate(go);
  await page.waitForTimeout(6500);
  const after = await page.evaluate(() => [...window.__browser]);
  report(during.length === 0 && same(after, ["Two is here.", "Three is here."]), `C22: the five seconds don't run while ${name}`, { during, after });
  await page.close();
}

{
  const page = await open();
  const got = await page.evaluate(async () => {
    await hear(window.__reply([[0, { say: "One is here. " }], [6500, { say: "Two is here." }], [6600, { end: { status: 200 } }]]));
    return { spoken: window.__spoken, browser: window.__browser };
  });
  report(same(got.spoken.map((s) => s.text), ["One is here.", "Two is here."]) && got.browser.length === 0,
    "C22: a voice with no whole sentence still to say has not failed", said(got));
  await page.close();
}

await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
