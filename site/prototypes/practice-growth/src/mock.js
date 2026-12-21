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
const LONG = 8; // From this many groups the list gets a find box.

const V = () => (["before", "a", "b", "c"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "a");
const desk = matchMedia("(min-width: 1024px)");
const ui = { open: "", chosen: "islam", topic: "any", find: "" };
const icon = (name, cls = "") => `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const count = (g) => `${g.topics.length} topic${g.topics.length === 1 ? "" : "s"}`;
const topicName = (g) => (ui.topic === "any" ? "Any topic" : g.topics.find((t) => t.id === ui.topic)?.name || "Any topic");

// ---- Today's page, as the site draws it now ----
function oldPicks(g) {
  const all = [{ id: "any", name: "Any topic (surprise me)" }, ...g.topics];
  return `<fieldset class="picks"><legend class="small muted">What should the member raise?</legend>
    ${all.map((t) => `<label class="pick"><input type="radio" name="topic" value="${t.id}"${ui.topic === t.id ? " checked" : ""}><span>${esc(t.name)}</span></label>`).join("")}</fieldset>`;
}
const oldStart = `<button class="btn primary wide" type="button" data-act="start">${icon("mic")}<span>Start practice</span></button>`;
function today() {
  const rows = GROUPS.map((g) => desk.matches
    ? `<li><button type="button" class="group desk-row" data-act="pick" data-group="${g.id}"${ui.chosen === g.id ? ' aria-current="true"' : ""}>
      <span class="text"><span class="name">${esc(g.name)}</span><span class="sub">${count(g)}</span></span>${icon("next", "s16")}</button></li>`
    : `<li class="surface practice-group"><button type="button" class="group compact" data-act="open" data-group="${g.id}" aria-expanded="${ui.open === g.id}">
      <span class="name">${esc(g.name)}</span><span class="state">${count(g)}${icon("next", "s16")}</span></button>${ui.open === g.id ? `<div class="card-pad" style="padding-top:0">${oldPicks(g)}${oldStart}</div>` : ""}</li>`).join("");
  const g = byId[ui.chosen];
  const pane = desk.matches ? `<section id="pane" aria-labelledby="pane-title"><div><p class="eyebrow">Practice</p><h2 id="pane-title" tabindex="-1">${esc(g.name)}</h2>
      <p class="small muted" style="margin-top:6px">A member of this group talks with you about one topic. Short coaching at the end.</p></div>${oldPicks(g)}
      <div class="pane-actions">${oldStart}<p class="caption muted">Nothing here counts toward your training.</p></div></section>` : "";
  return shell(`<h2 id="choose-title" tabindex="-1">Choose a group to practice</h2>
    ${desk.matches ? "" : `<p class="small muted">Tap a group to pick a topic and start. Nothing here counts toward your training.</p>`}
    <div class="list-pane"><ul id="groups" aria-labelledby="choose-title">${rows}</ul>${pane}</div>`);
}

// ---- The reworked versions ----
function topics(g) {
  const all = [{ id: "any", name: "Any topic", hint: "The member picks one. Good for a surprise." }, ...g.topics];
  return `<fieldset class="opts"><legend>What should the member raise?</legend><div class="list">
    ${all.map((t) => `<label class="opt"><input type="radio" name="topic" value="${t.id}"${ui.topic === t.id ? " checked" : ""}><span>${esc(t.name)}${t.hint ? `<span class="hint">${t.hint}</span>` : ""}</span></label>`).join("")}</div></fieldset>`;
}
const bar = (g, cls = "") => `<div class="action-bar ${cls}"><span class="what" id="what">${esc(g.name)} · ${esc(topicName(g))}</span>
  <button class="btn primary wide" type="button" data-act="start">${icon("mic")}<span>Start practice</span></button></div>`;
const shown = () => GROUPS.filter((g) => !ui.find.trim() || g.name.toLowerCase().includes(ui.find.trim().toLowerCase()));
function rows() {
  const gs = shown();
  if (!gs.length) return `<li class="empty"><b>No group matches “${esc(ui.find)}”</b><button class="link" type="button" data-act="clear">Show all groups</button></li>`;
  const v = V();
  return gs.map((g) => {
    const on = desk.matches && ui.chosen === g.id;
    const act = desk.matches ? "pick" : v === "c" ? "open" : "go";
    const exp = !desk.matches && v === "c" ? ` aria-expanded="${ui.open === g.id}"` : "";
    const inline = !desk.matches && v === "c" && ui.open === g.id ? `<div class="inline-topics">${topics(g)}</div>` : "";
    return `<li><button type="button" class="row" data-act="${act}" data-group="${g.id}"${on ? ' aria-current="true"' : ""}${exp}>
      <span class="text"><span class="name">${esc(g.name)}</span><span class="sub">${count(g)}</span></span>${icon("next", "s16")}</button>${inline}</li>`;
  }).join("");
}
function list() {
  const find = GROUPS.length >= LONG ? `<div class="find"><label for="find">Find a group</label><input id="find" type="search" autocomplete="off" value="${esc(ui.find)}">
    ${ui.find ? `<button class="clear" type="button" data-act="clear" aria-label="Clear">${icon("x", "s18")}</button>` : ""}</div>` : "";
  return `<div class="side-col"><div class="list-head"><h2 id="choose-title" tabindex="-1">Choose a group to practice</h2>
    <p class="count">${GROUPS.length} groups. Nothing here counts toward your training.</p></div>${find}
    <ul id="groups" aria-labelledby="choose-title">${rows()}</ul></div>`;
}
function reworked() {
  const v = V();
  if (desk.matches) {
    const g = byId[ui.chosen];
    return shell(`<div class="list-pane">${list()}<section id="pane" aria-labelledby="pane-title">
      <div class="pane-top"><p class="eyebrow">Practice · ${count(g)}</p><h2 id="pane-title" tabindex="-1">${esc(g.name)}</h2>
        <p class="small muted" style="margin-top:6px">A member of this group talks with you about one topic, then short coaching.</p></div>
      <div class="pane-scroll">${topics(g)}</div>${bar(g)}</section></div>`);
  }
  if (v === "a" && ui.open) {
    const g = byId[ui.open];
    return `<main class="group-page" aria-labelledby="page-title"><div class="top"><button class="back" type="button" data-act="back">${icon("back")}<span>Groups</span></button></div>
      <div class="body"><div><p class="eyebrow">Practice · ${count(g)}</p><h1 id="page-title" tabindex="-1" style="margin-top:4px">${esc(g.name)}</h1>
        <p class="small muted" style="margin-top:8px">A member of this group talks with you about one topic, then short coaching.</p></div>${topics(g)}</div>${bar(g)}</main>`;
  }
  let extra = "";
  if (v === "b" && ui.open) {
    const g = byId[ui.open];
    extra = `<div class="scrim" data-act="back"></div><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title"><div class="handle" aria-hidden="true"></div>
      <div class="sheet-top"><div><p class="eyebrow">Practice · ${count(g)}</p><h2 id="sheet-title" tabindex="-1" style="font-size:22px;margin-top:2px">${esc(g.name)}</h2></div>
      <button class="close" type="button" data-act="back" aria-label="Close">${icon("x")}</button></div>
      <div class="sheet-body">${topics(g)}</div>${bar(g)}</div>`;
  }
  if (v === "c" && ui.open) extra = bar(byId[ui.open], "float-bar");
  return shell(list(), extra, v === "c" && ui.open);
}

function shell(inner, extra = "", float = false) {
  const sides = (tabs) => [["train", "Training", "chart"], ["practice", "Practice", "mic"]].map(([id, name, sign]) => {
    const on = id === "practice";
    return `<button type="button"${on ? ' aria-current="page"' : ""}>${icon(sign)}<span>${name}</span>${tabs && on ? '<span class="mark" aria-hidden="true"></span>' : ""}</button>`;
  }).join("");
  return `<div id="choose" class="view">
    <nav id="side" aria-label="Sections"${desk.matches ? "" : " hidden"}><p class="eyebrow brand">Apologetics Boot Camp</p><div class="items">${sides(false)}</div></nav>
    <div class="home${float ? " has-float" : ""}">
      <div class="home-head"><p class="mono">Sunday 21 December</p><h1 style="margin-top:4px">Boot camp</h1></div>
      ${inner}
      <p class="sample">Sample groups and topics, to test the layout.</p>
    </div>
    <nav id="bar" aria-label="Sections"${desk.matches ? " hidden" : ""}>${sides(true)}</nav></div>${extra}`;
}

function render(focus) {
  const v = V();
  document.documentElement.className = v === "before" ? "" : "fixed new";
  document.getElementById("app").innerHTML = v === "before" ? today() : reworked();
  if (focus) document.querySelector(focus)?.focus({ preventScroll: !/title/.test(focus) });
}
const close = () => { const was = ui.open; ui.open = ""; render(`[data-group="${was}"]`); };

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act, g = el.dataset.group;
  if (act === "open") { ui.open = ui.open === g ? "" : g; ui.topic = "any"; render(`[data-group="${g}"]`); }
  if (act === "go") { ui.open = g; ui.topic = "any"; if (V() === "a") scrollTo(0, 0); render(V() === "a" ? "#page-title" : "#sheet-title"); }
  if (act === "back") close();
  if (act === "pick") { ui.chosen = g; ui.topic = "any"; render(`[data-group="${g}"]`); }
  if (act === "clear") { ui.find = ""; render("#find"); }
  if (act === "start") el.querySelector("span").textContent = "Starts here (not built in the mock-up)";
});
document.addEventListener("change", (e) => {
  if (e.target.name !== "topic") return;
  ui.topic = e.target.value;
  const g = byId[desk.matches ? ui.chosen : ui.open];
  const what = document.getElementById("what");
  if (g && what) what.textContent = `${g.name} · ${topicName(g)}`;
});
document.addEventListener("input", (e) => {
  if (e.target.id !== "find") return;
  ui.find = e.target.value;
  document.getElementById("groups").innerHTML = rows();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && V() === "b" && ui.open && !desk.matches) close(); });
desk.addEventListener("change", () => render());
addEventListener("hashchange", () => { ui.open = ""; ui.find = ""; render(); });
render();
