// Version D: home is two equal doors, Training and Practice, each with its own progress and start.
state.screen = q.get("screen") || "hub";
state.lastPractice = { group: "islam", topic: "any" };
const hubCard = (kind) => kind === "train"
  ? `<section class="ink-card stack" aria-labelledby="h-train"><h2 id="h-train" style="font:700 22px/1.2 var(--sans)">Training</h2>
      <p class="small">Learn the method step by step, then practise each step.</p>
      <p class="small"><span class="eyebrow" style="display:block;margin-bottom:2px;opacity:.85">Next up · Islam</span>${esc(TRAINING.islam.next)}</p>
      ${startBtn("training", "islam", "Continue training")}
      <button type="button" class="link" style="color:#fff" data-side="train">All groups${icon("next", "s16")}</button></section>`
  : `<section class="surface card-pad stack" aria-labelledby="h-practice"><h2 id="h-practice" style="font:700 22px/1.2 var(--sans)">Practice</h2>
      <p class="small">Talk with a member of a group, your way. Short coaching at the end; nothing counts toward training.</p>
      <p class="small"><span class="eyebrow" style="display:block;margin-bottom:2px">Last time</span>Islam · any topic</p>
      ${startBtn("practice", "islam", "Practise again")}
      <button type="button" class="link" data-side="practice">Choose a group and topic${icon("next", "s16")}</button></section>`;
document.addEventListener("click", (e) => {
  const sd = e.target.closest("[data-side]"); if (sd) { state.tab = sd.dataset.side; state.screen = "side"; state.open = ""; render(); }
  const hb = e.target.closest("[data-hub]"); if (hb) { e.preventDefault(); state.screen = "hub"; render(); }
}, true);
const b2render = render;
render = function () {
  if (state.screen === "hub") {
    $("app").innerHTML = `${head()}${state.left <= 0 ? shutCard() : ""}${hubCard("train")}${hubCard("practice")}`;
  } else if (state.screen === "side") {
    $("app").innerHTML = `<a href="#" class="back" data-hub="1">${icon("back")}Home</a>
      <p class="mono">${sittingsText()}</p><h2 style="font:700 26px/1.15 var(--sans)">${state.tab === "train" ? "Training" : "Practice"}</h2>
      ${state.tab === "practice" ? `<p class="small" style="color:var(--muted)">Nothing here counts toward your training.</p>` : ""}
      <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px">${GROUPS.map(([id, n]) => row(id, n)).join("")}</ul>
      <button type="button" class="link" data-side="${state.tab === "train" ? "practice" : "train"}">${state.tab === "train" ? "Go to Practice" : "Go to Training"}${icon("next", "s16")}</button>`;
  } else if (state.screen === "home") { state.screen = "hub"; render(); }
  else b2render();
};
