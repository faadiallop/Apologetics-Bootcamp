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

const day = (ms) => new Date(Date.now() - ms).toISOString().slice(0, 10);
const tactic = (id, status, hits = 0, chances = 0, passes = 0) => ({
  id, status, hits, chances, passes_in_row: passes, passes_needed: id === "questions_that_make_the_point" ? 3 : 2,
  sets_in_row: id === "finding_the_flaws" ? 0 : null,
});
const base = (group, over) => ({
  v: 1, group, started_at: "2026-11-03", lessons: [], stopped_in: { kind: "none", id: null, progress: "not_started" }, tactics: [], hard_tactics: [],
  last_round: null, on_topic: null, personas: [1, 2, 3].map((level) => ({ level, passed: false })), milestones: { street_ready: null, capable: null, master: null },
  rapid_fire: null, real_conversations: 0, coaching: { passes_in_row: 0, trainees_debriefed: 0 }, bridge: { gospel_in_row: 0, crossing_hits_last5: 0, full_passes: 0 },
  passages: [], new_objections: [], ...over,
});
const JW = base("jehovahs-witnesses", {
  stage: "method", beginner: false, next: "The rescues drill again.", stopped_in: { kind: "drill", id: "rescues", progress: "part_way" },
  lessons: [{ id: "argument", passes_in_row: 2, passes_needed: 2 }],
  tactics: [tactic("gather", "cleared", 8, 9, 2), tactic("burden_of_proof", "cleared", 10, 12, 2), tactic("rescues", "hard", 2, 5, 0),
    ...["staying_on_topic", "steamroller", "questions_that_make_the_point", "turnabout", "finding_the_flaws"].map((id) => tactic(id, "not_taught"))],
  hard_tactics: ["rescues"], passages: ["Matthew 26:26–28", "John 6:53"], personas: [{ level: 1, passed: true }, { level: 2, passed: false }, { level: 3, passed: false }],
});
const ISLAM = base("islam", {
  stage: "foundation", beginner: true, next: "Finish the lesson on how to carry yourself.",
  lessons: [{ id: "scripture_on_error", passes_in_row: 2, passes_needed: 2 }], stopped_in: { kind: "lesson", id: "carry_yourself", progress: "part_way" },
});
const ROUND = { date: day(0), drill: "rescues", round_in_drill: 2, counts: [{ id: "rescues", hits: 1, chances: 3 }], knowledge: 8, wisdom: 7, character: 8, overall: 7.7,
  passed: false, done_well: "You asked how she became a Witness and listened.", to_change: { said: "Okay, so in John 1…", better: "I haven't made that claim yet." } };
const cardsOf = (jw = JW) => ({ groups: {
  "jehovahs-witnesses": { fields: jw, saved_at: Date.now() - 3_600_000, last_turn_at: Date.now() - 3_600_000 },
  islam: { fields: ISLAM, saved_at: Date.now() - 7 * 86_400_000, last_turn_at: Date.now() - 6 * 86_400_000 },
  "jewish-people": null, atheism: null, "icon-veneration": null,
} });
const STATUS = { name: "Sam", owner: false, hearing: "whisper", allowance: true, paused: false,
  spent_usd: { you_today: 0.4, you_month: 2, site_today: 1, site_month: 20 }, limits_usd: { you_today: 1.25, you_month: 21, site_today: 4, site_month: 105 } };

const fake = (signedIn, gpu = true) => `(() => {
  ${signedIn ? 'localStorage.setItem("invite-code", "code");' : ""}
  localStorage.setItem("home-side", "train");
  window.__spoken = [];
  // A browser that can run the new voice, as most can, carries its offer on home.
  Object.defineProperty(navigator, "gpu", { configurable: true, value: ${gpu ? "{ requestAdapter: async () => ({}) }" : "undefined"} });
  if (!window.SpeechSynthesisUtterance) window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  let live = null;
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
    speak(u) { live = u; if (u.text.trim()) window.__spoken.push(u.text); setTimeout(() => { u.onstart && u.onstart(); setTimeout(() => { if (live === u) { live = null; u.onend && u.onend(); } }, 30); }, 5); },
    cancel() { live = null; }, pause() {}, resume() {}, getVoices() { return []; },
  } });
  window.vad = { MicVAD: { async new(options) { window.__ears = options; return { async start() {}, async pause() {} }; } } };
  window.__speak = () => { window.__ears.onSpeechStart(); window.__ears.onSpeechEnd(new Float32Array(1600)); };
})();`;

const stream = (say, end) => ({ status: 200, contentType: "text/event-stream",
  body: say.map((s) => `data: ${JSON.stringify({ say: s })}\n\n`).join("") + `data: ${JSON.stringify({ end: { status: 200, session_id: "s1", reply: say.join(""), ...end } })}\n\n` });
const json = (status, body) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

const browser = await chromium.launch();
let failed = 0;
const check = (ok, name, got) => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "\n      got: " + JSON.stringify(got)}`); };

async function open({ width = 1280, height = 800, signedIn = true, status = STATUS, turns = [], heard = [], gpu = true } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript(fake(signedIn, gpu));
  await page.route(/cdn\.jsdelivr\.net/, (route) => route.fulfill({ contentType: "text/css", body: "" }));
  const site = { cards: cardsOf(), sent: [], turns, heard, deleted: [], resetFails: false };
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/signin") return route.fulfill(json(200, { name: "Sam", owner: false }));
    if (url.pathname === "/api/status") return route.fulfill(json(200, status));
    if (url.pathname === "/api/cards") return route.fulfill(json(200, site.cards));
    if (url.pathname.startsWith("/api/cards/") && route.request().method() === "DELETE") {
      const g = url.pathname.split("/").pop();
      site.deleted.push(g);
      if (site.resetFails) return route.fulfill(json(500, { error: "Something went wrong." }));
      site.cards.groups[g] = null;
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === "/api/session") return route.fulfill(json(200, { group: "jehovahs-witnesses" }));
    if (url.pathname === "/api/listen") return route.fulfill(json(200, { text: site.heard.shift() ?? "", complete: true }));
    if (url.pathname === "/api/turn") {
      site.sent.push(JSON.parse(route.request().postData()));
      const next = site.turns.shift();
      return route.fulfill(next ? stream(...next) : stream(["Go on."], {}));
    }
    return route.fulfill(json(404, { error: "Not found." }));
  });
  await page.goto(BASE);
  return { page, site };
}
const shot = (page, name) => (process.env.SHOTS ? page.screenshot({ path: join(process.env.SHOTS, name + ".png") }) : null);
const text = (page, sel) => page.locator(sel).first().innerText().catch(() => "");
const visible = (page) => page.evaluate(() => ["cannot-view", "signin-view", "choose", "page", "live"].filter((id) => !document.getElementById(id).hidden));


// Temporary: pictures of each screen, at a phone's and a desktop's size, with the made-up data above.
const STATUS_P = { ...STATUS, sittings_left: { today: 2, month: 30 }, sittings_a_day: 2,
  practice_topics: { islam: [{ id: "bible-changed", name: "Was the Bible changed?" }, { id: "crucifixion", name: "Was Jesus crucified?" }] } };
const out = process.env.SHOTS;
const snap = async (page, name) => { await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(900); await page.screenshot({ path: join(out, name + ".png") }); console.log("shot", name); };
const COACHED = [["<member>I must go to prayer. Peace be with you.</member> ", "Coach here. Your question, which Injil he meant, worked well."], {
  round: "ended: practice", in_round: false, sitting_closed: true, sittings_left: { today: 1, month: 29 },
  practice_end: { worked: "Which Injil do you mean?", try_saying: "Which Gospel did the Christians of Muhammad's day have?",
    next: { topic: "crucifixion", topic_name: "Was Jesus crucified?", member: "Academic" } } }];
const ROUNDS = [[["You're at a Witness's door on a Saturday morning. Here's Sarah. ", "<member>Good morning! Have you ever wondered why the world is so troubled?</member>"], { round: "started", drill: "rescues" }]];

async function step(name, fn) { try { await fn(); } catch (e) { failed++; console.log("FAIL", name, e.message.split("\n")[0]); } }

for (const [size, width, height] of [["phone", 390, 844], ["desktop", 1440, 900]]) {
  const wide = width >= 1024;
  const start = async (opts = {}) => (await open({ width, height, status: STATUS_P, ...opts })).page;

  await step(size + " welcome", async () => {
    const page = await start();
    await page.addInitScript('localStorage.removeItem("home-side")');
    await page.reload();
    await page.locator("#welcome:not([hidden])").waitFor();
    await snap(page, size + "-01-welcome");
    await page.close();
  });
  await step(size + " home", async () => {
    const page = await start();
    await page.locator("#groups [data-group]").first().waitFor();
    await snap(page, size + "-02-home-training");
    await page.locator('[data-side="practice"]:visible').click();
    await page.locator('#groups [data-group="islam"]').click();
    await snap(page, size + "-03-practice");
    await page.close();
  });
  if (!wide) await step(size + " path", async () => {
    const page = await start();
    await page.locator('#groups [data-group="jehovahs-witnesses"]').click();
    await page.locator("h1", { hasText: "Your path" }).waitFor();
    await snap(page, size + "-04-path");
    await page.locator("a", { hasText: "All 9 tactics" }).click();
    await page.locator("h1", { hasText: "Tactic board" }).waitFor();
    await snap(page, size + "-05-tactics");
    await page.goBack();
    await page.locator("h1", { hasText: "Your path" }).waitFor();
    await page.locator("a", { hasText: "Milestones" }).click();
    await page.locator("h1", { hasText: "From trainee to trainer" }).waitFor();
    await snap(page, size + "-06-milestones");
    await page.close();
  });
  await step(size + " live", async () => {
    const page = await start({ turns: structuredClone(ROUNDS) });
    if (wide) { await page.locator("#pane:not([hidden]) #start").waitFor(); }
    else { await page.locator('#groups [data-group="jehovahs-witnesses"]').click(); }
    await page.locator("#start").click();
    await page.waitForFunction(() => document.getElementById("live-head").textContent === "Your turn: speak now", null, { timeout: 15000 });
    await snap(page, size + "-07-live");
    if (await page.locator("#panel").isHidden()) await page.click("#progress-toggle");
    await page.locator("#panel-body h2").waitFor();
    await snap(page, size + "-08-progress");
    await page.close();
  });
  await step(size + " coaching", async () => {
    const page = await start({ turns: structuredClone([COACHED]) });
    await page.locator('[data-side="practice"]:visible').click();
    await page.locator('#groups [data-group="islam"]').click();
    await page.locator('input[name="topic"][value="bible-changed"]').check();
    await page.locator("#start-practice").click();
    await page.locator("#coaching:not([hidden])").waitFor({ timeout: 15000 });
    await snap(page, size + "-09-coaching");
    await page.close();
  });
}
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
