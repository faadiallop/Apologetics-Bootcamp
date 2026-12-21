// Sample groups and topics, for layout only: eleven groups, some with long names, and up to eighteen topics.
const SAMPLE = [
  ["islam", "Islam", 14], ["jehovahs-witnesses", "Jehovah's Witnesses", 3], ["jewish-people", "Judaism", 2], ["atheism", "Atheism", 9],
  ["icon-veneration", "Icon veneration", 3], ["latter-day-saints", "Latter-day Saints", 18], ["sample-7", "Oneness Pentecostals", 6],
  ["sample-8", "Christian Science and other mind-over-matter groups", 4], ["sample-9", "Hinduism", 11], ["sample-10", "Buddhism", 1],
  ["sample-11", "Unitarian Universalists", 7],
];
const LENGTHS = ["Sample topic", "Sample topic with a longer question the member raises", "Sample topic, short",
  "A sample topic whose question runs long enough to wrap onto a second line on a phone"];
const GROUPS = SAMPLE.map(([id, name, n]) => ({ id, name, topics: Array.from({ length: n }, (_, i) => ({ id: id + "-" + i, name: LENGTHS[i % 4] + " " + (i + 1) })) }));
const byId = Object.fromEntries(GROUPS.map((g) => [g.id, g]));

const V = () => (["before", "a", "b", "c"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "a");
const desk = matchMedia("(min-width: 1024px)");
const ui = { open: "", page: "", chosen: "islam", topic: "any", find: "" };
const icon = (name, cls = "") => `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const count = (g) => `${g.topics.length} topic${g.topics.length === 1 ? "" : "s"}`;

function picks(g) {
  const all = [{ id: "any", name: "Any topic (surprise me)" }, ...g.topics];
  if (V() === "c") return `<fieldset class="chips"><legend class="small muted">What should the member raise?</legend>
    ${all.map((t) => `<label class="chip-pick"><input type="radio" name="topic" value="${t.id}"${ui.topic === t.id ? " checked" : ""}><span>${esc(t.name)}</span></label>`).join("")}</fieldset>`;
  return `<fieldset class="picks"><legend class="small muted">What should the member raise?</legend>
    ${all.map((t) => `<label class="pick"><input type="radio" name="topic" value="${t.id}"${ui.topic === t.id ? " checked" : ""}><span>${esc(t.name)}</span></label>`).join("")}</fieldset>`;
}
const start = `<button class="btn primary wide" type="button" data-act="start">${icon("mic")}<span>Start practice</span></button>`;

function phoneRow(g) {
  const inline = V() !== "b", open = inline && ui.open === g.id;
  const body = open ? `<div class="card-pad" style="padding-top:0">${picks(g)}${start}</div>` : "";
  return `<li class="surface practice-group"><button type="button" class="group compact" data-act="${inline ? "topics" : "page"}" data-group="${g.id}"${inline ? ` aria-expanded="${open}"` : ""}>
    <span class="name">${esc(g.name)}</span><span class="state">${count(g)}${icon("next", "s16")}</span></button>${body}</li>`;
}
const deskRow = (g) => `<li><button type="button" class="group desk-row" data-act="pick" data-group="${g.id}"${ui.chosen === g.id ? ' aria-current="true"' : ""}>
    <span class="text"><span class="name">${esc(g.name)}</span><span class="sub">${count(g)}</span></span>${icon("next", "s16")}</button></li>`;
function pane() {
  const g = byId[ui.chosen];
  const keep = V() !== "before";
  return `<div><p class="eyebrow">Practice</p><h2 id="pane-title" tabindex="-1">${esc(g.name)}</h2>
      <p class="small muted" style="margin-top:6px">A member of this group talks with you about one topic. Short coaching at the end.</p></div>
    ${keep ? `<div class="pane-scroll">${picks(g)}</div>` : picks(g)}
    <div class="pane-actions">${start}<p class="caption muted">Nothing here counts toward your training.</p></div>`;
}
const shown = () => GROUPS.filter((g) => !ui.find || g.name.toLowerCase().includes(ui.find.toLowerCase()));
function list() {
  const gs = shown();
  if (!gs.length) return `<li class="surface none small muted">No group matches “${esc(ui.find)}”.</li>`;
  return gs.map(desk.matches ? deskRow : phoneRow).join("");
}
const sides = (bar) => [["train", "Training", "chart"], ["practice", "Practice", "mic"]].map(([id, name, sign]) => {
  const on = id === "practice";
  return `<button type="button" data-act="side"${on ? ' aria-current="page"' : ""}>${icon(sign)}<span>${name}</span>${bar && on ? '<span class="mark" aria-hidden="true"></span>' : ""}</button>`;
}).join("");

function render() {
  const v = V();
  document.documentElement.className = (v === "before" ? "" : "fixed") + (v === "a" || v === "b" ? " keep" : "");
  const app = document.getElementById("app");
  if (ui.page && !desk.matches && v === "b") {
    const g = byId[ui.page];
    app.innerHTML = `<main class="group-page">
      <button class="back" type="button" data-act="back" style="background:none;border:0;cursor:pointer;padding:0;align-self:flex-start">${icon("back")}<span>Practice</span></button>
      <div><p class="eyebrow">Practice</p><h1 id="page-title" tabindex="-1" style="margin-top:4px">${esc(g.name)}</h1>
        <p class="small muted" style="margin-top:8px">A member of this group talks with you about one topic. Short coaching at the end.</p></div>
      <div class="surface card-pad">${picks(g)}</div>
      <div class="foot-pin">${start}<p class="caption muted" style="text-align:center">Nothing here counts toward your training.</p></div></main>`;
    return;
  }
  const find = v === "c" ? `<div class="find"><label for="find" class="small muted">Find a group</label><input id="find" type="search" autocomplete="off" value="${esc(ui.find)}"></div>` : "";
  app.innerHTML = `<div id="choose" class="view">
    <nav id="side" aria-label="Sections"${desk.matches ? "" : " hidden"}><p class="eyebrow brand">Apologetics Boot Camp</p><div class="items">${sides(false)}</div></nav>
    <div class="home">
      <div class="home-head"><p class="mono">Sunday 21 December</p><h1 style="margin-top:4px">Boot camp</h1></div>
      <h2 id="choose-title" tabindex="-1">Choose a group to practice</h2>
      ${desk.matches ? "" : `<p class="small muted">Tap a group to pick a topic and start. Nothing here counts toward your training.</p>`}
      ${find}
      <div class="list-pane"><ul id="groups" aria-labelledby="choose-title">${list()}</ul>${desk.matches ? `<section id="pane" aria-labelledby="pane-title">${pane()}</section>` : ""}</div>
      <p class="sample">Sample groups and topics, to test the layout.</p>
    </div>
    <nav id="bar" aria-label="Sections"${desk.matches ? " hidden" : ""}>${sides(true)}</nav></div>`;
}

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act, g = el.dataset.group;
  if (act === "topics") { ui.open = ui.open === g ? "" : g; ui.topic = "any"; render(); document.querySelector(`[data-group="${g}"]`)?.focus(); }
  if (act === "page") { ui.page = g; ui.topic = "any"; render(); scrollTo(0, 0); document.getElementById("page-title")?.focus({ preventScroll: true }); }
  if (act === "back") { const was = ui.page; ui.page = ""; render(); document.querySelector(`[data-group="${was}"]`)?.focus(); }
  if (act === "pick") { ui.chosen = g; ui.topic = "any"; render(); document.querySelector(`[data-group="${g}"]`)?.focus({ preventScroll: true }); }
  if (act === "start") { el.querySelector("span").textContent = "Starts here (not built in the mock-up)"; }
});
document.addEventListener("change", (e) => { if (e.target.name === "topic") ui.topic = e.target.value; });
document.addEventListener("input", (e) => {
  if (e.target.id !== "find") return;
  ui.find = e.target.value;
  document.getElementById("groups").innerHTML = list();
});
desk.addEventListener("change", render);
addEventListener("hashchange", () => { ui.page = ""; ui.open = ""; ui.find = ""; render(); });
render();
