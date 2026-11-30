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
// In a round whose member steamrolls, the page cuts him off once he has been speaking CUT_MS; scenarios
// J to N check that.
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
  // In a round whose member steamrolls, the page cuts him off once he has been speaking CUT_MS (5 s),
  // and gives what he got out with the cut-in it says over him.
  { name: "J. Cut-in round: a long answer is cut off at 5 s", cut: true, want: "CUT[Hold on, hold on…] Well the Gospels were written by…",
    ok: (got) => /^CUT\[Hold on, hold on…\] Well the Gospels were written by/.test(got) && !got.endsWith("they all agree"),
    phrases: [S("Well the Gospels were written by the apostles who walked with Jesus and they all agree", 500, 9000)] },
  { name: "K. Cut-in round: a short answer is not cut", cut: true, want: "Can I finish this one point",
    phrases: [S("Can I finish this one point", 500, 2500)] },
  { name: "L. Cut-in round: time runs out in a pause, cut when he speaks again", cut: true, want: "CUT[Hold on, hold on…] Well the Gospels were written…",
    ok: (got) => got.startsWith("CUT[Hold on, hold on…] Well the Gospels were written"),
    phrases: [S("Well the Gospels were written", 500, 4500), S("by the apostles who walked with him", 6000, 9000)] },
  { name: "M. Cut-in round: time runs out after he has finished", cut: true, want: "Well the Gospels were written by the apostles",
    phrases: [S("Well the Gospels were written by the apostles", 500, 4800)] },
];

const browser = await chromium.launch();
let failed = 0;
for (const sc of scenarios) {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript(fake(sc.phrases, sc));
  await page.goto(BASE);
  const t = Date.now();
  const got = await page.evaluate((cut) => Promise.race([
    listen(cut ? CUT_MS : 0).then((x) => (x.cut ? `CUT[${x.cut}] ` : "") + x.text, (e) => "error " + e.message),
    new Promise((r) => setTimeout(() => r("TIMEOUT"), 30000)),
  ]), Boolean(sc.cut));
  const secs = ((Date.now() - t) / 1000).toFixed(1);
  const ok = sc.ok ? sc.ok(got) : got === sc.want;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${sc.name}  (${secs}s)\n      got:  ${JSON.stringify(got)}${ok ? "" : "\n      want: " + JSON.stringify(sc.want)}`);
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
// The whole turn in a cut-in round: the page cuts him off, says the cut-in at once, and sends what he
// got out with it; the site's stand-in here answers as the member would.
{
  const page = await browser.newPage();
  await page.addInitScript(fake([S("Well the Gospels were written by the apostles who walked with Jesus", 500, 9000)], {}));
  await page.addInitScript(() => {
    window.__said = [];
    const fakeVoice = { speak: (u) => { window.__said.push(u.text); setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 20); }, cancel() {}, getVoices: () => [] };
    Object.defineProperty(window, "speechSynthesis", { value: fakeVoice });
  });
  const sent = [];
  await page.route("**/api/turn", (route) => {
    const body = JSON.parse(route.request().postData());
    sent.push(body);
    const reply = sent.length === 1 ? "The Injil was lost." : "And Mark's ending was added!";
    return route.fulfill({ contentType: "application/json", body: JSON.stringify({ session_id: "s", reply, cut_in: true }) });
  });
  await page.goto(BASE);
  const said = await page.evaluate(async () => {
    group = "islam";
    const mine = ++run;
    converse("Ready.", mine);
    while (window.__said.filter((x) => x.includes("Mark")).length === 0) await new Promise((r) => setTimeout(r, 100));
    run++;
    return window.__said;
  });
  const cutTurn = sent[1] || {};
  const ok = cutTurn.cut === "Hold on, hold on…" && /^Well the Gospels were written/.test(cutTurn.text)
    && said.indexOf("Hold on, hold on…") >= 0 && said.indexOf("Hold on, hold on…") < said.findIndex((x) => x.includes("Mark"));
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  N. Cut-in round, whole turn: says the cut-in, then sends it  sent ${JSON.stringify(cutTurn)}; said ${JSON.stringify(said)}`);
  await page.close();
}
await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
