// Builds desk.html from the phone version's built page (its site styles and icons), desk.css, shared.js and desk.js.
import fs from "node:fs";
const e = fs.readFileSync("../e.html", "utf8");
const headEnd = e.indexOf("</style></head><body>");
const spriteStart = e.indexOf("<svg width=\"0\"");
const spriteEnd = e.indexOf("</svg>\n<div id=\"app\"") + 6;
const head = e.slice(0, headEnd).replace(/<title>[^<]*<\/title>/, "<title>Desktop: practice mode</title>");
const out = `${head}
${fs.readFileSync("desk.css", "utf8")}
</style></head><body>
${e.slice(spriteStart, spriteEnd)}
<div id="app"></div>
<p id="note" class="proto-note" role="status" hidden></p>
<script>
${fs.readFileSync("shared.js", "utf8")}
${fs.readFileSync("desk.js", "utf8")}
render();
</script></body></html>
`;
fs.writeFileSync("../desk.html", out);
