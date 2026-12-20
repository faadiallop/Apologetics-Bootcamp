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
state.open = q.get("open") || "";
state.turns = Number(q.get("turns") ?? 4);
state.speaking = true;
const remember = (s) => { try { localStorage.setItem(KEY, s); } catch {} };
const MEMBER = "Karim";
const STAGES = ["Foundation", "Know them", "The method", "Their answers", "Turn to Christ"];
state.sel = q.get("sel") || (q.get("tab") === "train" ? "atheism" : "islam");
const STAGE_AT = { "islam": 4, "atheism": 1 };
// Fixture progress, in the shapes the site's own path, tactic board and milestones pages show.
const STAGE_ROWS = {
  "atheism": [["Who they are", "Done"], ["What they believe", "1 of 2 in a row"]],
  "islam": [["Telling the gospel", "Done"], ["Crossing to Christ", "Done"], ["Full conversations", "Done"]],
};
const TACTICS = {
  "islam": [["Gather", "cleared", 9, 10], ["Burden of proof", "cleared", 8, 9], ["The rescues", "cleared", 7, 8], ["Staying on topic", "cleared", 6, 6], ["Steamroller", "hard", 2, 6], ["Questions that make the point", "drilling", 5, 7], ["Turnabout", "cleared", 4, 5], ["Finding the flaws", "not_taught", 0, 0], ["Experts and facts", "not_taught", 0, 0]],
  "atheism": [["Gather", "drilling", 3, 5], ["Burden of proof", "not_taught", 0, 0], ["The rescues", "not_taught", 0, 0], ["Staying on topic", "not_taught", 0, 0], ["Steamroller", "not_taught", 0, 0], ["Questions that make the point", "not_taught", 0, 0], ["Turnabout", "not_taught", 0, 0], ["Finding the flaws", "not_taught", 0, 0], ["Experts and facts", "not_taught", 0, 0]],
};
const MILESTONES = { "islam": { street: "Reached 4 Dec", members: 3, capable: true }, "atheism": { street: "", members: 0, capable: false } };
state.group = q.get("group") || "islam";
state.pane = q.get("pane") || "path";
const topicText = () => state.topic === "any" ? "Any topic" : state.topic;

start = function (kind, g, topic) {
  if (state.left <= 0) return;
  state.left -= 1; state.month -= 1; state.group = g; state.topic = topic; state.kind = kind; state.turns = 4; state.speaking = true;
  state.screen = kind === "practice" ? "live" : "training"; render();
};
document.addEventListener("click", (e) => {
  const c = e.target.closest("[data-choose]"); if (c) { state.tab = c.dataset.choose; remember(state.tab); state.screen = "home"; state.focusSide = state.tab; render(); return; }
  const t = e.target.closest("[data-nav]"); if (t) { state.tab = t.dataset.nav; remember(state.tab); state.open = ""; state.screen = "home"; state.topic = "any"; render(); return; }
  const s = e.target.closest("[data-sel]"); if (s) { e.preventDefault(); state.sel = s.dataset.sel; state.topic = "any"; state.pane = "path"; state.filter = "all"; render(); return; }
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
const rowSub = (g, tab) => tab === "practice" ? `${TOPICS[g].length} topics` : stageLine(g);
const nextUp = (cls = "") => `<div class="ink-card stack ${cls}"><p class="small"><span class="eyebrow" style="display:block;margin-bottom:2px">Next up · Islam</span>${esc(TRAINING.islam.next)}</p><div>${lockedOr("training", "islam", "Continue training", "inverse")}</div></div>`;
const topicList = (g) => `<fieldset class="list-picks"><legend class="eyebrow" style="margin-bottom:8px">What should the member raise?</legend>
  ${["any", ...TOPICS[g]].map((t) => `<label><input type="radio" name="topic" value="${esc(t)}" ${state.topic === t ? "checked" : ""}><span>${t === "any" ? "Any topic (surprise me)" : esc(t)}</span></label>`).join("")}</fieldset>`;
const bar = (g) => { const at = STAGE_AT[g] ?? -1; return `<span class="stages" role="img" aria-label="${at < 0 ? "Not started" : `Stage ${at + 1} of 5`}">${STAGES.map((_, i) => `<i class="${i < at ? "done" : i === at ? "now" : ""}"></i>`).join("")}</span>`; };
const stageLine = (g) => { const at = STAGE_AT[g] ?? -1; return at < 0 ? "Not started" : `Stage ${at + 1} of 5 · ${STAGES[at]}`; };
const cleared = (g) => (TACTICS[g] || []).filter((t) => t[1] === "cleared").length;
const counts = (g) => `<div class="surface rows"><div class="row"><span>Tactics</span><span class="muted">${cleared(g)} of 9 cleared</span></div><div class="row"><span>Street ready</span><span class="muted">${MILESTONES[g]?.street ? "Reached" : `${MILESTONES[g]?.members ?? 0} of 3 members passed`}</span></div></div>`;
// The site's stage path: a node per stage, the current stage's rows under it.
const path = (g) => {
  const at = STAGE_AT[g] ?? -1;
  return `<ol class="path">${STAGES.map((n, i) => {
    const st = at < 0 ? "locked" : i < at ? "done" : i === at ? "now" : "locked";
    const node = st === "done" ? `<span class="node done">${icon("check", "s16")}</span>` : `<span class="node ${st}">${i + 1}</span>`;
    const line = i < 4 ? `<span class="link-line${st === "done" ? " passed" : ""}"></span>` : "";
    const sub = st === "done" ? `<div class="caption">Done</div>` : at < 0 && i === 0 ? `<div class="caption">Not started</div>` : "";
    const rows = st === "now" ? `<div class="surface rows">${(STAGE_ROWS[g] || []).map(([a, b]) => `<div class="row"><span>${a}</span><span style="font-weight:600">${b}</span></div>`).join("")}<div class="row"><a href="#" data-pane="tactics" style="display:flex;justify-content:space-between;width:100%;align-items:center">All 9 tactics${icon("next", "s16")}</a></div></div>` : "";
    return `<li><div class="rail">${node}${line}</div><div class="body"><div class="title">${n}</div>${sub}${rows}</div></li>`;
  }).join("")}</ol>`;
};
const tacticBoard = (g) => {
  const list = TACTICS[g] || TACTICS.atheism.map((t) => [t[0], "not_taught", 0, 0]);
  const hard = list.find((t) => t[1] === "hard");
  const rows = list.filter((t) => state.filter === "hard" ? t[1] === "hard" : state.filter === "cleared" ? t[1] === "cleared" : true).map(([n, st, h, c]) => {
    if (st === "not_taught") return `<li class="tactic untaught"><div class="top"><span>${n}</span><span class="caption">Not yet taught</span></div></li>`;
    const chip = st === "cleared" ? ["", "Cleared"] : st === "hard" ? ["hard", "Hard · 0 of 2"] : ["current", "Drilling · 1 of 2"];
    return `<li class="tactic${st === "hard" ? " hard" : ""}"><div class="top"><span style="font-weight:600">${n}</span><span class="chip ${chip[0]}">${chip[1]}</span></div><div class="count"><div class="bar" role="img" aria-label="${h} hits of ${c} chances"><i class="${st === "cleared" ? "" : st === "hard" ? "hard" : "now"}" style="width:${Math.round(h / c * 100)}%"></i></div><span aria-hidden="true">${h} of ${c}</span></div></li>`;
  }).join("");
  const f = (id, n) => `<button type="button" data-filter="${id}" aria-pressed="${(state.filter || "all") === id}">${n}</button>`;
  return `<a href="#" class="back" data-pane="path">${icon("back")}Your path</a><div><p class="eyebrow">Training · ${NAME[g]}</p><h2 class="dk-h2">Tactic board</h2></div>
    ${hard ? `<div class="banner shut">${icon("info")}<div><b style="display:inline">Hard right now:</b> ${hard[0].toLowerCase()}. Missed ${hard[3] - hard[2]} of ${hard[3]} chances in your last three rounds.</div></div>` : ""}
    <div class="seg dk-seg" role="group" aria-label="Show">${f("all", "All")}${f("hard", "Hard")}${f("cleared", "Cleared")}</div>
    <ul class="surface" style="list-style:none;margin:0;padding:0">${rows || '<li class="tactic"><span class="muted">None yet.</span></li>'}</ul>
    <p class="caption">Bars show hits out of chances in your last three rounds.</p>`;
};
const milestones = (g) => {
  const m = MILESTONES[g] || { street: "", members: 0, capable: false };
  const lock = `<svg class="icon s18" role="img" aria-label="Locked"><use href="#i-lock"/></svg>`;
  const members = ["gentle", "firmer", "hardest"].map((k, i) => { const st = i < m.members ? "done" : i === m.members ? "now" : "locked"; return `<div class="member"><span class="dot ${st}">${st === "done" ? icon("check", "s16") : ""}</span><span${st === "now" ? ' style="font-weight:600"' : ""}>Member ${i + 1} · ${k}</span><span class="caption">${st === "done" ? "Passed" : st === "now" ? "Up next" : "Locked"}</span></div>`; }).join("");
  return `<a href="#" class="back" data-pane="path">${icon("back")}Your path</a><div><p class="eyebrow">Training · ${NAME[g]}</p><h2 class="dk-h2">From trainee to trainer</h2></div>
    <div class="dk-stones">
    <section class="stone ${m.capable ? "current" : "locked"}"><div class="top"><h3 style="font:inherit">Master</h3>${lock}</div><p class="caption">Pass two practice rounds as the coach, then train two Christians and debrief each.</p></section>
    <section class="stone ${m.capable ? "current" : "locked"}"><div class="top"><h3 style="font:inherit">Capable</h3>${m.capable ? '<span class="chip current">In progress</span>' : lock}</div><div class="facts"><div><span>Every tactic cleared</span><span>${cleared(g)} of 9</span></div><div><span>Rapid-fire answers</span><span>9 of 10 needed</span></div><div><span>Real conversations debriefed</span><span>1 of 3</span></div></div></section>
    <section class="stone ${m.street ? "reached" : "current"}"><div class="top"><h3 style="font:inherit">Street ready</h3>${m.street ? `<span class="chip">${icon("check", "s16")}${m.street}</span>` : '<span class="chip current">In progress</span>'}</div><p class="caption muted">Pass a full conversation with each of the first three members, in order of difficulty.</p><div class="facts" style="gap:8px">${members}</div></section>
    <section class="stone surface" style="flex-direction:row;justify-content:space-between;align-items:center"><h3 style="font-size:16px">Trainee</h3><span class="caption">Started 2 Nov</span></section></div>
    <blockquote>“Every disciple who is fully trained will be like his teacher.” Luke 6:40</blockquote>`;
};
document.addEventListener("click", (e) => {
  const pn = e.target.closest("[data-pane]"); if (pn) { e.preventDefault(); state.pane = pn.dataset.pane; render(); return; }
  const fl = e.target.closest("[data-filter]"); if (fl) { state.filter = fl.dataset.filter; render(); }
}, true);
const practiceDetail = (g) => `<div class="dk-detail" aria-labelledby="dh">
  <div><p class="eyebrow">Practice</p><h2 id="dh" class="dk-h2">${NAME[g]}</h2><p class="small muted-ink" style="margin-top:6px">A member of this group talks with you about one topic. Short coaching at the end.</p></div>
  ${topicList(g)}
  <div class="dk-actions">${lockedOr("practice", g, "Start practice", "primary")}<span class="caption muted-ink">Nothing here counts toward your training.</span></div></div>`;
const trainingDetail = (g) => {
  const t = TRAINING[g];
  if (state.pane === "tactics") return `<div class="dk-detail">${tacticBoard(g)}</div>`;
  if (state.pane === "milestones") return `<div class="dk-detail">${milestones(g)}</div>`;
  const next = t ? `<div class="next"><b>Next session</b>${esc(t.next)}</div>` : `<div class="next"><b>Your first session</b>The coach asks where you start, then teaches or practices from there.</div>`;
  return `<div class="dk-detail" aria-labelledby="dh">
  <div><p class="eyebrow">Training · ${NAME[g]}</p><h2 id="dh" class="dk-h2">Your path</h2>
    <div class="head-row" style="margin-top:4px"><p class="mono">${stageLine(g)}</p>${STAGE_AT[g] !== undefined ? `<a class="link" href="#" data-pane="milestones" style="color:var(--ink)">Milestones${icon("next", "s16")}</a>` : ""}</div></div>
  <div class="dk-path-grid"><div>${path(g)}</div><div class="stack">${next}<div>${lockedOr("training", g, t ? "Continue training" : "Start training", "primary")}</div>${STAGE_AT[g] !== undefined ? counts(g) : ""}</div></div></div>`;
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
    <div class="foot"><p class="eyebrow">Today</p><span class="dots" aria-hidden="true">${[0, 1].map((i) => `<i class="${i < state.left ? "" : "used"}"></i>`).join("")}</span><p class="small">${state.left > 0 ? `${state.left} of 2 sittings left` : "Sittings used · open at 12:00 AM"}</p><p class="caption muted-ink">${state.month} left this month</p></div>
  </nav>
  <main class="dk-main">
    <div class="dk-headrow"><div><p class="mono">Saturday, 19 December</p><h1 class="dk-h1">${tab === "train" ? "Choose a group to train" : "Choose a group to practice"}</h1></div></div>
    ${used()}
    <div class="dk-ld">
      <ul class="dk-list" aria-label="Groups">${GROUPS.map(([id, n]) => `<li><button type="button" class="dk-row" data-sel="${id}" ${state.sel === id ? 'aria-current="true"' : ""}><span><span class="name">${n}</span><span class="sub">${rowSub(id, tab)}</span>${tab === "train" ? bar(id) : ""}</span>${icon("next", "s16")}</button></li>`).join("")}</ul>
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

// A training sitting: the site's live screen, with its desktop progress panel at the side.
function trainingLive() {
  const g = STAGE_AT[state.group] !== undefined && STAGE_AT[state.group] < 5 ? state.group : "atheism";
  return `<div id="live" data-state="timeout">
  <header class="live-top"><div style="display:flex;flex-direction:column;gap:2px"><span class="eyebrow">Training · ${esc(NAME[g])}</span><span class="title">What they believe</span></div><span class="mono">${state.left} of 2 sittings left today</span></header>
  <div class="live-body"><div class="voice-col"><div class="stage-area">
    <div class="orb-wrap" aria-hidden="true"><span class="ring r1"></span><span class="ring r2"></span><span class="ring r3"></span><div class="orb"><i></i><i></i><i></i><i></i><i></i></div></div>
    <div style="display:flex;flex-direction:column;gap:6px;align-items:center;padding:0 8px"><p id="live-head">Coach</p><p id="live-sub">Tell me in your own words what an atheist means by “reason”.</p></div></div>
    <div class="controls"><div class="control"><button class="round-btn" type="button" aria-label="Mute">${icon("mic", "s22")}</button><span aria-hidden="true">Mute</span></div>
      <div class="control"><button id="centre" type="button" aria-disabled="true">Your turn</button><span aria-hidden="true"></span></div>
      <div class="control"><button class="round-btn" type="button" aria-label="End" data-screen="home">${icon("x", "s22")}</button><span aria-hidden="true">End</span></div></div></div>
    <aside class="dk-panel" aria-labelledby="pp"><div class="head-row"><h2 id="pp" style="font:700 26px/1.1 var(--sans)">Your progress</h2><span class="mono muted" style="font-size:12px">${esc(NAME[g])}</span></div>
      <p class="small muted">Training keeps going while this is open.</p>
      <p class="mono">${stageLine(g)}</p>${bar(g)}
      <div class="rows" style="border:1px solid var(--line);border-radius:16px;margin:0;padding:0">${(STAGE_ROWS[g] || []).map(([a, b]) => `<div class="row"><span>${a}</span><span style="font-weight:600">${b}</span></div>`).join("")}</div>
      ${counts(g)}</aside>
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
  else if (s === "training") html = trainingLive();
  $("app").innerHTML = html + demo();
  const f = document.querySelector("[data-focus] h2"); if (f) { f.focus({ preventScroll: true }); state.focusSide = ""; }
}
