// Fixture data only: the server side (counting sittings, the caps) is not built in a prototype.
const GROUPS = [["islam","Islam"],["jehovahs-witnesses","Jehovah's Witnesses"],["jewish-people","Judaism"],["atheism","Atheism"],["icon-veneration","Icon veneration"]];
const NAME = Object.fromEntries(GROUPS);
// The topics each group's recorded material covers (sops/20-response-bank-*.md).
const TOPICS = {
  "islam": ["Was the Bible changed?", "Does the Qur'an confirm the Gospel?", "Was Jesus crucified?"],
  "jehovahs-witnesses": ["The Memorial bread and wine", "Eating his flesh (John 6)", "Who are the anointed?"],
  "jewish-people": ["Who is the servant of Isaiah 53?", "Is Jesus the Messiah?"],
  "atheism": ["Logic and reason", "Right and wrong", "The order of nature"],
  "icon-veneration": ["Veneration or worship?", "What the councils command", "Exodus 20 and images"],
};
const TRAINING = { "islam": { line: "Street ready · practice full conversations", next: "A full conversation with a new member" }, "atheism": { line: "Stage 2 of 5 · Know them", next: "The premises: say them back from memory" } };
const state = { left: Number(new URLSearchParams(location.search).get("left") ?? 2), month: 28, group: "islam", topic: "any" };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const icon = (n, cls = "") => `<svg class="icon ${cls}"><use href="#i-${n}"/></svg>`;
const sittingsText = () => state.left > 0 ? `${state.left} of 2 sittings left today · ${state.month} this month` : `Today's sittings are used · they open at 12:00 AM`;
const shutCard = () => `<div class="banner shut">${icon("clock")}<div><b>Today's two sittings are used</b><span>Training and practice open at 12:00 AM. You can still look at your progress.</span></div></div>`;
function start(kind, g, topic) {
  if (state.left <= 0) return;
  state.left -= 1; state.month -= 1;
  const what = kind === "practice" ? `a practice conversation · ${NAME[g]} · ${topic === "any" ? "any topic" : topic}` : `a training sitting · ${NAME[g]}`;
  const n = $("note"); n.hidden = false;
  n.textContent = `Would start ${what}. Sittings left today: ${state.left}.`;
  render();
}
const topicPicks = (g, name = "topic", cls = "picks") => `<fieldset class="${cls}"><legend>What should the member raise?</legend>
  ${["any", ...TOPICS[g]].map((t) => `<label><input type="radio" name="${name}" value="${esc(t)}" ${state.topic === t ? "checked" : ""}><span>${t === "any" ? "Any topic (surprise me)" : esc(t)}</span></label>`).join("")}</fieldset>`;
document.addEventListener("change", (e) => { if (e.target.name === "topic") state.topic = e.target.value; if (e.target.name === "pgroup") { state.group = e.target.value; state.topic = "any"; render(); } });
const startBtn = (kind, g, label) => state.left > 0
  ? `<button class="btn ${kind === "practice" ? "primary" : "inverse"} wide" type="button" data-start="${kind}" data-group="${g}">${icon("mic")}<span>${label}</span></button>`
  : `<button class="btn wide" type="button" aria-disabled="true">${icon("lock")}<span>${label} · Opens at 12:00 AM</span></button>`;
document.addEventListener("click", (e) => { const b = e.target.closest("[data-start]"); if (b) start(b.dataset.start, b.dataset.group, state.topic); });
const groupRow = (g, href = "#") => {
  const t = TRAINING[g];
  return t ? `<li><a class="group" href="${href}" data-row="${g}"><div class="top"><span class="name">${NAME[g]}</span>${g === "islam" ? '<span class="chip current">Active</span>' : ""}</div><div class="sub">${esc(t.line)}</div></a></li>`
    : `<li><a class="group compact" href="${href}" data-row="${g}"><span class="name">${NAME[g]}</span><span class="state">Not started${icon("next", "s16")}</span></a></li>`;
};
const head = (extra = "") => `<div class="home-head"><p class="mono">Saturday, 19 December</p><p class="mono">${sittingsText()}</p>${extra}<h1 style="margin-top:4px">Boot camp</h1></div>`;
