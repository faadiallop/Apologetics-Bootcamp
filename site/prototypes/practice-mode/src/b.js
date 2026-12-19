// Version B: a Train / Practice switch at the top of home.
state.tab = new URLSearchParams(location.search).get("tab") || "train";
state.open = "islam";
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-tab]"); if (t) { state.tab = t.dataset.tab; render(); }
  const o = e.target.closest("[data-open]"); if (o) { e.preventDefault(); state.open = state.open === o.dataset.open ? "" : o.dataset.open; state.group = o.dataset.open; state.topic = "any"; render(); }
});
function render() {
  const seg = `<div class="seg" role="group" aria-label="What to do"><button type="button" data-tab="train" aria-pressed="${state.tab === "train"}">Train</button><button type="button" data-tab="practice" aria-pressed="${state.tab === "practice"}">Practice</button></div>`;
  let main;
  if (state.tab === "train") main = `<h2 style="font:700 20px/1.2 var(--sans)">Choose a group to train</h2>
    <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px">${GROUPS.map(([id]) => groupRow(id)).join("")}</ul>
    <div class="ink-card stack"><p class="small"><span class="eyebrow" style="display:block;margin-bottom:2px">Next up · Islam</span>${esc(TRAINING.islam.next)}</p>${startBtn("training", "islam", "Continue by voice")}</div>`;
  else main = `<h2 style="font:700 20px/1.2 var(--sans)">Practice a conversation</h2>
    <p class="small" style="color:var(--muted)">Pick a group. Short coaching at the end; nothing counts toward progress.</p>
    <ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px">${GROUPS.map(([id, n]) => `<li><div class="surface" style="border-radius:16px">
      <button type="button" class="group compact" data-open="${id}" aria-expanded="${state.open === id}" style="width:100%;border:0;background:transparent;font:inherit;cursor:pointer"><span class="name">${n}</span><span class="state">${TOPICS[id].length} topics${icon("next", "s16")}</span></button>
      ${state.open === id ? `<div class="card-pad stack" style="padding-top:0">${topicPicks(id)}${startBtn("practice", id, "Start practice")}</div>` : ""}</div></li>`).join("")}</ul>`;
  $("app").innerHTML = `${head()}${state.left <= 0 ? shutCard() : ""}${seg}${main}`;
}
