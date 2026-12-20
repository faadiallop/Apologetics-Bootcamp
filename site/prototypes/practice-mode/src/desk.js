// Desktop (1024 pixels and wider): three versions of home, and the screens they share.
// ?v=rail (a side rail, the list beside the chosen group), ?v=tabs (tabs at the top, one column),
// ?v=both (training and practice side by side). ?screen=first|home|group|live|timeout|coaching, &tab=, &left=, &sel=.
const q = new URLSearchParams(location.search);
const V = q.get("v") || "rail";
const KEY = "desk-side-" + V;
let saved = null;
try { saved = localStorage.getItem(KEY); } catch {}
state.screen = q.get("screen") || (saved ? "home" : "first");
state.tab = q.get("tab") || saved || "practice";
state.sel = q.get("sel") || "islam";
state.open = q.get("open") || "";
state.turns = Number(q.get("turns") ?? 4);
state.speaking = true;
const remember = (s) => { try { localStorage.setItem(KEY, s); } catch {} };
const MEMBER = "Karim";
const STAGES = ["Foundation", "Know them", "The method", "Their answers", "Turn to Christ"];
const STAGE_AT = { "islam": 5, "atheism": 1 };
const topicText = () => state.topic === "any" ? "Any topic" : state.topic;

start = function (kind, g, topic) {
  if (state.left <= 0) return;
  state.left -= 1; state.month -= 1; state.group = g; state.topic = topic; state.kind = kind; state.turns = 4; state.speaking = true;
  state.screen = kind === "practice" ? "live" : "training"; render();
};
document.addEventListener("click", (e) => {
  const c = e.target.closest("[data-choose]"); if (c) { state.tab = c.dataset.choose; remember(state.tab); state.screen = "home"; state.focusSide = state.tab; render(); return; }
  const t = e.target.closest("[data-nav]"); if (t) { state.tab = t.dataset.nav; remember(state.tab); state.open = ""; state.screen = "home"; state.topic = "any"; render(); return; }
  const s = e.target.closest("[data-sel]"); if (s) { e.preventDefault(); state.sel = s.dataset.sel; state.topic = "any"; render(); return; }
  const o = e.target.closest("[data-open]"); if (o) { e.preventDefault(); state.open = state.open === o.dataset.open ? "" : o.dataset.open; state.topic = "any"; render(); return; }
  const gp = e.target.closest("[data-group-page]"); if (gp) { e.preventDefault(); state.sel = gp.dataset.groupPage; state.screen = "group"; render(); return; }
  const sp = e.target.closest("[data-speak]"); if (sp) { state.speaking = !state.speaking; render(); return; }
  const nx = e.target.closest("[data-next]"); if (nx) { start("practice", "islam", "Was Jesus crucified?"); return; }
  const go = e.target.closest("[data-screen]"); if (go) { e.preventDefault(); state.screen = go.dataset.screen; if (go.dataset.turns) state.turns = Number(go.dataset.turns); if (go.dataset.tab) { state.tab = go.dataset.tab; remember(state.tab); } render(); }
}, true);
document.addEventListener("change", (e) => { if (e.target.name === "dgroup") { state.sel = e.target.value; state.topic = "any"; render(); } });

// Pieces shared by the three versions.
const lockedOr = (kind, g, label, cls) => state.left > 0
  ? `<button class="btn ${cls}" type="button" data-start="${kind}" data-group="${g}">${icon("mic")}<span>${label}</span></button>`
  : `<button class="btn" type="button" aria-disabled="true">${icon("lock")}<span>${label} · Opens at 12:00 AM</span></button>`;
const rowSub = (g, tab) => tab === "practice" ? `${TOPICS[g].length} topics` : (TRAINING[g] ? esc(TRAINING[g].line.split(" · ")[0]) : "Not started");
const nextUp = (cls = "") => `<div class="ink-card stack ${cls}"><p class="small"><span class="eyebrow" style="display:block;margin-bottom:2px">Next up · Islam</span>${esc(TRAINING.islam.next)}</p><div>${lockedOr("training", "islam", "Continue training", "inverse")}</div></div>`;
const topicList = (g) => `<fieldset class="list-picks"><legend class="eyebrow" style="margin-bottom:8px">What should the member raise?</legend>
  ${["any", ...TOPICS[g]].map((t) => `<label><input type="radio" name="topic" value="${esc(t)}" ${state.topic === t ? "checked" : ""}><span>${t === "any" ? "Any topic (surprise me)" : esc(t)}</span></label>`).join("")}</fieldset>`;
const path = (g) => {
  const at = STAGE_AT[g] ?? -1;
  return `<ol class="dk-path">${STAGES.map((n, i) => {
    const st = at < 0 ? "later" : i < at ? "done" : i === at ? "now" : "later";
    const mark = st === "done" ? icon("check", "s16") : "";
    const right = st === "done" ? "Passed" : st === "now" ? '<span class="chip current">In progress</span>' : "";
    return `<li class="${st}"><span class="dk-node" aria-hidden="true">${mark}</span><span class="dk-stage">${i + 1}. ${n}</span><span class="dk-right">${right}</span></li>`;
  }).join("")}${at === 5 ? `<li class="now"><span class="dk-node" aria-hidden="true">${icon("check", "s16")}</span><span class="dk-stage">Street ready</span><span class="dk-right"><span class="chip current">Full conversations</span></span></li>` : ""}</ol>`;
};
const practiceDetail = (g) => `<div class="dk-detail" aria-labelledby="dh">
  <div><p class="eyebrow">Practice</p><h2 id="dh" class="dk-h2">${NAME[g]}</h2><p class="small muted-ink" style="margin-top:6px">A member of this group talks with you about one topic. Short coaching at the end.</p></div>
  ${topicList(g)}
  <div class="dk-actions">${lockedOr("practice", g, "Start practice", "primary")}<span class="caption muted-ink">Nothing here counts toward your training.</span></div></div>`;
const trainingDetail = (g) => {
  const t = TRAINING[g];
  return `<div class="dk-detail" aria-labelledby="dh">
  <div><p class="eyebrow">Training</p><h2 id="dh" class="dk-h2">${NAME[g]}</h2><p class="small muted-ink" style="margin-top:6px">${t ? esc(t.line) : "Not started. The coach asks where you start, then teaches from there."}</p></div>
  ${t ? `<div class="ink-card stack"><p class="small"><span class="eyebrow" style="display:block;margin-bottom:2px">Next up</span>${esc(t.next)}</p><div>${lockedOr("training", g, "Continue training", "inverse")}</div></div>` : `<div>${lockedOr("training", g, "Start training", "primary")}</div>`}
  <section aria-labelledby="ph"><h3 id="ph" class="eyebrow" style="margin-bottom:10px">The five stages</h3>${path(g)}</section></div>`;
};
const used = () => state.left <= 0 ? shutCard() : "";
const brand = `<span class="eyebrow">Apologetics Boot Camp</span>`;
const sitLine = () => `<span class="mono">${sittingsText()}</span>`;
const demo = () => q.get("screen") ? "" : `<nav class="dk-demo" aria-label="Try the flow"><span>Try:</span>${[["first", "Welcome"], ["home", "Home"], ["live", "Conversation"], ["coaching", "Coaching"]].map(([s, l]) => `<button type="button" data-screen="${s}">${l}</button>`).join("")}<button type="button" data-used="1">${state.left > 0 ? "Use up sittings" : "Reset sittings"}</button></nav>`;
document.addEventListener("click", (e) => { const u = e.target.closest("[data-used]"); if (u) { state.left = state.left > 0 ? 0 : 2; render(); } }, true);

// Version A: a side rail; the group list beside the chosen group.
function homeRail() {
  const tab = state.tab;
  return `<div class="dk-shell">
  <nav class="dk-rail" aria-label="Sections">
    <div class="brand">${brand}</div>
    <div class="dk-nav">${[["train", "Training", "chart"], ["practice", "Practice", "mic"]].map(([id, n, ic]) => `<button type="button" data-nav="${id}" ${tab === id ? 'aria-current="page"' : ""}>${icon(ic)}${n}</button>`).join("")}</div>
    <div class="foot"><p class="eyebrow">Today</p><p class="small">${state.left > 0 ? `${state.left} of 2 sittings left` : "Sittings used · open at 12:00 AM"}</p><p class="caption muted-ink">${state.month} left this month</p></div>
  </nav>
  <main class="dk-main">
    <div class="dk-headrow"><div><p class="mono">Saturday, 19 December</p><h1 class="dk-h1">${tab === "train" ? "Choose a group to train" : "Choose a group to practice"}</h1></div></div>
    ${used()}
    ${tab === "train" ? `<div class="dk-wide">${nextUp()}</div>` : ""}
    <div class="dk-ld">
      <ul class="dk-list" aria-label="Groups">${GROUPS.map(([id, n]) => `<li><button type="button" class="dk-row" data-sel="${id}" ${state.sel === id ? 'aria-current="true"' : ""}><span><span class="name">${n}</span><span class="sub">${rowSub(id, tab)}</span></span>${icon("next", "s16")}</button></li>`).join("")}</ul>
      ${tab === "train" ? trainingDetail(state.sel) : practiceDetail(state.sel)}
    </div>
  </main></div>`;
}

// Version B: tabs at the top; the phone's one column, a little wider.
function homeTabs() {
  const tab = state.tab;
  const row = (id, n) => {
    const t = TRAINING[id];
    const open = state.open === id;
    const body = open ? (tab === "practice"
      ? `<div class="card-pad stack" style="padding-top:0">${topicList(id)}<div>${lockedOr("practice", id, "Start practice", "primary")}</div></div>`
      : `<div class="card-pad stack" style="padding-top:0"><p class="small">${t ? "Next: " + esc(t.next) : "The coach asks where you start, then teaches from there."}</p><div>${lockedOr("training", id, t ? "Continue training" : "Start training", "primary")}</div></div>`) : "";
    return `<li><div class="surface" style="border-radius:16px"><button type="button" class="dk-row flat" data-open="${id}" aria-expanded="${open}"><span><span class="name">${n}</span></span><span class="state">${rowSub(id, tab)}${icon(open ? "back" : "next", "s16")}</span></button>${body}</div></li>`;
  };
  return `<header class="dk-top dk-top-white">${brand}
    <nav class="dk-tabs" aria-label="Sections">${[["train", "Training", "chart"], ["practice", "Practice", "mic"]].map(([id, n, ic]) => `<button type="button" data-nav="${id}" ${tab === id ? 'aria-current="page"' : ""}>${icon(ic)}${n}</button>`).join("")}</nav>
    ${sitLine()}</header>
  <main class="dk-col">
    <div><p class="mono">Saturday, 19 December</p><h1 class="dk-h1">${tab === "train" ? "Choose a group to train" : "Choose a group to practice"}</h1></div>
    ${used()}
    ${tab === "practice" ? `<p class="small muted-ink">Choose a group to pick a topic and start. Nothing here counts toward your training.</p>` : nextUp()}
    <ul class="dk-list">${GROUPS.map(([id, n]) => row(id, n)).join("")}</ul>
  </main>`;
}

// Version C: training and practice side by side; no switch.
function homeBoth() {
  const g = state.sel;
  return `<header class="dk-top">${brand}${sitLine()}</header>
  <main class="dk-both">
    <div><p class="mono">Saturday, 19 December</p><h1 class="dk-h1">Boot camp</h1></div>
    ${used()}
    <div class="dk-two">
      <section class="dk-detail" aria-labelledby="th" ${state.focusSide === "train" ? 'data-focus="1"' : ""}>
        <div><h2 id="th" class="dk-h2" tabindex="-1">Training</h2><p class="small muted-ink" style="margin-top:6px">Learn the method step by step, then practice each step.</p></div>
        ${nextUp()}
        <ul class="dk-list" aria-label="Training groups">${GROUPS.map(([id, n]) => `<li><a href="#" class="dk-row" data-group-page="${id}"><span><span class="name">${n}</span><span class="sub">${rowSub(id, "train")}</span></span>${icon("next", "s16")}</a></li>`).join("")}</ul>
      </section>
      <section class="dk-detail" aria-labelledby="pr" ${state.focusSide === "practice" ? 'data-focus="1"' : ""}>
        <div><h2 id="pr" class="dk-h2" tabindex="-1">Practice</h2><p class="small muted-ink" style="margin-top:6px">Talk with a member of a group about one topic. Short coaching at the end; nothing counts toward training.</p></div>
        <fieldset class="picks"><legend>Group</legend>${GROUPS.map(([id, n]) => `<label><input type="radio" name="dgroup" value="${id}" ${g === id ? "checked" : ""}><span>${n}</span></label>`).join("")}</fieldset>
        ${topicList(g)}
        <div>${lockedOr("practice", g, "Start practice", "primary")}</div>
      </section>
    </div>
  </main>`;
}

// A training group's own page (version C opens it from home; A shows it beside the list).
function groupPage() {
  return `<header class="dk-top">${brand}${sitLine()}</header>
  <main class="dk-col"><a href="#" class="back" data-screen="home">${icon("back")}Home</a>${trainingDetail(state.sel)}</main>`;
}

function welcome() {
  const how = { rail: "Switch any time from the menu on the left.", tabs: "Switch any time from the tabs at the top.", both: "Both stay on your home screen." }[V];
  return `<main class="dk-welcome"><p class="eyebrow">Apologetics Boot Camp</p><h1 class="dk-h1" style="font-size:40px">Welcome</h1>
    <p class="wc-lead">Get ready to talk about Christ with people who believe differently. How would you like to start?</p>
    <div class="wc-cards" role="group" aria-label="How to start">
      <button type="button" data-choose="train" class="wc-card"><span class="wc-icon" aria-hidden="true">${icon("chart", "s22")}</span><span class="wc-text"><b>Learn the method</b><span>Step-by-step lessons from the coach, then practice.</span></span>${icon("next", "s18")}</button>
      <button type="button" data-choose="practice" class="wc-card"><span class="wc-icon" aria-hidden="true">${icon("mic", "s22")}</span><span class="wc-text"><b>Just practice</b><span>Conversations with a member, then quick coaching.</span></span>${icon("next", "s18")}</button>
    </div>
    <p class="caption muted-ink">You get two sittings a day to use any way you like: two stretches of training, two practice conversations, or one of each. ${how}</p></main>`;
}

// The conversation, as the site's live screen with its desktop side panel; here the panel holds the conversation's facts.
function live(st, head, sub, extra = "") {
  const left = 20 - state.turns;
  return `<div id="live" data-state="${st}">
  <header class="live-top"><div style="display:flex;flex-direction:column;gap:2px"><span class="eyebrow">Practice · ${esc(NAME[state.group])}</span><span class="title">${esc(topicText())}</span></div><span class="mono">${state.left} of 2 sittings left today</span></header>
  <div class="live-body"><div class="voice-col"><div class="stage-area">
    <div class="orb-wrap" aria-hidden="true"><span class="ring r1"></span><span class="ring r2"></span><span class="ring r3"></span><div class="orb"><i></i><i></i><i></i><i></i><i></i></div></div>
    <div style="display:flex;flex-direction:column;gap:6px;align-items:center;padding:0 8px"><p id="live-head">${head}</p><p id="live-sub">${sub}</p></div>${extra}
    ${left <= 5 ? `<p class="chip low">${left} turns left in this conversation</p>` : ""}</div>
    <div class="controls"><div class="control"><button class="round-btn" type="button" aria-label="Mute">${icon("mic", "s22")}</button><span aria-hidden="true">Mute</span></div>
      <div class="control"><button id="centre" type="button" data-screen="timeout">Time out</button><span aria-hidden="true">Or say “time out”</span></div>
      <div class="control"><button class="round-btn" type="button" aria-label="End" data-screen="coaching">${icon("x", "s22")}</button><span aria-hidden="true">End</span></div></div></div>
    <aside class="dk-panel" aria-labelledby="cp"><h2 id="cp" class="eyebrow">This conversation</h2>
      <dl><div><dt>Member</dt><dd>${MEMBER}, a street apologist</dd></div><div><dt>Group</dt><dd>${esc(NAME[state.group])}</dd></div><div><dt>Topic</dt><dd>${esc(topicText())}</dd></div><div><dt>Turns left</dt><dd>${left} of 20</dd></div></dl>
      <p class="small">Stuck? Say “time out” or press Time out for one hint from the coach.</p>
      <p class="caption muted-ink">Nothing here counts toward your training.</p></aside>
  </div></div>`;
}

function coaching() {
  const nextBtn = state.left > 0
    ? `<button class="btn primary wide" type="button" data-next="1">${icon("mic")}<span>Start this practice</span></button>`
    : `<button class="btn wide" type="button" aria-disabled="true">${icon("lock")}<span>Start this practice · Opens at 12:00 AM</span></button>`;
  return `<header class="dk-top">${brand}${sitLine()}</header>
  <main class="dk-coach">
    <a href="#" class="back" data-screen="home">${icon("back")}Home</a>
    <div><p class="eyebrow">Practice · ${esc(NAME[state.group || "islam"])}</p><h2 class="dk-h1" style="margin-top:4px">Coaching</h2></div>
    <div class="dk-coach-grid">
      <div class="stack" style="gap:24px">
        <div class="ink-card cz-voice"><span class="cz-orb ${state.speaking ? "" : "idle"}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
          <div role="status"><b>${state.speaking ? "Coach is speaking" : "Coaching finished"}</b><small>${state.speaking ? "About a minute" : "Press Replay to hear it again"}</small></div>
          <button class="cz-replay" type="button" data-speak="1">${icon(state.speaking ? "x" : "reset", "s16")}${state.speaking ? "Stop" : "Replay"}</button></div>
        <ul class="cz-list"><li><span>What worked</span><q>Changed when?</q></li><li><span>Try saying</span><q>Which Gospel did the Christians of Muhammad's day have?</q></li></ul>
      </div>
      <div class="stack" style="gap:16px">
        <section class="surface card-pad cz-next" aria-labelledby="nx"><span id="nx" class="eyebrow">Next practice</span><p>Was Jesus crucified? With a scholarly member.</p>${nextBtn}</section>
        <button type="button" class="link" style="align-self:center" data-screen="home" data-tab="train">See the training</button>
      </div>
    </div></main>`;
}

function render() {
  const s = state.screen;
  let html = "";
  if (s === "first") html = welcome();
  else if (s === "home") html = V === "rail" ? homeRail() : V === "tabs" ? homeTabs() : homeBoth();
  else if (s === "group") html = V === "rail" ? homeRail() : groupPage();
  else if (s === "live") html = live("member", `${MEMBER} is speaking`, "A street apologist, outside the mosque");
  else if (s === "timeout") html = live("timeout", "Coach", "He said the Gospel was lost. Ask him which Gospel the Qur'an told Christians to judge by.", `<button class="btn secondary" type="button" data-screen="live">Back to ${MEMBER}</button>`);
  else if (s === "coaching") html = coaching();
  else if (s === "training") html = `<header class="dk-top">${brand}${sitLine()}</header><main class="dk-col"><div class="ink-card stack"><p class="eyebrow">Training · ${esc(NAME[state.group])}</p><p>The training sitting opens here, as it does today, with its progress panel at the side.</p><div><button class="btn inverse" type="button" data-screen="home">Back home</button></div></div></main>`;
  $("app").innerHTML = html + demo();
  const f = document.querySelector("[data-focus] h2"); if (f) { f.focus({ preventScroll: true }); state.focusSide = ""; }
}
