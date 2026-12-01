// The page's listening, checked in a real browser with a stand-in for its speech recognition.
//
// The browser ends a listen at the trainee's first short pause, so the page listens again after each
// piece and sends his answer only once he has been quiet for a while (MORE_MS in public/index.html).
// Each scenario below is the trainee's speech as timed phrases; the stand-in hears them as Chrome
// does, with timings taken from a real Chrome run: a listen is ready about 150 ms after it starts,
// ends about 800 ms after speech stops, and reports speech starting about 300 ms into it.
//
// Known limit, not checked: words he begins within about 300 ms of the end of the wait are lost,
// because the browser has not yet reported his speech when the wait ends. The coach's rule on
// answers cut off (SKILL.md, "What speech recognition loses") covers that case.
//
// At each pause the page also asks the site whether he has finished (/api/ending, judged by Haiku), and
// sends his answer at once on a "finished". Scenarios J to M stand in for the site's verdict: the
// verdict for the words so far, and how long it takes. The others have no verdict (the stand-in
// server answers 404), so the page waits as it did before.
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

// opts: speechstart (does the browser fire it), ssDelay, failWith (error on first start)
const fake = (phrases, opts) => `(() => {
  const LAT = 150, ENDPOINT = 800, NO_SPEECH = 8000, SS = ${opts.ssDelay ?? 300}, FIRES_SS = ${opts.speechstart !== false};
  const phrases = ${JSON.stringify(phrases)};
  let t0 = null, n = 0; window.__log = [];
  const now = () => performance.now() - t0;
  const log = (m) => window.__log.push(Math.round(now()) + "ms " + m);
  // The words of a phrase spoken between a and b (whole words, by time).
  const words = (p, a, b) => { const w = p.text.split(" "), d = (p.end - p.start) / w.length;
    return w.filter((_, i) => p.start + i * d >= a && p.start + (i + 1) * d <= b + 1).join(" "); };
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    start() {
      if (t0 === null) t0 = performance.now();
      const id = ++n, me = this; this.live = true; this.timers = [];
      const at = (t, f) => this.timers.push(setTimeout(f, Math.max(0, t - now())));
      log("#" + id + " start()");
      ${opts.failWith ? `setTimeout(() => { me.onerror && me.onerror({ error: "${opts.failWith}" }); me.onend && me.onend(); }, 50); return;` : ""}
      const a = now() + LAT; this.a = a;
      // Phrases this listen hears: from audio start on, chained while gaps are under ENDPOINT.
      const heard = []; let last = null;
      for (const p of phrases) {
        if (p.end <= a) continue;
        if (last !== null && p.start - last > ENDPOINT) break;
        heard.push(p); last = p.end;
      }
      this.heard = heard;
      if (!heard.length) { at(a + NO_SPEECH, () => { log("#" + id + " no-speech"); me.finish(null, "no-speech"); }); return; }
      if (FIRES_SS) at(Math.max(a, heard[0].start) + SS, () => { log("#" + id + " speechstart"); me.onspeechstart && me.onspeechstart(); });
      at(last + ENDPOINT, () => me.finish(me.textUpTo(last)));
    }
    textUpTo(t) { return this.heard.map((p) => words(p, this.a, t)).filter(Boolean).join(" "); }
    finish(text, error) {
      if (!this.live) return; this.live = false; this.timers.forEach(clearTimeout);
      if (text) { log("result \\"" + text + "\\""); this.onresult && this.onresult({ results: [[{ transcript: text }]] }); }
      if (error) this.onerror && this.onerror({ error });
      log("end"); this.onend && this.onend();
    }
    // stop(): what was heard so far comes back as a result; abort(): it is dropped.
    stop() { log("stop()"); if (this.live) setTimeout(() => this.finish(this.textUpTo(now())), 30); }
    abort() { log("abort()"); if (!this.live) return; this.live = false; this.timers.forEach(clearTimeout);
      setTimeout(() => { this.onerror && this.onerror({ error: "aborted" }); log("end"); this.onend && this.onend(); }, 0); }
  };
})();`;

const S = (text, start, end) => ({ text, start, end });
const scenarios = [
  { name: "A. One pause of 1.5 s", want: "God forbids the bowing to images and serving them as well",
    phrases: [S("God forbids the bowing to images", 500, 2500), S("and serving them as well", 4000, 5500)] },
  { name: "B. Short breaths (0.6 s)", want: "The first thing is that they bow down and the second is that they serve them",
    phrases: [S("The first thing", 500, 1300), S("is that they bow down", 1900, 3000), S("and the second", 3600, 4300), S("is that they serve them", 4900, 6000)] },
  { name: "C. Two pauses of 2 s", want: "First I would ask him what he means by that and then how he came to that conclusion",
    phrases: [S("First I would ask him", 500, 1800), S("what he means by that", 3800, 5000), S("and then how he came to that conclusion", 7000, 9000)] },
  { name: "D. Pause of 4 s: he has finished", want: "God forbids the bowing to images",
    phrases: [S("God forbids the bowing to images", 500, 2500), S("and serving them as well", 6500, 8000)] },
  { name: "E. Resumes late in the wait", want: "Them and we tell them that they have interrupted us",
    phrases: [S("Them and we tell them", 500, 1800), S("that they have interrupted us", 4100, 6000)] },
  // Without speechstart the wait ends while he is speaking: what was heard by then is kept, and only
  // what he says while the page starts listening again (a word or two) is lost.
  { name: "F. Browser never fires speechstart", speechstart: false, want: "God forbids the bowing to images and serving them…",
    ok: (got) => got.startsWith("God forbids the bowing to images and serving them"),
    phrases: [S("God forbids the bowing to images", 500, 2500), S("and serving them as well", 3500, 5800)] },
  { name: "G. Silence first, then an answer", want: "Bowing down and serving",
    phrases: [S("Bowing down and serving", 9500, 11000)] },
  { name: "H. Microphone blocked", failWith: "not-allowed", want: "error not-allowed", phrases: [] },
  // The site's verdict. "verdict" gives { finished } for the words so far, or a status the site fails with.
  // Without a verdict, A's answer ends 2.5 s in and is sent about 5.5 s in; with one, about 2 s sooner.
  { name: "J. Finished ending: sent at once", want: "God forbids the bowing to images", endedBy: "verdict", within: 4.2,
    verdict: () => ({ finished: true }), verdictMs: 300,
    phrases: [S("God forbids the bowing to images", 500, 2500)] },
  { name: "K. Mid-sentence pause: waited on", want: "God forbids the bowing to images and serving them as well", endedBy: "verdict",
    verdict: (text) => ({ finished: !/ and$/.test(text) }), verdictMs: 300,
    phrases: [S("God forbids the bowing to images and", 500, 2500), S("serving them as well", 4000, 5500)] },
  // "Finished" on his first piece comes back 1.5 s after the pause, when he has begun again: it is
  // ignored. The whole answer is judged unfinished here, so that only the wait can end it.
  { name: "L. Verdict arrives after he speaks again", want: "God forbids the bowing to images and serving them as well", endedBy: "wait",
    verdict: (text) => ({ finished: text === "God forbids the bowing to images" }), verdictMs: 1500,
    phrases: [S("God forbids the bowing to images", 500, 2500), S("and serving them as well", 3800, 5500)] },
  { name: "M. The site fails: the two-second wait", want: "God forbids the bowing to images", endedBy: "wait", atLeast: 5,
    verdict: () => 500, verdictMs: 100,
    phrases: [S("God forbids the bowing to images", 500, 2500)] },
];

const browser = await chromium.launch();
let failed = 0;
for (const sc of scenarios) {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript(fake(sc.phrases, sc));
  const asked = [];
  if (sc.verdict) await page.route("**/api/ending", async (route) => {
    const { text } = JSON.parse(route.request().postData());
    const v = sc.verdict(text);
    asked.push(`"${text}" -> ${JSON.stringify(v)}`);
    await new Promise((r) => setTimeout(r, sc.verdictMs));
    await route.fulfill(typeof v === "number" ? { status: v, body: "{}" } : { contentType: "application/json", body: JSON.stringify(v) });
  });
  await page.goto(BASE);
  const t = Date.now();
  const got = await page.evaluate(() => Promise.race([
    listen().then((x) => x, (e) => "error " + e.message),
    new Promise((r) => setTimeout(() => r("TIMEOUT"), 30000)),
  ]));
  const secs = ((Date.now() - t) / 1000).toFixed(1);
  const endedBy = await page.evaluate(() => endedBy);
  const ok = (sc.ok ? sc.ok(got) : got === sc.want) &&
    (!sc.endedBy || endedBy === sc.endedBy) && (!sc.within || secs <= sc.within) && (!sc.atLeast || secs >= sc.atLeast);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${sc.name}  (${secs}s${sc.verdict ? ", ended by " + endedBy : ""})\n      got:  ${JSON.stringify(got)}${ok ? "" : "\n      want: " + JSON.stringify(sc.want) + (sc.endedBy ? " ended by " + sc.endedBy : "") + (sc.within ? " within " + sc.within + "s" : "") + (sc.atLeast ? " after " + sc.atLeast + "s" : "")}`);
  if (process.env.VERBOSE || !ok) for (const a of asked) console.log("        asked " + a);
  if (process.env.VERBOSE || !ok) for (const l of await page.evaluate(() => window.__log)) console.log("        " + l);
  await page.close();
}

// Pausing mid-answer drops what was half heard and waits; resuming listens afresh.
{
  const page = await browser.newPage();
  await page.addInitScript(fake([S("God forbids the bowing", 500, 2000)], {}));
  await page.goto(BASE);
  const got = await page.evaluate(async () => {
    const p = listen(); let settled = "pending"; p.then((x) => (settled = x));
    await new Promise((r) => setTimeout(r, 1200)); setMic(false);
    await new Promise((r) => setTimeout(r, 300));
    return { settled, mode: document.getElementById("caption").textContent };
  });
  const ok = got.settled === "pending" && /Paused/.test(got.mode);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  I. Pause tapped mid-answer: nothing sent, waits  ${JSON.stringify(got)}`);
  await page.close();
}
await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
