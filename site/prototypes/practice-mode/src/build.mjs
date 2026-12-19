import fs from "node:fs";
const src = fs.readFileSync(process.argv[2], "utf8").split("\n");
const css = src.slice(16, 358).join("\n");           // lines 17-358: the site's own styles
const sprite = src.slice(362, 377).join("\n");        // lines 362-378: its icons
const head = (title) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
${css}
/* prototype additions */
body{min-height:100vh}
.proto-note{position:fixed;left:0;right:0;bottom:0;background:var(--ink);color:#fff;padding:12px 20px;font:500 14px/1.4 var(--sans);z-index:9}
.proto-note[hidden]{display:none}
.seg{display:grid;grid-template-columns:1fr 1fr;background:rgba(255,255,255,.45);border-radius:14px;padding:4px;gap:4px}
.seg button{min-height:44px;border:0;border-radius:10px;background:transparent;font:600 15px/1 var(--sans);color:var(--ink);cursor:pointer}
.seg button[aria-pressed="true"]{background:#fff;box-shadow:0 1px 2px rgba(10,22,40,.15)}
.picks{display:flex;flex-wrap:wrap;gap:8px;border:0;margin:0;padding:0}
.picks legend{font:500 12px/1.3 var(--mono);letter-spacing:.06em;text-transform:uppercase;margin-bottom:8px;padding:0}
.picks label{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border-radius:22px;background:rgba(255,255,255,.6);box-shadow:inset 0 0 0 1px rgba(10,22,40,.15);font:500 14px/1.2 var(--sans);cursor:pointer}
.picks input{position:absolute;opacity:0;width:1px;height:1px}
.picks input:checked+span{font-weight:700}
.picks label:has(input:checked){background:var(--ink);color:#fff;box-shadow:none}
.picks label:has(input:focus-visible){outline:3px solid var(--ink);outline-offset:3px}
.list-picks{display:flex;flex-direction:column;gap:8px;border:0;margin:0;padding:0}
.list-picks label{display:flex;align-items:center;gap:12px;min-height:52px;padding:0 14px;border-radius:14px;background:var(--s1);border:1px solid var(--s1-edge);font:500 15px/1.3 var(--sans);cursor:pointer}
.list-picks label:has(input:checked){border:2px solid var(--ink)}
.list-picks input{width:20px;height:20px;accent-color:var(--ink)}
.dots{display:inline-flex;gap:6px;align-items:center}
.dots i{width:12px;height:12px;border-radius:50%;background:var(--ink);display:inline-block}
.dots i.used{background:transparent;box-shadow:inset 0 0 0 2px var(--ink)}
.stack{display:flex;flex-direction:column;gap:12px}
.proto-home{display:flex;flex-direction:column;gap:16px;padding:24px 20px 96px;max-width:640px;margin:0 auto}
</style></head><body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true">
${sprite}
</svg>`;
const shared = fs.readFileSync("shared.js", "utf8");
for (const v of ["a", "b", "c", "b2", "d", "e"]) {
  const body = fs.readFileSync(`${v}.js`, "utf8");
  const title = { d: "Version D: two doors on home", e: "Version E: a bottom bar", b2: "Version B, settled", a: "Version A: Practice card on home", b: "Version B: Train or Practice switch", c: "Version C: Practice inside each group" }[v];
  fs.writeFileSync(`out/${v}.html`, `${head(title)}
<div id="app" class="proto-home"></div>
<p id="note" class="proto-note" role="status" hidden></p>
<script>
${shared}
${body}
render();
</script></body></html>`);
}
