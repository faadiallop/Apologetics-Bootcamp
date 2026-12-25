// Temporary: serves the page as it is on this branch (8201) and as it was (8202), with the site's answers stood in for.
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process";
const PUB = "site/public", T = { ".js": "text/javascript", ".wasm": "application/wasm", ".html": "text/html" };
const old = execFileSync("git", ["show", process.env.OLD + ":site/public/index.html"], { maxBuffer: 1e8 }).toString();
const stub = (graphics) => `<script>
{ const at = performance.now(), q = new URLSearchParams(location.search), said = window.__log = [];
  const log = (...m) => said.push([Math.round(performance.now() - at) / 1000, ...m].join(" "));
  document.addEventListener("visibilitychange", () => log("hidden:", document.hidden)); addEventListener("error", (e) => log("error:", e.message)); addEventListener("unhandledrejection", (e) => log("rejected:", e.reason));
  for (const k of ["warn", "error", "log"]) { const was = console[k]; console[k] = (...m) => { log(k + ":", ...m); was.apply(console, m); }; }
  window.importVoice = async (url) => { log("import"); const m = await import(url); return { PhononTTS: { load: async (o) => {
    if (q.has("nogpu") && o.device === "webgpu") throw new Error("skipped");
    if (q.has("threads")) o = { ...o, threads: Number(q.get("threads")) };
    log("load", o.device, o.threads); const v = await m.PhononTTS.load({ ...o, onProgress: (p) => { if (p.loaded === p.total) log("file", p.file, p.cached); } }).catch((e) => { log("load threw", e.message); throw e; });
    log("loaded", v.device, v.threads, v.threadsReason);
    const synth = v.synth.bind(v); v.synth = async (...a) => { log("synth"); const s = v.stream(...a); let first; const parts = []; for await (const pcm of s) { if (!first) log("first sound", first = true); parts.push(pcm); } const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { all.set(p, i); i += p.length; } log("made", all.length / v.sampleRate, JSON.stringify((await s.done).stepMs)); return all; };
    return v; } } }; }; }
window.vad = { MicVAD: { new: async () => ({}) } };
localStorage.setItem("invite-code", "x"); localStorage.setItem("home-side", "train");
${graphics ? `Object.defineProperty(navigator, "gpu", { configurable: true, value: { requestAdapter: async () => ({}) } });` : ""}</script>`;
for (const [port, isNew] of [[8201, true], [8202, false]]) http.createServer((q, r) => {
  const u = new URL(q.url, "http://x"), p = path.posix.normalize(u.pathname), h = {};
  if (isNew) { h["cross-origin-embedder-policy"] = "credentialless"; if (p === "/") h["cross-origin-opener-policy"] = "same-origin"; }
  if (p.startsWith("/api/")) { r.writeHead(200, { "content-type": "application/json" }); return r.end(JSON.stringify(p === "/api/status" ? { name: "Sam", allowance: true } : { groups: {} })); }
  if (p === "/") {
    r.writeHead(200, { ...h, "content-type": "text/html" });
    let html = isNew ? fs.readFileSync(PUB + "/index.html", "utf8") : old;
    if (u.searchParams.has("blank")) html = html.replace("\n  decideVoice();\n}", "\n}");
    if (u.searchParams.has("cdn")) return r.end(html.replace("<head>", `<head><script>localStorage.setItem("invite-code", "x"); localStorage.setItem("home-side", "train");</script>`));
    return r.end(html.replace(/<script src="https:\/\/cdn\.jsdelivr[^>]*><\/script>/g, "").replace("<head>", "<head>" + stub(!u.searchParams.has("own"))));
  }
  const f = path.join(PUB, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { ...h, "content-type": T[path.extname(f)] ?? "text/plain" }); fs.createReadStream(f).pipe(r);
}).listen(port);
