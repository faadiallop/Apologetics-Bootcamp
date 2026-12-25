// Temporary: serves the page as it is on this branch (8201) and as it was (8202), with the site's answers stood in for.
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process";
const PUB = "site/public", T = { ".js": "text/javascript", ".wasm": "application/wasm", ".html": "text/html" };
const old = execFileSync("git", ["show", process.env.OLD + ":site/public/index.html"], { maxBuffer: 1e8 }).toString();
const stub = (graphics) => `<script>window.vad = { MicVAD: { new: async () => ({}) } };
localStorage.setItem("invite-code", "x"); localStorage.setItem("home-side", "train");
${graphics ? `Object.defineProperty(navigator, "gpu", { configurable: true, value: { requestAdapter: async () => ({}) } });` : ""}</script>`;
for (const [port, isNew] of [[8201, true], [8202, false]]) http.createServer((q, r) => {
  const u = new URL(q.url, "http://x"), p = path.posix.normalize(u.pathname), h = {};
  if (isNew) { h["cross-origin-embedder-policy"] = "credentialless"; if (p === "/") h["cross-origin-opener-policy"] = "same-origin"; }
  if (p.startsWith("/api/")) { r.writeHead(200, { "content-type": "application/json" }); return r.end(JSON.stringify(p === "/api/status" ? { name: "Sam", allowance: true } : { groups: {} })); }
  if (p === "/") {
    r.writeHead(200, { ...h, "content-type": "text/html" });
    const html = isNew ? fs.readFileSync(PUB + "/index.html", "utf8") : old;
    return r.end(html.replace(/<script src="https:\/\/cdn\.jsdelivr[^>]*><\/script>/g, "").replace("<head>", "<head>" + stub(!u.searchParams.has("own"))));
  }
  const f = path.join(PUB, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { ...h, "content-type": T[path.extname(f)] ?? "text/plain" }); fs.createReadStream(f).pipe(r);
}).listen(port);
