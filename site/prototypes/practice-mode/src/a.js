// Version A: one home screen, a practice card above the training list.
function render() {
  const g = state.group;
  $("app").innerHTML = `${head()}
  ${state.left <= 0 ? shutCard() : ""}
  <section class="surface card-pad stack" aria-labelledby="pt">
    <h2 id="pt" style="font:700 20px/1.2 var(--sans)">Practice a conversation</h2>
    <p class="small" style="color:var(--muted)">Talk with a member of a group, your way. Short coaching at the end; nothing counts toward progress.</p>
    <fieldset class="picks"><legend>Group</legend>${GROUPS.map(([id, n]) => `<label><input type="radio" name="pgroup" value="${id}" ${id === g ? "checked" : ""}><span>${n}</span></label>`).join("")}</fieldset>
    ${topicPicks(g)}
    ${startBtn("practice", g, "Start practice")}
  </section>
  <section class="stack" aria-labelledby="tt"><h2 id="tt" style="font:700 20px/1.2 var(--sans)">Training</h2>
    <ul id="groups" style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px">${GROUPS.map(([id]) => groupRow(id)).join("")}</ul>
    <div class="ink-card stack"><p class="small"><span class="eyebrow" style="display:block;margin-bottom:2px">Next up · Islam</span>${esc(TRAINING.islam.next)}</p>${startBtn("training", "islam", "Continue by voice")}</div>
  </section>`;
}
