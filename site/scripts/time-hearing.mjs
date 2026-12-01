// Time the two ways the site hears the trainee, on the same recorded answers, against a running copy
// of the site (wrangler dev with HEARING set to "flux", so that both routes are open):
//
//   node scripts/time-hearing.mjs <folder of .wav clips> [rounds] [base URL] [paths, e.g. streamed,ahead]
//
// Each clip is 16-bit mono audio at 16 kHz. It is played to each path in real time, as the page would
// send it, and the script reports how long after his last word each path hands the page his answer,
// what it heard, and whether it cut him off at a pause mid-answer.
// - Whisper (POST /api/listen): the page's voice detector ends a piece after 0.6 s of quiet; each piece
//   is heard in order; the answer goes when the last piece is heard and judged finished, or 2 s after
//   his last word otherwise (MORE_MS in public/index.html).
// - Streamed (WebSocket /api/listen-stream): his voice is sent in 80 ms pieces as he speaks, then
//   quiet, until the site says it has heard him. The socket opens as the coach starts listening.
// - Ahead: the same, but the socket opens LAST_SENTENCE_MS before he starts, as the coach begins his
//   last sentence, and silence is sent after 3 s to keep it open, as public/index.html does.
// The owner token is read from .dev.vars beside this folder and never printed. Streamed audio is
// billed at $0.0077 a minute; a run of six clips, twice, costs about two cents.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const [folder, roundsArg = "2", base = "http://127.0.0.1:8787", pathsArg = "whisper,streamed,ahead"] = process.argv.slice(2);
const only = pathsArg.split(",");
if (!folder) { console.error("usage: node scripts/time-hearing.mjs <folder of .wav clips> [rounds] [base URL]"); process.exit(2); }
const token = readFileSync(new URL("../.dev.vars", import.meta.url), "utf8")
  .split(/\r?\n/).find((l) => l.startsWith("OWNER_TOKEN="))?.slice("OWNER_TOKEN=".length).trim().replace(/^"|"$/g, "");
if (!token) { console.error("no OWNER_TOKEN in .dev.vars"); process.exit(2); }

const RATE = 16000, FRAME = 1280;            // 80 ms
const PAUSE_MS = 600, MORE_MS = 2000;         // as public/index.html
const VOICED = 0.02;
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

function pcmOf(path) {
  const b = readFileSync(path);
  let i = 12;
  while (i < b.length - 8) {
    const id = b.toString("ascii", i, i + 4), size = b.readUInt32LE(i + 4);
    if (id === "data") return new Int16Array(b.buffer.slice(b.byteOffset + i + 8, b.byteOffset + i + 8 + size));
    i += 8 + size + (size % 2);
  }
  throw new Error("no audio in " + path);
}

// Spans of speech, in ms from the clip's start, split where it is quiet for PAUSE_MS or longer.
function spans(pcm) {
  const voiced = [];
  for (let f = 0; f * FRAME < pcm.length; f++) {
    let loud = 0;
    for (let j = f * FRAME; j < Math.min(pcm.length, (f + 1) * FRAME); j++) loud = Math.max(loud, Math.abs(pcm[j]) / 32768);
    voiced.push(loud >= VOICED);
  }
  const out = [];
  let start = -1, lastLoud = -1;
  voiced.forEach((v, f) => {
    if (v) { if (start < 0) start = f; lastLoud = f; }
    else if (start >= 0 && (f - lastLoud) * 80 >= PAUSE_MS) { out.push([start * 80, (lastLoud + 1) * 80]); start = -1; }
  });
  if (start >= 0) out.push([start * 80, (lastLoud + 1) * 80]);
  return out;
}

const bytesOf = (pcm, fromMs, toMs) => {
  const a = pcm.slice(Math.max(0, Math.floor((fromMs - 400) * RATE / 1000)), Math.floor(toMs * RATE / 1000));   // 0.4 s before, as the detector keeps
  return new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
};

async function whisper(pcm) {
  const parts = spans(pcm);
  const t0 = performance.now();
  const at = (ms) => sleep(t0 + ms - performance.now());
  const words = [];
  let cut = false, doneAt = null;
  for (let i = 0; i < parts.length; i++) {
    const [from, to] = parts[i];
    const detected = to + PAUSE_MS;
    await at(detected);
    const res = await fetch(base + "/api/listen", {
      method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/octet-stream" }, body: bytesOf(pcm, from, to),
    });
    const heard = await res.json();
    const back = performance.now() - t0;
    if (heard.text) words.push(heard.text);
    const last = i === parts.length - 1;
    // Judged finished and back before he spoke again: the page would send what it has.
    if (heard.text && heard.complete && (last || back < parts[i + 1][0])) { cut = !last; doneAt = back; break; }
    if (last) doneAt = Math.max(back, detected + MORE_MS);
  }
  const lastWord = parts[parts.length - 1][1];
  return { waitMs: Math.round(doneAt - lastWord), text: words.join(" "), cut };
}

const LAST_SENTENCE_MS = 4000, AHEAD_QUIET_MS = 3000;

async function streamed(pcm, aheadMs = 0) {
  const parts = spans(pcm);
  const lastWord = parts[parts.length - 1][1];
  const ws = new WebSocket(base.replace(/^http/, "ws") + "/api/listen-stream");
  ws.binaryType = "arraybuffer";
  const heard = new Promise((resolve) => {
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type !== "speech") resolve(m);
    };
    ws.onclose = () => resolve({ type: "closed" });
  });
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error("could not open the stream")); });
  ws.send(JSON.stringify({ token, session_id: "time-hearing" }));
  // Opened ahead: the coach is still speaking, and silence keeps the socket open after 3 s.
  if (aheadMs) {
    const opened = performance.now();
    while (performance.now() - opened < aheadMs) {
      await sleep(80);
      if (performance.now() - opened >= AHEAD_QUIET_MS && ws.readyState === WebSocket.OPEN) ws.send(new Int16Array(FRAME).buffer);
    }
  }
  // The coach is listening a moment before he speaks.
  const lead = 300;
  const t0 = performance.now();
  let answer = null;
  heard.then((m) => { answer = { ...m, at: performance.now() - t0 - lead }; });
  const silence = new Int16Array(FRAME);
  for (let f = 0; !answer && f < (pcm.length / FRAME) + (lead + 8000) / 80; f++) {
    await sleep(t0 + f * 80 - performance.now());
    const audioMs = f * 80 - lead;
    const chunk = audioMs < 0 || audioMs * RATE / 1000 >= pcm.length ? silence
      : pcm.slice(Math.floor(audioMs * RATE / 1000), Math.floor(audioMs * RATE / 1000) + FRAME);
    if (ws.readyState === WebSocket.OPEN) ws.send(chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength));
  }
  await heard;
  try { ws.close(); } catch {}
  if (!answer || answer.type !== "heard") return { waitMs: null, text: `(${answer ? answer.type : "nothing"})`, cut: false };
  return { waitMs: Math.round(answer.at - lastWord), text: answer.text, cut: answer.at < lastWord };
}

const clips = readdirSync(folder).filter((f) => f.endsWith(".wav")).sort();
const rows = [];
for (let round = 1; round <= Number(roundsArg); round++) {
  for (const clip of clips) {
    const pcm = pcmOf(join(folder, clip));
    // The two paths alternate, so neither has the quieter minute to itself.
    const ahead = (pcm) => streamed(pcm, LAST_SENTENCE_MS);
    const paths = [["whisper", whisper], ["streamed", streamed], ["ahead", ahead]].filter(([p]) => only.includes(p));
    const order = round % 2 ? paths : [...paths].reverse();
    for (const [path, fn] of order) {
      const r = await fn(pcm).catch((e) => ({ waitMs: null, text: "(failed: " + e.message + ")", cut: false }));
      rows.push({ round, clip, path, ...r });
      console.log(`${round} ${clip.padEnd(24)} ${path.padEnd(8)} wait ${String(r.waitMs ?? "-").padStart(5)} ms${r.cut ? "  CUT OFF" : ""}  "${r.text}"`);
      await sleep(1500);
    }
  }
}
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
for (const path of only) {
  const mine = rows.filter((r) => r.path === path);
  const waits = mine.map((r) => r.waitMs).filter((x) => x !== null);
  console.log(`${path}: median wait ${median(waits)} ms, longest ${Math.max(...waits)} ms, ${mine.filter((r) => r.cut).length} cut off, ${mine.length - waits.length} failed, of ${mine.length}`);
}
