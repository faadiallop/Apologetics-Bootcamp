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
  await page.route(/cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ contentType: "text/css", body: "" }));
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
/** How many groups the page lists (public/index.html). */
const OURS = 7;
const visible = (page) => page.evaluate(() => ["cannot-view", "signin-view", "choose", "page", "live"].filter((id) => !document.getElementById(id).hidden));

for (const [name, width, height] of [["a phone", 390, 780], ["a short phone", 390, 560], ["a tablet", 820, 1100], ["a wide screen", 1280, 800]]) {
  const { page } = await open({ width, height, signedIn: false });
  const before = await visible(page);
  await page.fill("#token", "CODE");
  await page.click("#signin > button");
  await page.locator("#choose:not(.gone) #groups [data-group]").first().waitFor();
  await page.waitForTimeout(200);
  const after = await visible(page);
  const groups = await page.locator("#groups [data-group]").count();
  const jw = await text(page, '#groups [data-group="jehovahs-witnesses"]');
  const islam = await text(page, '#groups [data-group="islam"]');
  const way = await text(page, "#bottom");
  const offer = await text(page, "#voice-home"), across = await page.evaluate(() => document.documentElement.scrollWidth);
  await shot(page, `home-${width}x${height}`);
  check(/more human voices/.test(offer) && /Download$/.test(offer) && across <= width, `On ${name}, home offers the new voices, and nothing runs off the side`, { offer, across });
  // From 1024 pixels (ticket #350): each training row shows its stage line with its stage bar, and the pane beside
  // the list shows the next session and Continue training.
  const desk = width >= 1024;
  const bars = desk ? await page.evaluate(() => [...document.querySelectorAll("#groups [data-group]")].filter((r) => /Stage \d of 5/.test(r.innerText)).map((r) => r.querySelectorAll(".stages i").length)) : [];
  const pane = desk ? await text(page, "#pane") : "";
  const ok = before.join() === "signin-view" && after.join() === "choose" && groups === OURS && (desk
    ? /Stage 3 of 5 · The method/.test(jw) && /Stage 1 of 5 · Foundation/.test(islam) && bars.join() === "5,5"
      && /Next session/.test(pane) && /rescues drill again/.test(pane) && /Continue training/.test(pane)
    : /Active/.test(jw) && /The method · working on the rescues/.test(jw)
      && /Foundation · stopped part-way/.test(islam) && /Continue training/.test(way) && /rescues drill again/.test(way));
  check(ok, `On ${name} (${width} by ${height}): one screen at a time, and home shows each group's progress`, { before, after, groups, jw, islam, way, bars, pane: pane.slice(0, 300) });
  await page.close();
}

{
  const { page } = await open({ width: 390, height: 844 });
  await page.locator('#groups [data-group="jehovahs-witnesses"]').click();
  await page.locator("h1", { hasText: "Your path" }).waitFor();
  const path = await text(page, "#page");
  const tabs = await page.evaluate(() => document.activeElement?.tagName);
  await shot(page, "path-phone");
  check(/Stage 3 of 5 · The method/.test(path) && /The rescues\s+Hard · 0 of 2/.test(path) && /All 9 tactics/.test(path) && /Review: Matthew 26:26–28 · John 6:53/.test(path)
    && /Start voice session/.test(path) && tabs === "H1", "A group opens its path: stage, tactics, next session, and focus on its heading", { path, tabs });
  await page.locator("a", { hasText: "All 9 tactics" }).click();
  await page.locator("h1", { hasText: "Tactic board" }).waitFor();
  await page.locator('[data-filter="hard"]').click();
  const hard = await page.locator("#page .tactic").allInnerTexts();
  const pressed = await page.locator('[data-filter="hard"]').getAttribute("aria-pressed");
  await shot(page, "tactics-phone");
  check(hard.length === 1 && /The rescues/.test(hard[0]) && /2 of 5/.test(hard[0]) && pressed === "true" && /Missed 3 of 5 chances/.test(await text(page, "#page")),
    "The tactic board filters to the hard tactic, with its hits", { hard, pressed });
  await page.goBack();
  await page.locator("h1", { hasText: "Your path" }).waitFor();
  await page.locator("a", { hasText: "Milestones" }).click();
  await page.locator("h1", { hasText: "From trainee to trainer" }).waitFor();
  const stones = await text(page, "#page");
  await shot(page, "milestones-phone");
  check(/Member 1 · gentle\s+Passed/.test(stones) && /Member 2 · firmer\s+Up next/.test(stones) && /Started (3 Nov|Nov 3)/.test(stones) && /Everyone who is fully trained will be like his teacher/.test(stones),
    "The milestones show the members passed and the one up next", stones.slice(0, 300));
  await page.goto(BASE + "#path/islam");
  await page.locator("#start").waitFor();
  const islam = await text(page, "#page");
  await shot(page, "path-beginner-phone");
  check(/Pick up where you left off/.test(islam) && /How to carry yourself\s+Stopped part-way/.test(islam) && /Their error, from Scripture\s+Done/.test(islam),
    "A beginner stopped mid-lesson is offered to pick up where he left off", islam.slice(0, 400));
  await page.close();
}

{
  const { page, site } = await open({
    turns: [
      [["You're at a Witness's door on a Saturday morning. Here's Sarah. ", "<member>Good morning! Have you ever wondered why the world is so troubled?</member>"], { round: "started", drill: "rescues" }],
      [["Time out. Coach here. She has just rescued her claim; ask her why she thinks so. Back to Sarah."], {}],
    ],
  });
  await page.locator('#groups [data-group="jehovahs-witnesses"]').click();
  await page.locator("#start").click();
  await page.waitForFunction(() => document.getElementById("live-head").textContent === "Your turn: speak now", null, { timeout: 10_000 });
  const spoken = await page.evaluate(() => window.__spoken);
  await shot(page, "live-your-turn-wide");
  const sub = await text(page, "#live-sub"), title = await text(page, "#live-title"), chips = await text(page, "#chips");
  const announced = await page.waitForFunction(() => document.getElementById("announce").textContent).then(() => text(page, "#announce"));
  check(spoken.some((s) => /Have you ever wondered/.test(s)) && sub === "Sarah is listening" && title === "Rescues drill" && /Sarah · member/.test(chips) && announced === "Your turn: speak now",
    "The member speaks, then it is his turn; the round's title, her name and the announcement are right", { sub, title, chips, announced });
  const centre = await text(page, "#centre");
  await page.click("#centre");
  await page.waitForFunction(() => document.getElementById("live-eyebrow").textContent === "Time out" || window.__spoken.some((s) => /Back to Sarah/.test(s)), null, { timeout: 10_000 });
  check(centre === "Time out" && site.sent[1]?.text === "Time out.", "Time out sends “time out” as his turn", { centre, sent: site.sent[1] });
  await page.waitForFunction(() => document.getElementById("live-head").textContent === "Your turn: speak now", null, { timeout: 10_000 });
  await page.click("#progress-toggle");
  const expanded = await page.locator("#progress-toggle").getAttribute("aria-expanded");
  const panel = await text(page, "#panel-body");
  await shot(page, "live-panel-wide");
  await page.keyboard.press("Escape");
  const closed = await page.locator("#panel").isHidden();
  check(expanded === "true" && /Stage 3 of 5/i.test(panel) && /The rescues\s+Hard · 0 of 2/.test(panel) && closed && (await text(page, "#live-head")) === "Your turn: speak now",
    "The progress panel opens and closes without touching the session", { expanded, closed, panel: panel.slice(0, 200) });
  await page.click("#mute");
  const muted = [await text(page, "#live-head"), await page.locator("#mute").getAttribute("aria-label")];
  await page.click("#mute");
  const unmuted = [await text(page, "#live-head"), await page.locator("#mute").getAttribute("aria-label")];
  check(muted[0] === "Mic off: Sarah can't hear you" && muted[1] === "Unmute" && unmuted[0] === "Your turn: speak now" && unmuted[1] === "Mute",
    "Mute and Unmute switch their name and the headline together", { muted, unmuted });
  await page.close();
}

{
  const { page, site } = await open({
    turns: [[["Time out. Coach here. ", "That round ends here. Seven point seven out of ten; not a pass yet."], { round: "ended: goal met", drill: "rescues" }]],
  });
  await page.locator('#groups [data-group="jehovahs-witnesses"]').click();
  await page.locator("#start").click();
  await page.waitForFunction(() => document.getElementById("live-head").textContent === "Your turn: speak now", null, { timeout: 10_000 });
  const eyebrow = await text(page, "#live-eyebrow");
  await page.click("#end");
  await page.locator("h1", { hasText: "Your scores are on their way" }).waitFor({ timeout: 5000 });
  site.cards = cardsOf({ ...JW, last_round: ROUND });
  await page.locator("#pane h2", { hasText: "Not a pass yet" }).waitFor({ timeout: 8000 });
  const round = await text(page, "#pane");
  await shot(page, "round-wide");
  check(/^After the round$/i.test(eyebrow) && /7\.7/.test(round) && /Passes in a row: 0 of 2/.test(round) && /The rescues\s+1 of 3 chances/.test(round) && /Try instead:/.test(round),
    "End after a coached round: the scores on their way, then the round's screen", { eyebrow, round: round.slice(0, 300) });
  await page.locator("button", { hasText: "Same drill again" }).click();
  await page.waitForFunction(() => !document.getElementById("live").hidden, null, { timeout: 5000 });
  await page.waitForTimeout(300);
  check(site.sent.at(-1)?.again === true && site.sent.at(-1)?.resume === true, "Same drill again picks the session up with a new round", site.sent.at(-1));
  await page.close();
}

{
  const { page } = await open({ width: 390, height: 844, turns: [[["Let's begin with the lesson."], {}]] });
  await page.click("#bottom [data-act=continue]");
  await page.waitForFunction(() => document.getElementById("live-head").textContent === "Your turn: speak now", null, { timeout: 10_000 });
  await page.click("#end");
  await page.locator("#choose:not(.gone)").waitFor({ timeout: 5000 });
  check((await text(page, "#why-title")) === "You ended the training" && /tap Continue training/.test(await text(page, "#why-text")), "End with no round: home, with “You ended the training”", await text(page, "#why"));
  await page.close();
}
{
  const { page } = await open({ width: 390, height: 844, status: { ...STATUS, paused: true } });
  await page.locator("#why-title").waitFor();
  const banner = await text(page, "#why"), button = page.locator("#bottom button");
  await shot(page, "shut-phone");
  const locked = [await button.getAttribute("aria-disabled"), await button.innerText()];
  await page.locator('#groups [data-group="jehovahs-witnesses"]').click();
  const start = [await page.locator("#start").getAttribute("aria-disabled"), await text(page, "#start")];
  check(/Training is paused/.test(banner) && /Your progress is open meanwhile/.test(banner) && locked[0] === "true" && /training is paused/.test(locked[1]) && start[0] === "true",
    "Shut: progress stays open, and only the start buttons lock, saying why", { banner, locked, start });
  await page.close();
}

{
  const { page, site } = await open({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.setItem("sessions", JSON.stringify({ "jehovahs-witnesses": { id: "s1", at: Date.now() }, islam: { id: "s2", at: Date.now() } })));
  await page.locator('#groups [data-group="jehovahs-witnesses"]').click();
  await page.locator("h1", { hasText: "Your path" }).waitFor();
  const offered = await text(page, "#page .reset-link");
  await page.locator("#page .reset-link").click();
  await page.locator("h1", { hasText: "Reset your Jehovah's Witnesses progress?" }).waitFor();
  const asks = await text(page, "#page");
  const shut = await page.locator("#do-reset").getAttribute("aria-disabled");
  const order = await page.locator("#page .foot .btn").allInnerTexts();
  await shot(page, "reset-confirm-phone");
  await page.fill("#confirm-word", "rest");
  const wrong = [await text(page, "#confirm-status"), await page.locator("#do-reset").getAttribute("aria-disabled"), await page.locator("#confirm-word").getAttribute("aria-invalid")];
  // (Forced: the test's browser driver won't press a button marked disabled, though a finger can.)
  await page.click("#do-reset", { force: true });
  await page.waitForTimeout(150);
  check(/Reset this group's progress/.test(offered) && /will be erased/.test(asks) && /Your other groups will not change/.test(asks) && /This cannot be undone/.test(asks)
    && shut === "true" && order.join("|") === "Reset this group|Keep my progress" && /That doesn't match/.test(wrong[0]) && wrong[1] === "true" && wrong[2] === "true" && site.deleted.length === 0,
    "A group's path offers the reset; it asks for the word RESET, and a wrong word resets nothing", { offered, shut, order, wrong, deleted: site.deleted, asks: asks.slice(0, 300) });
  await page.locator("a", { hasText: "Keep my progress" }).click();
  await page.locator("h1", { hasText: "Your path" }).waitFor();
  const keptPath = await text(page, "#page");
  check(site.deleted.length === 0 && /Stage 3 of 5/.test(keptPath) && !/Progress reset/.test(keptPath), "Keep my progress goes back to the path and resets nothing", { deleted: site.deleted, keptPath: keptPath.slice(0, 200) });
  await page.locator("#page .reset-link").click();
  await page.locator("#confirm-word").waitFor();
  const emptied = await page.inputValue("#confirm-word");
  await page.fill("#confirm-word", " reset ");
  const right = [await text(page, "#confirm-status"), await page.locator("#do-reset").getAttribute("aria-disabled")];
  await shot(page, "reset-confirm-matched-phone");
  site.resetFails = true;
  await page.click("#do-reset");
  await page.locator("#confirm-status .wrong").waitFor();
  const failedSays = await text(page, "#confirm-status");
  check(emptied === "" && /Matches\. You can reset now\./.test(right[0]) && right[1] === "false" && /didn't go through/.test(failedSays) && site.deleted.length === 1
    && (await page.inputValue("#confirm-word")) === " reset " && (await page.evaluate(() => location.hash)) === "#reset/jehovahs-witnesses",
    "The word in any letter case opens Reset; a reset the site fails says so, and he can try again", { emptied, right, failedSays, deleted: site.deleted });
  site.resetFails = false;
  await page.click("#do-reset");
  await page.waitForFunction(() => /Progress reset/.test(document.getElementById("page").innerText), null, { timeout: 5000 });
  await page.waitForFunction(() => document.getElementById("announce").textContent);
  const after = await text(page, "#page");
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("sessions")));
  const where = await page.evaluate(() => location.hash);
  const announced = await text(page, "#announce");
  await shot(page, "reset-done-phone");
  check(site.deleted.join() === "jehovahs-witnesses,jehovahs-witnesses" && where === "#path/jehovahs-witnesses" && /Your path\s+Not started/.test(after) && /Your first session/.test(after)
    && /Start/.test(await text(page, "#start")) && !/Stage 3 of 5/.test(after) && !/Reset this group's progress/.test(after) && !kept["jehovahs-witnesses"] && kept.islam?.id === "s2" && /^Progress reset/.test(announced),
    "After the reset: the group's path, not started, with the notice; its kept session is dropped, the other group's kept", { deleted: site.deleted, where, kept, announced, after: after.slice(0, 300) });
  await page.goBack();
  await page.waitForTimeout(150);
  await page.goBack();
  await page.waitForTimeout(300);
  const back = [await page.evaluate(() => location.hash), await page.locator("#confirm-word").isVisible()];
  await page.goto(BASE + "#home");
  await page.locator('#choose:not(.gone) [data-group="jehovahs-witnesses"]').waitFor();
  const home = [await text(page, '#groups [data-group="jehovahs-witnesses"]'), await text(page, '#groups [data-group="islam"]')];
  await page.locator('#groups [data-group="jehovahs-witnesses"]').click();
  await page.locator("h1", { hasText: "Your path" }).waitFor();
  const later = await text(page, "#page");
  check(back[0] === "#path/jehovahs-witnesses" && back[1] === false && /Not started/.test(home[0]) && /Active/.test(home[1]) && !/Progress reset/.test(later) && site.deleted.length === 2,
    "Back never returns to the confirmation, home shows the group not started, and the notice is gone once he moves on", { back, home, later: later.slice(0, 200) });
  await page.close();
}

{
  const { page, site } = await open({ width: 390, height: 844 });
  await page.locator('#groups [data-group="jehovahs-witnesses"]').click();
  await page.locator("#page .reset-link").click();
  await page.locator("#confirm-word").waitFor();
  const backTo = (await text(page, "#page .back")).trim();
  const order = await page.locator("#page .foot .btn").allInnerTexts();
  await page.fill("#confirm-word", "RESET");
  await shot(page, "reset-confirm-enter-phone");
  await page.press("#confirm-word", "Enter");
  await page.locator("#page .banner", { hasText: "Progress reset" }).waitFor({ timeout: 5000 });
  const path = await text(page, "#page");
  await shot(page, "reset-done-enter-phone");
  await page.goto(BASE + "#home");
  await page.locator('#choose:not(.gone) [data-group="jehovahs-witnesses"]').waitFor();
  const groups = [await text(page, '#groups [data-group="jehovahs-witnesses"]'), await text(page, '#groups [data-group="islam"]')];
  check(backTo === "Your path" && order.join("|") === "Reset this group|Keep my progress" && site.deleted.join() === "jehovahs-witnesses" && /Progress reset/.test(path)
    && /Your path\s+Not started/.test(path) && /Your first session/i.test(path) && !/Reset this group's progress/.test(path) && /Not started/.test(groups[0]) && /Active/.test(groups[1]),
    "On a phone: Enter confirms, and the group's path shows it not started, with the notice", { backTo, order, deleted: site.deleted, groups, path: path.slice(0, 300) });
  await page.locator('#groups [data-group="islam"]').click();
  await page.locator("h1", { hasText: "Your path" }).waitFor();
  const islam = [await text(page, "#page"), await page.locator("#page .reset-link").getAttribute("href")];
  await page.goto(BASE + "#path/atheism");
  await page.waitForFunction(() => /Atheism/.test(document.querySelector("#page .head-row")?.textContent ?? ""));
  const none = await page.locator("#page .reset-link").count();
  await page.goto(BASE + "#reset/atheism");
  await page.waitForFunction(() => location.hash === "#path/atheism", null, { timeout: 5000 }).catch(() => {});
  const turnedAway = [await page.evaluate(() => location.hash), await page.locator("#confirm-word").isVisible()];
  check(!/Progress reset/.test(islam[0]) && islam[1] === "#reset/islam" && none === 0 && turnedAway[0] === "#path/atheism" && turnedAway[1] === false && site.deleted.length === 1,
    "Each group has its own reset, and a group never begun has none, even by its address", { islam: islam[1], none, turnedAway });
  await page.close();
}

// Blueprint 349, T3 (#352): practice on a desktop.
const PRACTICE_STATUS = { ...STATUS, sittings_left: { today: 2, month: 30 }, sittings_a_day: 2,
  practice_topics: { islam: [{ id: "bible-changed", name: "Was the Bible changed?" }] } };
// Starts a practice conversation from home's Practice side, as he would.
async function practice(width, height, turns) {
  const opened = await open({ width, height, status: PRACTICE_STATUS, turns });
  const { page } = opened;
  await page.locator('[data-side="practice"]:visible').click();
  await page.locator('#groups [data-group="islam"]').click();
  await page.locator('input[name="topic"][value="bible-changed"]').check();
  await page.locator("#start-practice").click();
  return opened;
}
// An element's box, and the smallest of its corner radii.
const box = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s), r = el.getBoundingClientRect(), cs = getComputedStyle(el);
  const radius = Math.min(...["borderTopLeftRadius", "borderTopRightRadius", "borderBottomLeftRadius", "borderBottomRightRadius"].map((k) => parseFloat(cs[k]) || 0));
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, radius };
}, sel);
const apart = (b, width, height) => b.left >= 16 && b.top >= 16 && width - b.right >= 16 && height - b.bottom >= 16 && b.radius >= 16;

// Blueprint 349, T1 (#350), C4: at 1280 by 800, home's side menu stands apart and rounded, its items are pills,
// every item and row can be pressed, and the menu, the list and the pane sit side by side.
{
  const { page } = await open();
  await page.locator("#pane:not([hidden]) #start").waitFor();
  const menu = await box(page, "#side"), list = await box(page, "#groups"), pane = await box(page, "#pane");
  const sizes = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((el) => ({ height: el.getBoundingClientRect().height, radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 })), sel);
  const items = await sizes("#side button"), rows = await sizes("#groups [data-group]");
  await shot(page, "home-desk-wide");
  check(apart(menu, 1280, 800) && items.length === 2 && items.every((i) => i.height >= 44 && i.radius >= i.height / 2) && rows.length === OURS && rows.every((r) => r.height >= 44)
    && menu.right <= list.left && list.right <= pane.left,
    "C4: at 1280 by 800, home's side menu stands apart from the edges, rounded; its items are pills; every item and row is at least 44 pixels high; menu, list and pane sit side by side",
    { menu, list, pane, items, rows });
  await page.close();
}

{
  const { page } = await practice(1280, 800, [[["You're at a market stall. Here's Yusuf. ", "<member>Your Bible was changed.</member>"], {}]]);
  await page.waitForFunction(() => document.getElementById("live-head").textContent === "Your turn: speak now", null, { timeout: 10_000 });
  const said = await text(page, "#conversation-panel");
  const panel = await box(page, "#conversation-panel"), controls = await box(page, "#live .controls");
  await shot(page, "practice-panel-wide");
  check(/This conversation/i.test(said) && /Yusuf/.test(said) && apart(panel, 1280, 800) && controls.right <= panel.left,
    "C17: at 1280 by 800, the conversation's side panel stands apart from the window's edges, rounded, and the controls stay clear of it", { said: said.slice(0, 200), panel, controls });
  await page.close();
}
{
  const { page } = await open({ turns: [[["You're at a Witness's door. Here's Sarah. ", "<member>Good morning!</member>"], { round: "started", drill: "rescues" }]] });
  await page.locator('#groups [data-group="jehovahs-witnesses"]').click();
  await page.locator("#start").click();
  await page.waitForFunction(() => document.getElementById("live-head").textContent === "Your turn: speak now", null, { timeout: 10_000 });
  if (await page.locator("#panel").isHidden()) await page.click("#progress-toggle");
  await page.locator("#panel-body h2").waitFor();
  const panel = await box(page, "#panel .sheet"), controls = await box(page, "#live .controls");
  await shot(page, "training-panel-wide");
  check(apart(panel, 1280, 800) && controls.right <= panel.left,
    "C17: at 1280 by 800, the training progress panel stands apart from the window's edges, rounded, and the controls stay clear of it", { panel, controls });
  await page.close();
}

const COACHED = [["<member>I must go to prayer. Peace be with you.</member> ", "Coach here. Your question, which Injil he meant, worked well."], {
  round: "ended: practice", in_round: false, sitting_closed: true, sittings_left: { today: 1, month: 29 },
  practice_end: { worked: "Which Injil do you mean?", try_saying: "Which Gospel did the Christians of Muhammad's day have?",
    next: { topic: "crucifixion", topic_name: "Was Jesus crucified?", member: "Academic" } },
}];
for (const [width, height] of [[1280, 800], [390, 844]]) {
  const { page } = await practice(width, height, [COACHED]);
  await page.locator("#coaching:not([hidden])").waitFor({ timeout: 10_000 });
  const voice = await box(page, "#coaching .coaching-voice");
  const trySaying = await box(page, "#coaching .coaching-list .coaching-item:nth-child(2)");
  const next = await box(page, '#coaching section[aria-labelledby="coaching-next-label"]');
  await shot(page, `coaching-${width}x${height}`);
  const ok = width >= 1024 ? next.left >= voice.right && Math.abs(next.top - voice.top) <= 1 : next.top >= trySaying.bottom;
  check(ok, width >= 1024
    ? "C18: at 1280 by 800, the coaching's next practice sits to the right of the voice card, its top level with it"
    : "C18: at 390 by 844, the coaching's next practice sits below Try saying", { voice, trySaying, next });
  await page.close();
}

// The practice page that can grow (version A of the practice page mock-ups), and the fault behind the uneven rows.
// Six sample groups are added to the page's own list, one with a long name, and one group has eighteen topics.
const SAMPLES = Array.from({ length: 6 }, (_, i) => [`sample-${i + 6}`, i === 1 ? "A sample group whose name runs long enough to wrap onto a second line" : `Sample group ${i + 6}`]);
const MANY = Array.from({ length: 18 }, (_, i) => ({ id: `t${i}`, name: i % 3 ? `Sample topic ${i + 1}` : `A sample topic ${i + 1} whose question runs long enough to wrap onto a second line on a phone` }));
const GROWN_TO = OURS + SAMPLES.length;
const GROWN = { ...PRACTICE_STATUS, practice_topics: { ...PRACTICE_STATUS.practice_topics, "sample-6": MANY, "sample-7": MANY.slice(0, 5) } };
async function grown(width, height, gpu) {
  const opened = await open({ width, height, status: GROWN, gpu });
  const { page } = opened;
  let added = false;
  const html = readFileSync(join(publicDir, "index.html"), "utf8").replace(/const GROUPS = \[(.*)\];/, (m, list) => { added = true; return `const GROUPS = [${list}, ${SAMPLES.map((s) => JSON.stringify(s)).join(", ")}];`; });
  if (!added) throw new Error("The page's group list was not found, so the sample groups could not be added.");
  await page.route(BASE, (route) => route.fulfill({ contentType: "text/html", body: html }));
  await page.reload();
  await page.locator('[data-side="practice"]:visible').click();
  await page.locator('#groups [data-group="sample-11"]').waitFor();
  return opened;
}
// Each row's parts: the name and its line set at one left edge, the line under the name, the chevron to their right,
// level with the row.
const laid = (page) => page.evaluate(() => [...document.querySelectorAll("#groups [data-group]")].map((r) => {
  const b = r.getBoundingClientRect(), n = r.querySelector(".name").getBoundingClientRect(), s = r.querySelector(".sub").getBoundingClientRect();
  const c = [...r.querySelectorAll("svg.icon")].pop().getBoundingClientRect();
  return { group: r.dataset.group, top: b.top, bottom: b.bottom, nameLeft: n.left, nameBottom: n.bottom, subLeft: s.left, subTop: s.top,
    textRight: Math.max(n.right, s.right), chevLeft: c.left, chevMid: (c.top + c.bottom) / 2 };
}));
const tidy = (rows) => rows.length > 0 && rows.every((r) => Math.abs(r.nameLeft - rows[0].nameLeft) <= 1 && Math.abs(r.subLeft - r.nameLeft) <= 1
  && r.subTop >= r.nameBottom - 1 && r.chevLeft >= r.textRight && r.chevMid > r.top && r.chevMid < r.bottom);
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth);
const inView = (b, height) => b.top >= 0 && b.bottom <= height;

{
  const { page } = await open();
  await page.locator("#pane:not([hidden]) #start").waitFor();
  const rows = await laid(page);
  await shot(page, "training-rows-wide");
  check(rows.length === OURS && tidy(rows), "At 1280 by 800, each Training row is one row: name and stage line on the left, the chevron on the right", rows);
  await page.close();
}

{
  const { page } = await grown(390, 844);
  const rows = await laid(page), width = await wide(page), find = await page.locator("#find-group").isVisible();
  await shot(page, "practice-grown-phone");
  check(rows.length === GROWN_TO && tidy(rows) && width <= 390 && find,
    `At 390 by 844, ${GROWN_TO} Practice groups make one tidy list with a Find a group box, and nothing runs off the side`, { rows: rows.length, tidy: tidy(rows), width, find });

  await page.fill("#find-group", "zzz");
  const none = await text(page, "#groups .empty");
  await page.locator('#groups [data-act="find-clear"]').click();
  const back = await page.locator("#groups [data-group]").count();
  await page.fill("#find-group", "group 9");
  const found = await page.locator("#groups [data-group]").evaluateAll((els) => els.map((e) => e.dataset.group));
  check(/No group matches “zzz”/.test(none) && back === GROWN_TO && found.join() === "sample-9",
    "Find a group filters the list, says when nothing matches, and Show all groups brings every group back", { none, back, found });
  await page.fill("#find-group", "");

  await page.locator('#groups [data-group="sample-6"]').click();
  await page.locator("#page h1").waitFor();
  const start = await box(page, "#start-practice");
  await page.locator('#page input[name="topic"][value="t17"]').check();
  const startAfter = await box(page, "#start-practice"), what = await text(page, "#practice-what"), pageWidth = await wide(page);
  await shot(page, "practice-group-page-phone");
  check(inView(start, 844) && inView(startAfter, 844) && what === "Sample group 6 · Sample topic 18" && pageWidth <= 390,
    "At 390 by 844, a group with eighteen topics opens its own page, with Start practice on screen before and after picking the last topic, naming it",
    { start, startAfter, what, pageWidth });

  await page.locator("#page .back").click();
  await page.locator("#choose:not(.gone) #groups").waitFor();
  const focused = await page.evaluate(() => document.activeElement?.dataset?.group);
  check(focused === "sample-6", "Back from a group's page returns to the list with that group's row focused", { focused });
  await page.close();
}

for (const [state, gpu] of [["with the new voices offered", true], ["with no offer", false]]) {
  const { page } = await grown(1280, 800, gpu);
  const offered = /more human voices/.test(await text(page, "#voice-home"));
  const rows = await laid(page), width = await wide(page);
  await page.locator('#groups [data-group="sample-11"]').click();
  await page.waitForFunction(() => document.querySelector("#pane h2")?.textContent === "Sample group 11");
  const pane = await box(page, "#pane"), start = await box(page, "#start-practice");
  await shot(page, `practice-grown-wide${gpu ? "-offered" : ""}`);
  check(offered === gpu && rows.length === GROWN_TO && tidy(rows) && width <= 1280 && pane.top >= 0 && inView(start, 800),
    `At 1280 by 800, ${state}, ${GROWN_TO} Practice groups make one tidy list, and picking the last keeps its pane and Start practice in view`,
    { offered, tidy: tidy(rows), width, pane, start });
  await page.locator('#groups [data-group="sample-6"]').click();
  await page.waitForFunction(() => document.querySelector("#pane h2")?.textContent === "Sample group 6");
  // The click scrolled down to its row, and the pane is to fit where home opens.
  await page.evaluate(() => scrollTo(0, 0));
  const many = await box(page, "#pane"), start6 = await box(page, "#start-practice");
  check(many.bottom <= 800 && inView(start6, 800), `At 1280 by 800, ${state}, a group with eighteen topics keeps its pane within the window, Start practice at its foot`, { many, start6 });
  await page.close();
}

// C3 (the new voice, #537): while it downloads. The site's files are stood in for by streams that this check feeds a
// given number of bytes at a time, and the voice's program by one that makes speech at once.
const hub = `(() => {
  const SIZES = { "model.q8.gguf.1": 25165824, "model.q8.gguf.2": 25165824, "model.q8.gguf.3": 14180704, "tokenizer.json": 277967, "config.json": 4634 };
  const hub = (window.__hub = { asked: [], aborted: 0, budget: 0, wake: () => {} });
  hub.give = (bytes) => { hub.budget += bytes; hub.wake(); };
  const real = window.fetch.bind(window);
  window.fetch = async (url, init = {}) => {
    if (!String(url).startsWith("/voice-files/")) return real(url, init);
    hub.asked.push(String(url));
    let left = SIZES[String(url).split("/").pop()] ?? 256136;
    let over = false;
    init.signal?.addEventListener("abort", () => { if (!left) return; over = true; hub.aborted++; hub.wake(); });
    return new Response(new ReadableStream({ async pull(c) {
      while (!over && !hub.budget) await new Promise((r) => (hub.wake = r));
      if (over) return c.error(new DOMException("aborted", "AbortError"));
      const n = Math.min(left, hub.budget, 4_000_000);
      hub.budget -= n;
      left -= n;
      c.enqueue(new Uint8Array(n));
      if (!left) c.close();
    } }));
  };
  const said = (window.__said = []);
  addEventListener("DOMContentLoaded", () => {
    const at = document.getElementById("announce");
    new MutationObserver(() => at.textContent && said.push(at.textContent)).observe(at, { childList: true });
  });
})();`;
const STAND_IN = "export class PhononTTS { static async load() { return { sampleRate: 24000, dispose() {}, synth: async () => new Float32Array(48000) }; } }";
for (const [name, side, box] of [["home", "train", "#voice-home"], ["the welcome screen", null, "#voice-welcome"]]) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript(fake(true));
  await page.addInitScript(hub);
  if (!side) await page.addInitScript(`localStorage.removeItem("home-side")`);
  const fetched = [];
  page.on("request", (r) => { if (/huggingface\.co|\/voice-files\/|\/voice\//.test(r.url())) fetched.push(r.url()); });
  await page.route(/cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.route("**/api/**", (route) => route.fulfill(json(200, new URL(route.request().url()).pathname === "/api/cards" ? cardsOf() : STATUS)));
  await page.route("**/voice/*/index.js", (route) => route.fulfill({ contentType: "text/javascript", body: STAND_IN }));
  await page.goto(BASE);
  const line = () => text(page, box);
  const until = (re) => page.waitForFunction(([sel, source]) => new RegExp(source).test(document.querySelector(sel).textContent), [box, re.source], { timeout: 5000 }).catch(() => {});
  const stored = () => page.evaluate(async () => ((await caches.has("phonon-tts-v1")) ? (await (await caches.open("phonon-tts-v1")).keys()).length : 0));

  await page.locator(`${box} [data-voice="get"]`).click();
  await page.evaluate(() => window.__hub.give(23_600_000));
  await until(/24 of 67/);
  const first = await line();
  const focused = await page.evaluate(() => document.activeElement?.textContent);
  await page.evaluate(() => window.__hub.give(16_000_000));
  await until(/40 of 67/);
  const second = await line();
  await shot(page, `voice-getting-${side ?? "welcome"}`);
  check(/Getting the new voices: 24 of 67 MB\. You can train meanwhile\./.test(first) && /Getting the new voices: 40 of 67 MB\./.test(second) && focused === "Stop",
    `C3: on ${name}, the line says how much has come, the number growing, beside a Stop button that has the focus`, { first, second, focused });

  await page.locator(`${box} [data-voice="stop"]`).click();
  const back = await line();
  await page.waitForTimeout(200);
  // By 40 MB the first of the model's parts has come, and the second is on its way.
  const after = { aborted: await page.evaluate(() => window.__hub.aborted), asked: await page.evaluate(() => window.__hub.asked.length), stored: await stored() };
  check(/more human voices/.test(back) && !/Getting/.test(back) && after.aborted === 1 && after.asked === 2 && after.stored === 0,
    `C3: on ${name}, Stop ends the download at once and brings the offer back`, { back, ...after });

  await page.locator(`${box} [data-voice="get"]`).click();
  await page.evaluate(() => window.__hub.give(23_600_000));
  await until(/24 of 67/);
  const afresh = await line();
  // Every count the line shows from here, the last among them.
  await page.locator(box).evaluate((el) => {
    window.__counts = [];
    new MutationObserver(() => {
      const count = el.querySelector("[data-voice-count]");
      if (count) window.__counts.push(Number(count.textContent));
    }).observe(el, { childList: true, subtree: true, characterData: true });
  });
  await page.evaluate(() => window.__hub.give(70_000_000));
  await page.waitForFunction((sel) => document.querySelector(sel).hidden, box, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  const gone = await page.locator(box).evaluate((el) => el.hidden);
  const said = await page.evaluate(() => window.__said);
  const kept = await stored();
  check(/24 of 67/.test(afresh) && gone && kept === 6 && said.join(" | ") === "Getting the new voices. | Download stopped. | Getting the new voices. | The new voices are on this device.",
    `C3: on ${name}, the line goes once every file is stored, and a screen reader heard how each download began and ended, not each number`, { afresh, gone, kept, said });

  const last = await page.evaluate(() => Math.max(0, ...window.__counts));
  check(last === 67, `C3: on ${name}, the count reaches the 67 MB it names as the last byte comes`, { last });

  fetched.length = 0;
  await page.reload();
  await page.waitForTimeout(800);
  const asked = await page.evaluate(() => window.__hub.asked);
  // The page starts loading the voice as it opens (C19), so it asks the site for the program, and no one for a file.
  const files = fetched.filter((url) => /huggingface\.co|voice-files/.test(url));
  check(asked.length === 0 && files.length === 0 && (await line()) === "",
    `C3: on ${name}, a later opening fetches nothing of the voice`, { asked, fetched });
  await context.close();
}

// A download that fails at once, as on the owner's phone (Dec 25, 2026), and a browser that won't store the files, whose
// page holds them itself: the line says which, with the browser's own words folded under it, and still fits a phone.
for (const [name, says, button, init] of [
  ["the files can't be had", /couldn't be downloaded/, "Try again", `const real = window.fetch.bind(window); window.fetch = async (url, init) => { if (String(url).startsWith("/voice-files/")) throw new TypeError("Failed to fetch"); return real(url, init); };`],
  ["the browser refuses storage", /work until you close this page/, null, `CacheStorage.prototype.open = async () => { throw new DOMException("The operation is insecure.", "SecurityError"); };`],
]) {
  const context = await browser.newContext({ viewport: { width: 320, height: 844 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript(fake(true));
  await page.addInitScript(init);
  await page.route(/cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.route("**/api/**", (route) => route.fulfill(json(200, new URL(route.request().url()).pathname === "/api/cards" ? cardsOf() : STATUS)));
  await page.route("**/voice-files/**", (route) => route.fulfill({ body: "voice bytes" }));
  await page.route("**/voice/*/index.js", (route) => route.fulfill({ contentType: "text/javascript", body: STAND_IN }));
  await page.goto(BASE);
  await page.locator('#voice-home [data-voice="get"]').click();
  await page.waitForFunction(() => document.querySelector("#voice-home details"), null, { timeout: 5000 }).catch(() => {});
  const line = await text(page, "#voice-home"), folded = !(await page.locator("#voice-home details").evaluate((el) => el.open));
  await page.locator("#voice-home summary").click();
  const summary = await box(page, "#voice-home summary"), width = await wide(page);
  await shot(page, `voice-failed-${button ? "download" : "storage"}`);
  const offers = await page.locator("#voice-home button").allTextContents();
  check(says.test(line) && offers.join() === (button ?? "") && folded && summary.bottom - summary.top >= 24 && width <= 320,
    `On a phone 320 wide, where ${name}, home says so, and what went wrong unfolds under it`, { line, offers, folded, summary, width });
  await context.close();
}

await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
