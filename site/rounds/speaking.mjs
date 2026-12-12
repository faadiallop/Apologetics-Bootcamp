// The page's speaking of a streamed reply, checked in a real browser with a stand-in for its voice.
//
// A turn is answered as a stream of events (see `turn` in src/index.ts), and the page speaks each
// sentence as soon as it is whole, while the rest is still on its way. Each scenario below is a
// reply arriving in timed pieces; the stand-in voice takes 300 ms to say a piece and writes down
// when each one starts.
//
// Free: no model or Worker is used. Run from site/rounds: node speaking.mjs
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

// A voice that takes 300 ms a piece, and a reply that arrives as the scenario times it.
const fake = `(() => {
  const t0 = performance.now();
  window.__spoken = [];
  window.SpeechRecognition = class {};
  if (!window.SpeechSynthesisUtterance) window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  let live = null;
  const synth = {
    speak(u) {
      live = u;
      window.__spoken.push({ text: u.text, at: Math.round(performance.now() - t0), member: u.pitch < 1 });
      setTimeout(() => { if (live === u) { live = null; u.onend && u.onend(); } }, 300);
    },
    cancel() { live = null; }, pause() {}, resume() {},
    getVoices() { return []; },
  };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });

  // events: [ms, body] pairs, each sent as one server-sent event; breakAt ends the stream with an error.
  window.__reply = (events, breakAt) => new Response(new ReadableStream({
    start(c) {
      const enc = new TextEncoder();
      for (const [ms, body] of events) setTimeout(() => c.enqueue(enc.encode("data: " + JSON.stringify(body) + "\\n\\n")), ms);
      const last = Math.max(0, ...events.map((e) => e[0]));
      if (breakAt) setTimeout(() => c.error(new Error("broken")), breakAt);
      else setTimeout(() => c.close(), last + 10);
    },
  }), { headers: { "content-type": "text/event-stream" } });
  window.__now = () => Math.round(performance.now() - t0);
})();`;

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
const open = async () => {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript(fake);
  await page.goto(BASE);
  return page;
};

for (const sc of scenarios) {
  const page = await open();
  const got = await page.evaluate(async ({ events, breakAt }) => {
    const end = await hear(window.__reply(events, breakAt));
    return { end, spoken: window.__spoken };
  }, { events: sc.events, breakAt: sc.breakAt });
  report(sc.ok(got), sc.name, got);
  await page.close();
}

// Cut short while the reply is still arriving: nothing more is spoken, the coach shows that he is
// thinking until the reply is whole, and only then is the turn over.
{
  const page = await open();
  const got = await page.evaluate(async () => {
    const reply = window.__reply([[0, { say: "One. Two. Three. " }], [1000, { say: "Four. " }], [1200, { end: { status: 200 } }]]);
    enterLive("islam");   // the live screen, whose headline says what the coach is doing
    let over = null;
    const turn = hear(reply).then((end) => { over = window.__now(); return end; });
    await new Promise((r) => setTimeout(r, 400));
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

// A text that is already whole (a warning, an error, the last words of a session picked up again).
{
  const page = await open();
  const got = await page.evaluate(async () => { await say("First. Second!"); return { spoken: window.__spoken }; });
  report(same(texts(got), ["First.", "Second!"]), "G. A whole text is still spoken sentence by sentence", got);
  await page.close();
}

// The last words of a session picked up again keep the member's voice.
{
  const page = await open();
  const got = await page.evaluate(async () => { await say("Here he is. <member>Peace. Who sent you?</member>"); return { spoken: window.__spoken }; });
  const ok = same(texts(got), ["Here he is.", "Peace.", "Who sent you?"]) && same(got.spoken.map((s) => s.member), [false, true, true]);
  report(ok, "I. A whole text keeps the member's voice and drops his marks", got);
  await page.close();
}

await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
