// Version B, with the four settled changes, and the practice conversation's own screens.
const q = new URLSearchParams(location.search);
let side = null;
try { side = localStorage.getItem("side"); } catch {}
state.screen = q.get("screen") || (side ? "home" : "first");
state.tab = q.get("tab") || side || "practice";
state.open = q.get("open") || "";
state.turns = Number(q.get("turns") ?? 4);
const remember = (s) => { try { localStorage.setItem("side", s); } catch {} };
document.addEventListener("click", (e) => {
  const c = e.target.closest("[data-choose]"); if (c) { state.tab = c.dataset.choose; remember(state.tab); state.screen = "home"; render(); }
  const t = e.target.closest("[data-tab]"); if (t) { state.tab = t.dataset.tab; remember(state.tab); render(); }
  const o = e.target.closest("[data-open]"); if (o) { e.preventDefault(); state.open = state.open === o.dataset.open ? "" : o.dataset.open; state.group = o.dataset.open; state.topic = "any"; render(); }
  const sp = e.target.closest("[data-speak]"); if (sp) { state.speaking = !state.speaking; render(); return; }
  const nx = e.target.closest("[data-next]"); if (nx) { start("practice", "islam", "Was Jesus crucified?"); return; }
  const go = e.target.closest("[data-screen]"); if (go) { state.screen = go.dataset.screen; if (go.dataset.turns) state.turns = Number(go.dataset.turns); render(); }
}, true);
// Starting a sitting opens the live screen in place of the note the other versions show.
start = function (kind, g, topic) {
  if (state.left <= 0) return;
  state.left -= 1; state.month -= 1; state.group = g; state.topic = topic; state.kind = kind; state.turns = 4;
  state.screen = kind === "practice" ? "live" : "training"; render();
};
const MEMBER = "Karim";
const topicText = () => state.topic === "any" ? "Any topic" : state.topic;
const seg = () => `<div class="seg" role="group" aria-label="Train or practice">
  ${[["train", "Train"], ["practice", "Practice"]].map(([id, n]) => `<button type="button" data-tab="${id}" aria-pressed="${state.tab === id}" style="${state.tab === id ? "font-weight:800;text-decoration:underline;text-underline-offset:6px;text-decoration-thickness:2px" : "font-weight:500"}">${n}</button>`).join("")}</div>`;
const row = (id, n) => {
  const t = TRAINING[id];
  const right = state.tab === "train" ? (t ? esc(t.line.split(" · ")[0]) : "Not started") : `${TOPICS[id].length} topics`;
  const body = state.open === id ? (state.tab === "practice"
    ? `<div class="card-pad stack" style="padding-top:0">${topicPicks(id)}${startBtn("practice", id, "Start practice")}</div>`
    : `<div class="card-pad stack" style="padding-top:0"><p class="small">${t ? "Next: " + esc(t.next) : "The coach asks where you start, then teaches from there."}</p>${startBtn("training", id, t ? "Continue training" : "Start training")}</div>`) : "";
  return `<li><div class="surface" style="border-radius:16px">
    <button type="button" class="group compact" data-open="${id}" aria-expanded="${state.open === id}" style="width:100%;border:0;background:transparent;font:inherit;cursor:pointer;text-align:left"><span class="name">${n}</span><span class="state">${right}${icon("next", "s16")}</span></button>${body}</div></li>`;
};
const live = (st, head, sub, extra = "", centre = "Time out") => `<div id="live" data-state="${st}" style="position:fixed;inset:${q.get("screen") ? 0 : 52}px 0 0 0;display:flex;flex-direction:column">
  <header class="live-top"><div style="display:flex;flex-direction:column;gap:2px"><span class="eyebrow">Practice · ${esc(NAME[state.group])}</span><span class="title">${esc(topicText())}</span></div><span class="mono">${dotsLine()}</span></header>
  <div class="live-body"><div class="voice-col"><div class="stage-area">
    <div class="orb-wrap" aria-hidden="true"><span class="ring r1"></span><span class="ring r2"></span><span class="ring r3"></span><div class="orb"><i></i><i></i><i></i><i></i><i></i></div></div>
    <div style="display:flex;flex-direction:column;gap:6px;align-items:center;padding:0 8px"><p id="live-head">${head}</p><p id="live-sub">${sub}</p></div>${extra}</div>
    <div class="controls"><div class="control"><button class="round-btn" type="button" aria-label="Mute">${icon("mic", "s22")}</button><span aria-hidden="true">Mute</span></div>
      <div class="control"><button id="centre" type="button" ${centre === "Home" ? 'data-screen="home"' : 'data-screen="timeout"'}>${centre}</button><span aria-hidden="true">${centre === "Time out" ? "Or say “time out”" : ""}</span></div>
      <div class="control"><button class="round-btn" type="button" aria-label="End" data-screen="coaching">${icon("x", "s22")}</button><span aria-hidden="true">End</span></div></div></div></div></div>`;
const dotsLine = () => `${state.left} of 2 sittings left today`;
const demo = (links) => q.get("screen") ? "" : `<nav aria-label="Try the flow" style="position:fixed;left:0;right:0;top:0;display:flex;gap:8px;flex-wrap:wrap;justify-content:center;padding:8px;background:rgba(10,22,40,.85);z-index:5">${links.map(([s, l, extra = ""]) => `<button type="button" class="chip" style="height:36px;background:#fff" data-screen="${s}" ${extra}>${l}</button>`).join("")}</nav>`;
const trainingCard = () => state.tab === "practice" ? `<section class="surface card-pad stack" aria-labelledby="tc"><h3 id="tc" class="eyebrow">The training</h3><p class="small">Learn a step-by-step way to ask questions that open these conversations, and to bring them to Christ. It uses the same two sittings a day.</p><button class="btn secondary wide" type="button" data-tab="train">See the training</button></section>` : "";
function render() {
  const s = state.screen;
  if (s === "first") {
    $("app").innerHTML = `<style>
      .wc{display:flex;flex-direction:column;gap:20px;min-height:calc(100vh - 120px);justify-content:center}
      .wc h1{font:700 32px/1.1 var(--sans);margin:0}
      .wc-lead{font-size:17px;margin:0}
      .wc-cards{display:grid;grid-template-columns:1fr;grid-auto-rows:1fr;gap:12px}
      .wc-card{display:flex;align-items:center;gap:14px;width:100%;height:100%;min-height:96px;padding:16px;border-radius:16px;background:var(--s1);border:1px solid var(--s1-edge);color:var(--ink);text-align:left;font:inherit;cursor:pointer}
      .wc-card:hover{background:rgba(255,255,255,.88)}
      .wc-card:active{transform:scale(.98)}
      .wc-icon{width:44px;height:44px;border-radius:50%;background:var(--ink);color:#fff;display:flex;align-items:center;justify-content:center;flex:none}
      .wc-text{display:flex;flex-direction:column;gap:4px;flex:1}
      .wc-text b{font:700 18px/1.25 var(--sans)}
      .wc-text span{font-size:14px;color:var(--muted)}
      .wc-note{font-size:13px;color:var(--muted);margin:0}
    </style>
    <div class="wc"><p class="eyebrow">Apologetics Boot Camp</p>
      <h1>Welcome</h1>
      <p class="wc-lead">Get ready to talk about Christ with people who believe differently. How would you like to start?</p>
      <div class="wc-cards" role="group" aria-label="How to start">
        <button type="button" data-choose="train" class="wc-card"><span class="wc-icon" aria-hidden="true">${icon("chart", "s22")}</span><span class="wc-text"><b>Learn the method</b><span>Step-by-step lessons from the coach, then practice.</span></span>${icon("next", "s18")}</button>
        <button type="button" data-choose="practice" class="wc-card"><span class="wc-icon" aria-hidden="true">${icon("mic", "s22")}</span><span class="wc-text"><b>Just practice</b><span>Conversations with a member, then quick coaching.</span></span>${icon("next", "s18")}</button>
      </div>
      <p class="wc-note">You get two sittings a day to use any way you like: two stretches of training, two practice conversations, or one of each. Switch any time from the bar at the bottom.</p></div>`;
  } else if (s === "home") {
    $("app").innerHTML = `${head()}${state.left <= 0 ? shutCard() : ""}${seg()}
      <h2 style="font:700 20px/1.2 var(--sans)">${state.tab === "train" ? "Choose a group to train" : "Choose a group to practice"}</h2>
      ${state.tab === "practice" ? `<p class="small" style="color:var(--muted)">Nothing here counts toward your training.</p>` : ""}
      <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px">${GROUPS.map(([id, n]) => row(id, n)).join("")}</ul>${trainingCard()}`;
  } else if (s === "live") {
    const left = 20 - state.turns;
    $("app").innerHTML = live("member", `${MEMBER} is speaking`, "A street apologist, outside the mosque",
      left <= 5 ? `<p class="chip low">${left} turns left in this conversation</p>` : "")
      + demo([["timeout", "Call time out"], ["live", "Jump to 5 turns left", 'data-turns="15"'], ["coaching", "Reach the end"]]);
  } else if (s === "timeout") {
    $("app").innerHTML = live("timeout", "Coach", "He said the Gospel was lost. Ask him which Gospel the Qur'an told Christians to judge by.",
      `<button class="btn secondary" type="button" data-screen="live">Back to ${MEMBER}</button>`)
      + demo([["live", "Back to the conversation"]]);
  } else if (s === "coaching") {
    state.speaking = state.speaking ?? true;
    const nextBtn = state.left > 0
      ? `<button class="btn primary wide" type="button" data-next="1">${icon("mic")}<span>Start this practice</span></button>`
      : `<button class="btn wide" type="button" aria-disabled="true">${icon("lock")}<span>Start this practice · Opens at 12:00 AM</span></button>`;
    $("app").innerHTML = `<style>
      .cz{display:flex;flex-direction:column;gap:24px;padding:${q.get("screen") ? 0 : 44}px 0 24px}
      .cz-top{display:flex;justify-content:space-between;align-items:center}
      .cz-voice{display:flex;align-items:center;gap:14px}
      .cz-orb{width:52px;height:52px;border-radius:50%;background:#fff;display:flex;gap:3px;align-items:center;justify-content:center;flex:none}
      .cz-orb i{width:3px;border-radius:2px;background:var(--accent);height:8px;animation:czb 1s ease-in-out infinite alternate}
      .cz-orb i:nth-child(2){animation-delay:.15s}.cz-orb i:nth-child(3){animation-delay:.3s}.cz-orb i:nth-child(4){animation-delay:.45s}.cz-orb i:nth-child(5){animation-delay:.6s}
      .cz-orb.idle i{animation:none;height:6px;opacity:.6}
      @keyframes czb{from{height:6px}to{height:22px}}
      @media (prefers-reduced-motion: reduce){.cz-orb i{animation:none;height:14px}}
      .cz-voice b{display:block;font:600 16px/1.3 var(--sans)}.cz-voice small{font-size:13px;opacity:.85}
      .cz-replay{margin-left:auto;min-height:44px;padding:0 16px;border-radius:22px;border:0;background:#fff;color:var(--ink);font:600 14px/1 var(--sans);display:inline-flex;gap:6px;align-items:center;cursor:pointer}
      .cz-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:16px}
      .cz-list li{display:flex;flex-direction:column;gap:4px}
      .cz-list span{font:600 13px/1.2 var(--sans);color:var(--muted)}
      .cz-list q{font:600 19px/1.35 var(--sans);quotes:"\\201C" "\\201D"}
      .cz-next{display:flex;flex-direction:column;gap:12px}
      .cz-next p{margin:0;font:600 17px/1.35 var(--sans)}
    </style>
    <div class="cz">
      <div class="cz-top"><a href="#" class="back" data-screen="home">${icon("back")}Home</a><span class="mono">${dotsLine()}</span></div>
      <div><p class="eyebrow">Practice · ${esc(NAME[state.group])}</p><h2 style="font:700 28px/1.2 var(--sans);margin-top:4px">Coaching</h2></div>
      <div class="ink-card cz-voice"><span class="cz-orb ${state.speaking ? "" : "idle"}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
        <div role="status"><b>${state.speaking ? "Coach is speaking" : "Coaching finished"}</b><small>${state.speaking ? "About a minute" : "Tap Replay to hear it again"}</small></div>
        <button class="cz-replay" type="button" data-speak="1">${icon(state.speaking ? "x" : "reset", "s16")}${state.speaking ? "Stop" : "Replay"}</button></div>
      <ul class="cz-list">
        <li><span>What worked</span><q>Changed when?</q></li>
        <li><span>Try saying</span><q>Which Gospel did the Christians of Muhammad's day have?</q></li>
      </ul>
      <section class="surface card-pad cz-next" aria-labelledby="nx"><span id="nx" class="eyebrow">Next practice</span><p>Was Jesus crucified? With a scholarly member.</p>${nextBtn}</section>
      <button type="button" class="link" style="align-self:center" data-screen="home" data-tab="train">See the training</button>
    </div>` + demo([["home", "Back home"]]);
  } else if (s === "training") {
    $("app").innerHTML = `${head()}<div class="ink-card stack"><p class="eyebrow">Training · ${esc(NAME[state.group])}</p><p>The training sitting opens here, as it does today.</p><button class="btn inverse wide" type="button" data-screen="home">Back home</button></div>`;
  }
}
