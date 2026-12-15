// The progress panel's row for a drill, as the owner asked: rounds grouped by set: O passed in green, X failed in red, each set on a line of its own.
const mark = (r) => r === null
  ? `<span class="m todo" aria-label="to come">·</span>`
  : r ? `<span class="m pass" aria-label="passed">O</span>` : `<span class="m fail" aria-label="failed">X</span>`;
const set = (rounds, label) => `<div class="setline"><b aria-hidden="true">${label}</b><span class="set" role="group" aria-label="${label}">${[0, 1, 2].map((i) => mark(i < rounds.length ? rounds[i] : null)).join("")}</span></div>`;
export function row(title, p) {
  if (p.by === "sets" && p.cleared) return `<div class="row"><span>${title}</span><span class="st">Cleared</span></div>`; // a cleared tactic shows no sets
  if (p.by === "rounds") return `<div class="row"><span>${title}</span><span class="st">${p.inRow} of ${p.needed} in a row${p.cleared ? " · cleared" : ""}</span></div>`;
  const done = p.sets.map((s, i) => set(s, `Set ${p.sets.length - i === 1 && !p.olderSetsKept ? "just closed" : i + 1}`)).join("");
  const now = p.current.length || !p.cleared ? set(p.current, "This set") : "";
  const setNo = p.olderSetsKept ? p.sets.length + 1 : "";
  return `<div class="row col"><div class="top"><span>${title}</span><span class="st">${setNo ? `Set ${setNo} · ` : ""}round ${p.current.length + 1} of 3</span></div>
    <div class="sets">${done}${now}</div><span class="sub">${p.inRow} of 3 sets passed</span></div>`;
}
export const page = (name, rows, note) => `<!doctype html><meta charset="utf-8"><title>${name}</title>
<style>body{font:15px/1.4 Inter,system-ui,sans-serif;color:#0A1628;background:linear-gradient(180deg,#64C5FC 0%,#59BEFD 33%,#4B9EF4 67%,#3A86EB 100%);min-height:100vh;margin:0;padding:20px}.panel{width:320px;background:#fff;border-radius:14px;padding:18px;box-shadow:0 1px 3px #0002}
h2{font:700 22px/1.1 system-ui;margin:0 0 4px}.cap{color:#666;font-size:12px;margin:0 0 14px}.row{display:flex;justify-content:space-between;padding:10px 0;border-top:1px solid #eee}.col{flex-direction:column;gap:6px}
.top{display:flex;justify-content:space-between}.st{font-weight:600}.sets{display:flex;flex-direction:column;gap:6px}.setline{display:flex;align-items:center;gap:10px}.setline b{font:500 12px/1 monospace;color:#3D5573;width:44px}.set{display:inline-flex;gap:3px;padding:3px 5px;border:1px solid rgba(10,22,40,.10);border-radius:8px}
.m{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;font:700 13px/1 system-ui}.pass{background:#E7F5EC;color:#17663A;border:2px solid #2E9E55}.fail{background:#FDECEA;color:#B42318;border:2px solid #D92D20}.todo{color:#3D5573;background:rgba(10,22,40,.06)}.sub{color:#555;font-size:13px}.note{font-size:12px;color:#555;margin-top:12px}</style>
<div class="panel"><h2>Your progress</h2><p class="cap">${name}</p>${rows}<p class="note">${note}</p></div>`;
