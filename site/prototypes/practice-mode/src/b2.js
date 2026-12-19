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
    $("app").innerHTML = `${head()}<h2 style="font:700 24px/1.2 var(--sans)">What would you like to do?</h2>
      <p class="small" style="color:var(--muted)">You can switch any time. Each day has two sittings, in any mix.</p>
      <button class="btn primary wide" type="button" data-choose="train" style="flex-direction:column;align-items:flex-start;min-height:96px;padding:14px 18px;text-align:left"><b style="font-size:18px">Learn the method</b><span style="font-weight:400;font-size:14px">The coach teaches you step by step, then you practice each step.</span></button>
      <button class="btn secondary wide" type="button" data-choose="practice" style="flex-direction:column;align-items:flex-start;min-height:96px;padding:14px 18px;text-align:left"><b style="font-size:18px">Just practice</b><span style="font-weight:400;font-size:14px">Talk with a member of a group, your way. Short coaching at the end. The training stays one tap away.</span></button>`;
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
    $("app").innerHTML = live("coaching", "Coach", `${MEMBER} has gone. Here's what to take with you.`,
      `<div class="surface card-pad stack" style="text-align:left;max-width:350px;font-size:14px;max-height:52vh;overflow:auto"><p><b>What worked:</b> when he said the Bible was changed, you asked, "Changed when?" That made him pick a time.</p><p><b>The point you left open:</b> he said the Qur'an means only the Gospel given to Jesus. What Christians answer: the Qur'an told Christians of Muhammad's day to judge by the Gospel they had then (Qur'an 5:47).</p><p><b>Try saying:</b> "Which Gospel did the Christians of Muhammad's day have?"</p><p><b>Next time:</b> "Was Jesus crucified?" with a calmer, more scholarly member.</p>${state.left > 0 ? `<button class="btn primary wide" type="button" data-next="1">${icon("mic")}<span>Start this practice</span></button>` : `<button class="btn wide" type="button" aria-disabled="true">${icon("lock")}<span>Start this practice · opens at 12:00 AM</span></button>`}<p class="caption" style="color:var(--muted)">No score. Nothing saved to your training.</p><p class="small">Want to answer points like that step by step? <button type="button" class="link" data-screen="home" data-tab="train">See the training</button></p></div>`, "Home")
      + demo([["home", "Back home"]]);
  } else if (s === "training") {
    $("app").innerHTML = `${head()}<div class="ink-card stack"><p class="eyebrow">Training · ${esc(NAME[state.group])}</p><p>The training sitting opens here, as it does today.</p><button class="btn inverse wide" type="button" data-screen="home">Back home</button></div>`;
  }
}
