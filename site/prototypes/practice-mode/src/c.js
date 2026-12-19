// Version C: practice lives inside each group, beside its training; topic on a page of its own.
state.page = new URLSearchParams(location.search).get("page") || "home";
document.addEventListener("click", (e) => {
  const r = e.target.closest("[data-row]"); if (r) { e.preventDefault(); state.group = r.dataset.row; state.page = "group"; render(); }
  const p = e.target.closest("[data-page]"); if (p) { e.preventDefault(); state.page = p.dataset.page; state.topic = "any"; render(); }
});
const dots = () => `<span class="dots" aria-label="${state.left} of 2 sittings left today">${[0, 1].map((i) => `<i class="${i < state.left ? "" : "used"}"></i>`).join("")}</span>`;
function render() {
  const g = state.group, t = TRAINING[g];
  const bar = `<div class="head-row" style="display:flex;justify-content:space-between;align-items:center"><span class="eyebrow">Apologetics Boot Camp</span><span class="mono" style="display:inline-flex;gap:8px;align-items:center">${dots()} today</span></div>`;
  if (state.page === "home") {
    $("app").innerHTML = `${bar}<div class="home-head"><p class="mono">Saturday, 19 December</p><h1 style="margin-top:4px">Boot camp</h1></div>${state.left <= 0 ? shutCard() : ""}
      <h2 style="font:700 20px/1.2 var(--sans)">Choose a group</h2>
      <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px">${GROUPS.map(([id]) => groupRow(id)).join("")}</ul>
      <p class="small" style="color:var(--muted)">Each group has training and practice conversations. Two sittings a day, in any mix.</p>`;
  } else if (state.page === "group") {
    $("app").innerHTML = `${bar}<a href="#" class="back" data-page="home">${icon("back")}Groups</a>
      <div><p class="mono">${t ? esc(t.line) : "Not started"}</p><h2 style="font:700 30px/1.1 var(--sans);margin-top:4px">${NAME[g]}</h2></div>${state.left <= 0 ? shutCard() : ""}
      <section class="ink-card stack"><p class="eyebrow">Training</p><p>${t ? esc(t.next) : "The coach asks where you start, then teaches from there."}</p>${startBtn("training", g, t ? "Continue training" : "Start training")}</section>
      <section class="surface card-pad stack"><p class="eyebrow">Practice</p><p>A conversation with a member, your way. Short coaching at the end; nothing counts toward progress.</p>
        ${state.left > 0 ? `<button class="btn secondary wide" type="button" data-page="topic">${icon("mic")}<span>Practice a conversation</span></button>` : startBtn("practice", g, "Practice a conversation")}</section>`;
  } else {
    $("app").innerHTML = `${bar}<a href="#" class="back" data-page="group">${icon("back")}${NAME[g]}</a>
      <h2 style="font:700 26px/1.15 var(--sans)">What should the member raise?</h2>
      ${topicPicks(g, "topic", "list-picks")}
      ${startBtn("practice", g, "Start practice")}`;
  }
}
