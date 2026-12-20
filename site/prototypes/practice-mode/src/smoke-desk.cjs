// Loads desk.html in jsdom for each version and screen, clicks through the flow, and checks what shows.
const { JSDOM } = require(process.env.JSDOM || "jsdom");
const fs = require("fs");
const html = fs.readFileSync(process.argv[2], "utf8").replace(/<link[^>]*fonts[^>]*>/, "");
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } };
function open(qs) {
  const dom = new JSDOM(html, { url: "https://x.test/desk.html" + qs, runScripts: "dangerously", pretendToBeVisual: true });
  const errs = []; dom.window.addEventListener("error", (e) => errs.push(e.message));
  return { w: dom.window, d: dom.window.document, errs, click(sel) { const el = dom.window.document.querySelector(sel); if (!el) throw new Error("no " + sel + " in " + qs); el.click(); } };
}
for (const v of ["rail", "tabs", "both"]) {
  // Welcome on a first visit, then a choice leads home.
  let p = open(`?v=${v}`);
  ok(p.d.querySelector("h1").textContent === "Welcome", v + " first visit shows welcome");
  ok(p.d.querySelectorAll(".wc-card").length === 2, v + " two cards");
  p.click('[data-choose="practice"]');
  const app = () => p.d.getElementById("app").innerHTML;
  ok(/Choose a group to practice|Start practice/.test(app()), v + " practice home");
  if (v === "tabs") { p.click('[data-open="islam"]'); ok(/Start practice/.test(app()), "tabs open row"); }
  if (v !== "both") { p.click('[data-nav="train"]'); ok(/Continue training/.test(app()), v + " training side"); p.click('[data-nav="practice"]'); }
  if (v === "rail") {
    p.click('[data-sel="atheism"]'); ok(/Logic and reason/.test(app()), "rail selects atheism topics");
    p.click('[data-nav="train"]'); p.click('[data-sel="islam"]');
    ok(/Your path/.test(app()) && /class="path"/.test(app()) && /Milestones/.test(app()), "rail training pane shows the path");
    ok(p.d.querySelectorAll(".dk-row .stages").length === 5, "stage bar on every training row");
    p.click('[data-pane="milestones"]'); ok(/From trainee to trainer/.test(app()) && /Street ready/.test(app()), "milestones in pane");
    p.click('[data-pane="path"]'); p.click('[data-pane="tactics"]'); ok(/Tactic board/.test(app()) && /Hard right now/.test(app()), "tactic board in pane");
    p.click('[data-filter="cleared"]'); ok(!/Steamroller/.test(p.d.querySelector(".dk-detail ul").textContent), "filter cleared");
    p.click('[data-sel="atheism"]'); ok(/Your path/.test(app()), "new group resets pane");
    p.click('[data-nav="practice"]'); p.click('[data-sel="islam"]');
  }
  if (v === "both") { const r = p.d.querySelector('input[name="dgroup"][value="atheism"]'); r.checked = true; r.dispatchEvent(new p.w.Event("change", { bubbles: true })); ok(/Logic and reason/.test(app()), "both picks atheism"); }
  if (v === "tabs") p.click('[data-open="islam"]');
  // Start a practice: live screen, time out, coaching, start next.
  p.click('[data-start="practice"]');
  ok(p.d.getElementById("live") && /is speaking/.test(app()), v + " live after start");
  ok(/1 of 2 sittings left/.test(app()), v + " sitting counted");
  p.click("#centre"); ok(/Back to Karim/.test(app()), v + " time out");
  p.click('[aria-label="End"]'); ok(/Coaching/.test(app()), v + " coaching");
  p.click("[data-speak]"); ok(/Replay/.test(app()), v + " stop -> replay");
  p.click("[data-next]"); ok(/0 of 2 sittings left/.test(app()), v + " second sitting");
  p.click('[aria-label="End"]'); ok(/Opens at 12:00 AM/.test(app()), v + " coaching locked when used");
  p.click('.back[data-screen="home"]'); ok(/sittings are used/i.test(app()), v + " home shows used banner");
  ok(!p.d.querySelector('[data-start]'), v + " no live start buttons when used");
  ok(p.errs.length === 0, v + " no script errors " + p.errs.join(";"));
  // Every static frame the overview page uses renders without error.
  for (const s of ["training&group=atheism", "home&tab=train&sel=islam&pane=milestones", "home&tab=train&sel=islam&pane=tactics", "first", "home&tab=train", "home&tab=practice", "home&left=0&tab=practice", "group&sel=atheism", "live", "live&turns=15", "timeout", "coaching"]) {
    const f = open(`?v=${v}&screen=${s}`);
    ok(f.errs.length === 0 && f.d.getElementById("app").innerHTML.length > 200, `${v} ${s} renders`);
    ok(!f.d.querySelector(".dk-demo"), `${v} ${s} has no demo strip`);
  }
}
console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
