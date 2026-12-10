// The progress tracker's screens, checked in a real browser with a stand-in for the site: signing in,
// home with each group's progress, a group's path, the tactic board, the milestones, the live screen
// and its buttons, the progress panel, a round's scores after End, a site that is shut, and starting a
// group again (the reset). Home is also checked at four screen sizes: only one screen is ever shown.
//
// Free: no model or Worker is used. Run from site/rounds: node screens.mjs
// With SHOTS set to a folder, a screenshot of each screen checked is saved there, to look at.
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

// A voice that takes 30 ms a piece, a voice detector the test speaks into, and a stored sign-in.
const fake = (signedIn) => `(() => {
  ${signedIn ? 'localStorage.setItem("invite-code", "code");' : ""}
  window.__spoken = [];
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

// A page with a stand-in site. `turns` answers each turn in order; `cards` may change as the test goes.
async function open({ width = 1280, height = 800, signedIn = true, status = STATUS, turns = [], heard = [] } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
  page.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await page.addInitScript(fake(signedIn));
  await page.route(/cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ contentType: "text/css", body: "" }));
  const site = { cards: cardsOf(), sent: [], turns, heard, deleted: [], resetFails: false };
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/signin") return route.fulfill(json(200, { name: "Sam", owner: false }));
    if (url.pathname === "/api/status") return route.fulfill(json(200, status));
    if (url.pathname === "/api/cards") return route.fulfill(json(200, site.cards));
    // A reset: the site forgets the group, unless the test has it fail.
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

// 1. One screen at a time, at four sizes: sign in, then home.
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
  const wide = width >= 1024;
  const way = wide ? await text(page, "#detail #start") : await text(page, "#bottom");
  await shot(page, `home-${width}x${height}`);
  const ok = before.join() === "signin-view" && after.join() === "choose" && groups === 5 && /Active/.test(jw) && /The method · working on the rescues/.test(jw)
    && /Foundation · stopped part-way/.test(islam) && (wide ? /Start voice session/.test(way) : /Continue by voice/.test(way) && /rescues drill again/.test(way));
  check(ok, `On ${name} (${width} by ${height}): one screen at a time, and home shows each group's progress`, { before, after, groups, jw, islam, way });
  await page.close();
}

// 2. On a phone: a group opens its path; from there, the tactic board and the milestones.
{
  const { page } = await open({ width: 390, height: 844 });
  await page.locator('#groups [data-group="jehovahs-witnesses"]').click();
  await page.locator("h1", { hasText: "Your path" }).waitFor();
  const path = await text(page, "#page");
  const tabs = await page.evaluate(() => document.activeElement?.tagName);
  await shot(page, "path-phone");
  check(/Stage 3 of 5 · The method/.test(path) && /The rescues\s+Hard · 0 of 2/.test(path) && /All 8 tactics/.test(path) && /Review: Matthew 26:26–28 · John 6:53/.test(path)
    && /Start voice session/.test(path) && tabs === "H1", "A group opens its path: stage, tactics, next session, and focus on its heading", { path, tabs });
  await page.locator("a", { hasText: "All 8 tactics" }).click();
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
  // A beginner stopped mid-lesson picks up where he left off (M9).
  await page.goto(BASE + "#path/islam");
  await page.locator("#start").waitFor();
  const islam = await text(page, "#page");
  await shot(page, "path-beginner-phone");
  check(/Pick up where you left off/.test(islam) && /How to carry yourself\s+Stopped part-way/.test(islam) && /Their error, from Scripture\s+Done/.test(islam),
    "A beginner stopped mid-lesson is offered to pick up where he left off", islam.slice(0, 400));
  await page.close();
}

// 3. Live, on a wide screen: the member speaks, it is his turn, Time out sends "time out" as his
// turn, the coach steps in, Back to Sarah, the progress panel, and Mute.
{
  const { page, site } = await open({
    turns: [
      [["You're at a Witness's door on a Saturday morning. Here's Sarah. ", "<member>Good morning! Have you ever wondered why the world is so troubled?</member>"], { round: "started", drill: "rescues" }],
      [["Time out. Coach here. She has just rescued her claim; ask her why she thinks so. Back to Sarah."], {}],
    ],
  });
  await page.locator("#detail #start").click();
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
  // The progress panel opens beside the voice and closes with Escape, leaving the session as it was.
  await page.click("#progress-toggle");
  const expanded = await page.locator("#progress-toggle").getAttribute("aria-expanded");
  const panel = await text(page, "#panel-body");
  await shot(page, "live-panel-wide");
  await page.keyboard.press("Escape");
  const closed = await page.locator("#panel").isHidden();
  check(expanded === "true" && /Stage 3 of 5/i.test(panel) && /The rescues\s+Hard · 0 of 2/.test(panel) && closed && (await text(page, "#live-head")) === "Your turn: speak now",
    "The progress panel opens and closes without touching the session", { expanded, closed, panel: panel.slice(0, 200) });
  // Mute: the microphone stops, the headline says so, and Unmute brings his turn back.
  await page.click("#mute");
  const muted = [await text(page, "#live-head"), await page.locator("#mute").getAttribute("aria-label")];
  await page.click("#mute");
  const unmuted = [await text(page, "#live-head"), await page.locator("#mute").getAttribute("aria-label")];
  check(muted[0] === "Mic off: Sarah can't hear you" && muted[1] === "Unmute" && unmuted[0] === "Your turn: speak now" && unmuted[1] === "Mute",
    "Mute and Unmute switch their name and the headline together", { muted, unmuted });
  await page.close();
}

// 4. After a round the coach coached in this sitting, End shows the scores once they are saved.
{
  const { page, site } = await open({
    turns: [[["Time out. Coach here. ", "That round ends here. Seven point seven out of ten; not a pass yet."], { round: "ended: goal met", drill: "rescues" }]],
  });
  await page.locator("#detail #start").click();
  await page.waitForFunction(() => document.getElementById("live-head").textContent === "Your turn: speak now", null, { timeout: 10_000 });
  const eyebrow = await text(page, "#live-eyebrow");
  await page.click("#end");
  await page.locator("h1", { hasText: "Your scores are on their way" }).waitFor({ timeout: 5000 });
  site.cards = cardsOf({ ...JW, last_round: ROUND });
  await page.locator("h1", { hasText: "Not a pass yet" }).waitFor({ timeout: 8000 });
  const round = await text(page, "#page");
  await shot(page, "round-wide");
  check(/^After the round$/i.test(eyebrow) && /7\.7/.test(round) && /Passes in a row: 0 of 2/.test(round) && /The rescues\s+1 of 3 chances/.test(round) && /Try instead:/.test(round),
    "End after a coached round: the scores on their way, then the round's screen", { eyebrow, round: round.slice(0, 300) });
  await page.locator("button", { hasText: "Same drill again" }).click();
  await page.waitForFunction(() => !document.getElementById("live").hidden, null, { timeout: 5000 });
  await page.waitForTimeout(300);
  check(site.sent.at(-1)?.again === true && site.sent.at(-1)?.resume === true, "Same drill again picks the session up with a new round", site.sent.at(-1));
  await page.close();
}

// 5. End with no round coached: home, with "You ended the training". 6. A site that is shut.
{
  const { page } = await open({ width: 390, height: 844, turns: [[["Let's begin with the lesson."], {}]] });
  await page.click("#bottom [data-act=continue]");
  await page.waitForFunction(() => document.getElementById("live-head").textContent === "Your turn: speak now", null, { timeout: 10_000 });
  await page.click("#end");
  await page.locator("#choose:not(.gone)").waitFor({ timeout: 5000 });
  check((await text(page, "#why-title")) === "You ended the training" && /tap Continue by voice/.test(await text(page, "#why-text")), "End with no round: home, with “You ended the training”", await text(page, "#why"));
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

// 7. Starting a group again, on a phone: the link under its path, the word typed to confirm, and the
// path afterwards.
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
  // A wrong word is called wrong, and Reset stays shut, even when it is pressed.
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
  // The word in any letter case opens Reset. A reset the site fails is said to have failed, and nothing is lost.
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
  // Back never returns to a reset already done, and the notice lasts only until he moves on.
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

// 8. Starting a group again, on a wide screen: the link beside the group, Enter to confirm, and the
// group not started beside the list.
{
  const { page, site } = await open();
  await page.locator("#detail .reset-link").click();
  await page.locator("#confirm-word").waitFor();
  const backTo = (await text(page, "#page .back")).trim();
  const order = await page.locator("#page .foot .btn").allInnerTexts();
  await page.fill("#confirm-word", "RESET");
  await shot(page, "reset-confirm-wide");
  await page.press("#confirm-word", "Enter");
  await page.locator("#choose:not(.gone) #detail .banner").waitFor({ timeout: 5000 });
  const detail = await text(page, "#detail");
  const groups = [await text(page, '#groups [data-group="jehovahs-witnesses"]'), await text(page, '#groups [data-group="islam"]')];
  await shot(page, "reset-done-wide");
  check(backTo === "Boot camp" && order.join("|") === "Keep my progress|Reset this group" && site.deleted.join() === "jehovahs-witnesses" && /Progress reset/.test(detail)
    && /Not started\s+Jehovah's Witnesses/.test(detail) && /Your first session/i.test(detail) && !/Reset this group's progress/.test(detail) && /Not started/.test(groups[0]) && /Active/.test(groups[1]),
    "On a wide screen: Enter confirms, and the group is shown not started beside the list, with the notice", { backTo, order, deleted: site.deleted, groups, detail: detail.slice(0, 300) });
  // Another group has its own reset and no notice; one never begun has nothing to reset.
  await page.locator('#groups [data-group="islam"]').click();
  await page.waitForFunction(() => /Islam/.test(document.querySelector("#detail h2")?.textContent ?? ""));
  const islam = [await text(page, "#detail"), await page.locator("#detail .reset-link").getAttribute("href")];
  await page.locator('#groups [data-group="atheism"]').click();
  await page.waitForFunction(() => /Atheism/.test(document.querySelector("#detail h2")?.textContent ?? ""));
  const none = await page.locator("#detail .reset-link").count();
  await page.goto(BASE + "#reset/atheism");
  await page.waitForFunction(() => location.hash === "#path/atheism", null, { timeout: 5000 }).catch(() => {});
  const turnedAway = [await page.evaluate(() => location.hash), await page.locator("#confirm-word").isVisible()];
  check(!/Progress reset/.test(islam[0]) && islam[1] === "#reset/islam" && none === 0 && turnedAway[0] === "#path/atheism" && turnedAway[1] === false && site.deleted.length === 1,
    "Each group has its own reset, and a group never begun has none, even by its address", { islam: islam[1], none, turnedAway });
  await page.close();
}

await browser.close();
server.close();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
