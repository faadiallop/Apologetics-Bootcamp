// Builds mock.html from the site's own page (its styles and icons), mock.css and mock.js.
// Run in src/: node build.mjs ../../../public/index.html
import fs from "node:fs";
const site = fs.readFileSync(process.argv[2] ?? "../../../public/index.html", "utf8");
const style = site.slice(site.indexOf("<style>") + 7, site.indexOf("</style>"));
const sprite = site.slice(site.indexOf('<svg width="0"'), site.indexOf("</svg>", site.indexOf('<svg width="0"')) + 6);
const out = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Practice page mock-up</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>${style}
/* ---- The mock-up's own rules, after the site's ---- */
${fs.readFileSync("mock.css", "utf8")}
</style></head><body>
${sprite}
<div id="app"></div>
<script>
${fs.readFileSync("mock.js", "utf8")}
</script></body></html>
`;
fs.writeFileSync("../mock.html", out);
console.log("wrote mock.html", out.length);
