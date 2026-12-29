// A reply that the site already holds, on the connection that heard him (blueprint #554, T3). The page runs in a real
// browser with stand-ins for the site, the microphone (the browser's test one) and the device's voice.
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

const voice = () => {
  localStorage.setItem("invite-code", "invited");
  window.__spoken = [];
  // The page asks for the hearing's script before it will train; with the site hearing him, it is never used.
  window.vad = {};
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const voices = [{ name: "Samantha", lang: "en-US", localService: true }, { name: "Daniel", lang: "en-GB", localService: true }];
  let live = null;
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
    getVoices: () => voices,
    cancel() { live = null; },
    speak(u) {
      live = u;
      window.__spoken.push({ text: u.text, voice: u.voice ? u.voice.name : null, pitch: u.pitch });
      setTimeout(() => { if (live === u) u.onstart && u.onstart(); }, 20);
      setTimeout(() => { if (live === u) { live = null; u.onend && u.onend(); } }, 80);
    },
  } });
};

const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, test, ms = 8000) {
  for (const end = Date.now() + ms; ; await sleep(20)) {
    const got = await test();
    if (got) return got;
    if (Date.now() > end) throw new Error("never happened: " + what);
  }
}

const WELCOME = "Welcome to the training.";
const HIS = "Hello, coach.";
const answer = (reply, more = {}) => ({ status: 200, session_id: "s1", reply, ...more });

// Opens the page, starts the training, hears the welcome through, and waits for his turn.
async function hisTurn() {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/cdn\.jsdelivr\.net/, (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
  // turns: what was asked by request. next: the events that answer the next one.
  const site = { turns: [], next: [{ say: WELCOME }, { end: answer(WELCOME) }], sockets: [] };
  await page.route(/\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/turn") {
      site.turns.push(route.request().postDataJSON());
      return route.fulfill({ contentType: "text/event-stream", body: site.next.map((e) => "data: " + JSON.stringify(e) + "\n\n").join("") });
    }
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(path === "/api/status" ? { hearing: "flux" } : path === "/api/cards" ? { groups: {} } : {}) });
  });
  await page.routeWebSocket(/listen-stream/, (ws) => {
    const socket = { said: [], closed: false, says: (m) => ws.send(JSON.stringify(m)), cut: () => ws.close() };
    ws.onMessage((m) => { if (typeof m === "string") socket.said.push(JSON.parse(m)); });
    ws.onClose(() => { socket.closed = true; ws.close(); });
    site.sockets.push(socket);
  });
  await page.addInitScript(voice);
  await page.goto(BASE + "#path/islam");
  await page.click('[data-act="start"]');
  const spoken = () => page.evaluate(() => window.__spoken);
  const words = async () => (await spoken()).map((s) => s.text).join(" ");
  const state = () => page.evaluate(() => document.getElementById("live").dataset.state);
  // The connection a listen has taken and that has heard nothing yet.
  const listeningOn = async (after = null) => {
    const socket = await until("his turn", async () => {
      const found = site.sockets.filter((s) => s.said.some((m) => m.type === "asked")).at(-1);
      return found !== after && (await state()).startsWith("turn") ? found : null;
    });
    socket.says({ type: "speech" });
    return socket;
  };
  const socket = await listeningOn();
  const took = () => site.sockets.flatMap((s) => s.said.filter((m) => m.type === "took"));
  return {
    page, site, socket, spoken, words, state, listeningOn, took, errors,
    // The site's hearing has his words. held: the site has a reply for them on this connection.
    heard: (held = true, s = socket, ago = 0) => s.says({ type: "heard", text: HIS, ended_ms_ago: ago, ...(held && { reply: true }) }),
    // The site saves a turn that is asked by request, and a held reply once the page says it has it. The first is the welcome.
    saved: () => site.turns.length - 1 + took().length,
    close: () => page.close(),
  };
}

let failed = 0;
async function check(name, run) {
  let t = null, problems = [];
  const open = async () => (t = await hisTurn());
  const expect = (ok, what, got) => { if (!ok) problems.push(what + (got === undefined ? "" : ": " + JSON.stringify(got))); };
  try {
    await run(open, expect);
  } catch (error) {
    problems.push(error.message.split("\n")[0]);
  }
  if (t) { if (t.errors.length) problems.push("page errors: " + t.errors.join("; ")); await t.close(); }
  if (problems.length) failed++;
  console.log(`${problems.length ? "FAIL" : "PASS"}  ${name}${problems.map((p) => "\n      " + p).join("")}`);
}

// ---- C10: a held reply is spoken and ends as one that comes by request does.

const SETUP = "Good. Here's Idris. You're at a bus stop with Idris, a Muslim. ";
const MEMBER = "<member>Peace be with you. I hear that you follow Jesus.</member>";
const ENDS = [
  { name: "a turn, with a round begun", pieces: [SETUP, MEMBER], more: {}, then: "turn" },
  { name: "a round", pieces: ["That ends the round. ", "You asked him a good question."], more: { round: "ended" }, then: "turn-no-round" },
  { name: "a sitting", pieces: ["That is all for today. ", "Go in peace."], more: { sitting_closed: true }, then: "done" },
];

for (const end of ENDS) {
  await check(`C10: the same voices, words on the page and end of ${end.name} each way`, async (open, expect) => {
    const whole = end.pieces.join("");
    const events = [...end.pieces.map((say) => ({ say })), { end: answer(whole, end.more) }];
    const got = {};
    for (const held of [false, true]) {
      const t = await open();
      t.site.next = events;
      t.heard(held);
      if (held) for (const e of events) t.socket.says(e);
      await until("the end", async () => (await t.state()) === end.then && (await t.words()).includes(end.pieces.at(-1).replace(/<\/?member>/g, "").split(". ").at(-1).trim()));
      await sleep(300);
      got[held ? "held" : "asked"] = {
        spoken: await t.spoken(),
        page: await t.page.evaluate(() => document.getElementById("live").innerText),
        state: await t.state(),
      };
      expect(t.site.turns.length === (held ? 1 : 2), `${held ? "held" : "asked"}: requests for a turn`, t.site.turns.length);
      expect(t.saved() === 1, `${held ? "held" : "asked"}: turns saved`, t.saved());
      await t.close();
    }
    expect(JSON.stringify(got.held) === JSON.stringify(got.asked), "the two ways differ", got);
  });
}

await check("C10: a held reply is spoken from its first whole sentence, before the rest has come", async (open, expect) => {
  const t = await open();
  expect(t.socket.said[0].ahead === true && typeof t.socket.said[0].tz === "string", "the first message", t.socket.said[0]);
  t.heard();
  await sleep(200);
  expect(!t.socket.closed, "the connection is kept");
  expect(t.took().length === 0, "nothing is taken before the first words", t.took());
  t.socket.says({ say: "Well said. Now ask" });
  await until("the first sentence", async () => (await t.words()).includes("Well said."));
  expect(!(await t.words()).includes("Now ask"), "half a sentence was said", await t.words());
});

await check("C10: the wait and the voice of the reply before go with the page's word, each only once", async (open, expect) => {
  const t = await open();
  t.heard();
  t.socket.says({ say: "First reply. " });
  t.socket.says({ end: answer("First reply.") });
  const second = await t.listeningOn(t.socket);
  // The hearing says that his last word ended a second ago, which tells this wait from the one before.
  await sleep(1300);
  t.heard(true, second, 1000);
  second.says({ say: "Second reply. " });
  second.says({ end: answer("Second reply.") });
  const third = await t.listeningOn(second);
  t.site.next = [{ say: "Third reply." }, { end: answer("Third reply.") }];
  t.heard(false, third);
  await until("the third turn", () => t.site.turns.length === 2);
  const [first, next] = t.took(), asked = t.site.turns[1];
  // The welcome was not an answer to words of his, so it has a voice and no wait.
  expect(first.voice === "browser" && first.wait_ms === null, "with the first word", first);
  expect(next.voice === "browser" && next.wait_ms >= 0 && next.wait_ms < 1000, "with the second word, the first reply's", next);
  expect(asked.voice === "browser" && asked.wait_ms >= 1000, "with the request after, the second reply's", asked);
});

await check("C10: Mute, when he has said something, ends his answer and gets the held reply", async (open, expect) => {
  const t = await open();
  await t.page.click("#mute");
  await until("the page's word that his answer has ended", () => t.socket.said.some((m) => m.type === "finish"));
  t.heard();
  t.socket.says({ say: "Well said. " });
  t.socket.says({ end: answer("Well said.") });
  await until("the reply", async () => (await t.words()).includes("Well said."));
  expect(t.site.turns.length === 1, "no request", t.site.turns.length);
});

await check("C10: a site that sends no reply on the connection is asked as ever", async (open, expect) => {
  const t = await open();
  t.site.next = [{ say: "As ever." }, { end: answer("As ever.") }];
  t.heard(false);
  await until("the reply", async () => (await t.words()).includes("As ever."));
  expect(t.socket.closed, "the connection is closed");
  expect(t.site.turns.length === 2 && t.site.turns[1].text === HIS, "one request with his words", t.site.turns);
  expect(t.took().length === 0, "nothing taken", t.took());
});

// ---- C11: a connection lost.

// Before the first word of the reply: his words are sent as today, and the turn is saved once.
const BEFORE = [
  { name: "as soon as the hearing has his words", send: [] },
  { name: "after the site's other news of the reply", send: [{ moved: true }] },
  { name: "after a piece with nothing but a space in it", send: [{ say: " " }] },
  { name: "with the reply over and none of it said", send: [{ end: answer("") }] },
];
for (const cut of BEFORE) {
  await check(`C11: lost ${cut.name}: his words go as today, and the turn is saved once`, async (open, expect) => {
    const t = await open();
    t.site.next = [{ say: "As today." }, { end: answer("As today.") }];
    t.heard();
    for (const m of cut.send) t.socket.says(m);
    if (!cut.send.some((m) => m.end)) t.socket.cut();
    await until("the reply", async () => (await t.words()).includes("As today."));
    expect(t.site.turns.length === 2 && t.site.turns[1].text === HIS, "one request with his words", t.site.turns);
    expect(t.saved() === 1, "turns saved", t.saved());
  });
}

const BROKEN = "I couldn't reach the site. Check your connection.";
// After it: he is told what he is told when a reply by request breaks off.
for (const cut of [
  { name: "once the site has the page's word", send: ["First sentence. "], word: true },
  { name: "partway through the reply", send: ["First sentence. ", "Second sentence. ", "Third"], word: true },
  { name: "before the site can have the page's word", send: ["First sentence. "], word: false },
]) {
  await check(`C11: lost ${cut.name}: he is told that it broke off, and nothing is asked again`, async (open, expect) => {
    const t = await open();
    t.heard();
    for (const say of cut.send) t.socket.says({ say });
    if (cut.word) await until("the page's word", () => t.took().length === 1);
    t.socket.cut();
    await until("he is told", async () => (await t.words()).includes("Check your connection."));
    await sleep(300);
    expect((await t.words()).includes("First sentence."), "what came is said", await t.words());
    expect((await t.words()).includes(BROKEN), "what he is told", await t.words());
    expect(t.site.turns.length === 1, "no request", t.site.turns);
    expect(cut.word ? t.saved() === 1 : t.saved() <= 1, "turns saved", t.saved());
  });
}

// ---- C12: a tap before the reply's first words.

// What can be tapped then that ends the training or puts other words in the place of his. Time out, Skip and Again are
// offered while his answer is still being sent, and End and a sign-out at any time.
const SENDING = async (t) => {
  await t.page.click("#mute");
  await until("the page's word that his answer has ended", () => t.socket.said.some((m) => m.type === "finish"));
};
// The page is waiting for the reply's first words.
const WAITING = async (t) => {
  t.heard();
  await until("the wait", async () => (await t.state()) === "thinking");
};
const DROPS = [
  { name: "End, while the page waits for the first words", before: WAITING, tap: (t) => t.page.click("#end") },
  { name: "End, while his answer is being sent", before: SENDING, tap: (t) => t.page.click("#end") },
  { name: "a sign-out, while the page waits for the first words", before: WAITING, tap: (t) => t.page.evaluate(() => askForToken(REVOKED)) },
];
for (const drop of DROPS) {
  await check(`C12: ${drop.name}: the reply is dropped, unheard and unsaved`, async (open, expect) => {
    const t = await open();
    await drop.before(t);
    await drop.tap(t);
    await until("the connection closed", () => t.socket.closed, 3000);
    // The site hears of the closing only now, and what it had already sent may still come.
    t.socket.says({ say: "Too late. " });
    await sleep(500);
    expect(!(await t.words()).includes("Too late."), "heard", await t.words());
    expect(t.saved() === 0, "turns saved", t.saved());
    expect(t.site.turns.length === 1, "no request", t.site.turns);
  });
}

await check("C12: Time out, while his answer is being sent, takes the place of his words", async (open, expect) => {
  const t = await open();
  // A round is under way, so that Time out is offered.
  t.heard();
  t.socket.says({ say: "Here's Idris. You're at a bus stop with Idris. <member>Peace be with you.</member>" });
  t.socket.says({ end: answer("Peace be with you.") });
  const second = await t.listeningOn(t.socket);
  await t.page.click("#mute");
  await until("the page's word that his answer has ended", () => second.said.some((m) => m.type === "finish"));
  t.site.next = [{ say: "Time out, then." }, { end: answer("Time out, then.") }];
  await t.page.click("#centre");
  await until("the coach", async () => (await t.words()).includes("Time out, then."));
  expect(second.closed, "the connection is closed");
  expect(t.site.turns.length === 2 && t.site.turns[1].text === "Time out.", "Time out is asked, and his words are not", t.site.turns);
  expect(t.took().length === 1, "no reply to his words is taken", t.took());
});

await check("C12: after the first words, End does as today: the reply is taken to its end, saved and not said", async (open, expect) => {
  const t = await open();
  t.heard();
  t.socket.says({ say: "First sentence. " });
  await until("the reply", async () => (await t.words()).includes("First sentence."));
  await t.page.click("#end");
  await sleep(300);
  expect(!t.socket.closed, "the connection is kept");
  t.socket.says({ say: "Second sentence. " });
  t.socket.says({ end: answer("First sentence. Second sentence.") });
  await until("the reply read to its end", () => t.socket.closed);
  expect(!(await t.words()).includes("Second sentence."), "said after End", await t.words());
  expect(t.saved() === 1, "turns saved", t.saved());
});

await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
