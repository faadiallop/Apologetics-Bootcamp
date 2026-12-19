// Version E: a bottom bar with Training and Practice, on every screen of home.
state.screen = q.get("screen") || (side ? "home" : "first");
document.addEventListener("click", (e) => { const t = e.target.closest("[data-bar]"); if (t) { state.tab = t.dataset.bar; remember(state.tab); state.open = ""; render(); } }, true);
const bar = () => `<nav aria-label="Sections" style="position:fixed;left:0;right:0;bottom:0;display:grid;grid-template-columns:1fr 1fr;background:#fff;border-top:1px solid var(--line);padding:6px 0 max(6px,env(safe-area-inset-bottom));z-index:4">
  ${[["train", "Training", "chart"], ["practice", "Practice", "mic"]].map(([id, n, ic]) => `<button type="button" data-bar="${id}" ${state.tab === id ? 'aria-current="page"' : ""} style="border:0;background:none;display:flex;flex-direction:column;align-items:center;gap:2px;min-height:52px;font:${state.tab === id ? 700 : 500} 13px/1.2 var(--sans);color:${state.tab === id ? "var(--accent-text)" : "var(--muted)"};cursor:pointer">${icon(ic)}${n}${state.tab === id ? '<span style="width:24px;height:3px;border-radius:2px;background:var(--accent)"></span>' : ""}</button>`).join("")}</nav>`;
const b2render = render;
render = function () {
  if (state.screen === "home" || state.screen === "first") {
    if (state.screen === "first") { b2render(); return; }
    $("app").innerHTML = `${head()}${state.left <= 0 ? shutCard() : ""}
      <h2 style="font:700 20px/1.2 var(--sans)">${state.tab === "train" ? "Choose a group to train" : "Choose a group to practice"}</h2>
      ${state.tab === "practice" ? `<p class="small" style="color:var(--muted)">Tap a group to pick a topic and start. Nothing here counts toward your training.</p>` : `<div class="ink-card stack"><p class="small"><span class="eyebrow" style="display:block;margin-bottom:2px">Next up · Islam</span>${esc(TRAINING.islam.next)}</p>${startBtn("training", "islam", "Continue training")}</div>`}
      <ul style="list-style:none;margin:0;padding:0 0 72px;display:flex;flex-direction:column;gap:10px">${GROUPS.map(([id, n]) => row(id, n)).join("")}</ul>${bar()}`;
  } else b2render();
};
