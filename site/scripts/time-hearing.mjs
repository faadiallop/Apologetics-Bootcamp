import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const RATE = 16000, FRAME_MS = 80, FRAME = RATE * FRAME_MS / 1000;
const DETECTOR_LEAD_IN_MS = 400;
export const PAUSE_MS = 600;
const MORE_MS = 2000;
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

export function speechSpans(pcm) {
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
    else if (start >= 0 && (f - lastLoud) * FRAME_MS >= PAUSE_MS) { out.push([start * FRAME_MS, (lastLoud + 1) * FRAME_MS]); start = -1; }
  });
  if (start >= 0) out.push([start * FRAME_MS, (lastLoud + 1) * FRAME_MS]);
  return out;
}

const bytesOf = (pcm, fromMs, toMs) => {
  const a = pcm.slice(Math.max(0, Math.floor((fromMs - DETECTOR_LEAD_IN_MS) * RATE / 1000)), Math.floor(toMs * RATE / 1000));
  return new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
};

export async function whisper(pcm, { base, token }) {
  const parts = speechSpans(pcm);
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
    if (heard.text && heard.complete && (last || back < parts[i + 1][0])) { cut = !last; doneAt = back; break; }
    if (last) doneAt = Math.max(back, detected + MORE_MS);
  }
  const lastWord = parts[parts.length - 1][1];
  return { waitMs: Math.round(doneAt - lastWord), text: words.join(" "), cut };
}

const LAST_SENTENCE_MS = 4000, KEEP_ALIVE_AFTER_MS = 3000;

export async function streamed(pcm, { base, token }, aheadMs = 0) {
  const parts = speechSpans(pcm);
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
  if (aheadMs) {
    const opened = performance.now();
    while (performance.now() - opened < aheadMs) {
      await sleep(FRAME_MS);
      if (performance.now() - opened >= KEEP_ALIVE_AFTER_MS && ws.readyState === WebSocket.OPEN) ws.send(new Int16Array(FRAME).buffer);
    }
  }
  const listeningLeadMs = 300;
  const t0 = performance.now();
  let answer = null;
  heard.then((m) => { answer = { ...m, at: performance.now() - t0 - listeningLeadMs }; });
  const silence = new Int16Array(FRAME);
  for (let f = 0; !answer && f < (pcm.length / FRAME) + (listeningLeadMs + 8000) / FRAME_MS; f++) {
    await sleep(t0 + f * FRAME_MS - performance.now());
    const audioMs = f * FRAME_MS - listeningLeadMs;
    const chunk = audioMs < 0 || audioMs * RATE / 1000 >= pcm.length ? silence
      : pcm.slice(Math.floor(audioMs * RATE / 1000), Math.floor(audioMs * RATE / 1000) + FRAME);
    if (ws.readyState === WebSocket.OPEN) ws.send(chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength));
  }
  await heard;
  try { ws.close(); } catch {}
  if (!answer || answer.type !== "heard") return { waitMs: null, text: `(${answer ? answer.type : "nothing"})`, cut: false };
  return { waitMs: Math.round(answer.at - lastWord), text: answer.text, cut: answer.at < lastWord };
}

async function main() {
  const [folder, roundsArg = "2", base = "http://127.0.0.1:8787", pathsArg = "whisper,streamed,ahead"] = process.argv.slice(2);
  const only = pathsArg.split(",");
  if (!folder) { console.error("usage: node scripts/time-hearing.mjs <folder of .wav clips> [rounds] [base URL]"); process.exit(2); }
  const token = readFileSync(new URL("../.dev.vars", import.meta.url), "utf8")
    .split(/\r?\n/).find((l) => l.startsWith("OWNER_TOKEN="))?.slice("OWNER_TOKEN=".length).trim().replace(/^"|"$/g, "");
  if (!token) { console.error("no OWNER_TOKEN in .dev.vars"); process.exit(2); }
  const server = { base, token };

  const clips = readdirSync(folder).filter((f) => f.endsWith(".wav")).sort();
  const rows = [];
  for (let round = 1; round <= Number(roundsArg); round++) {
    for (const clip of clips) {
      const pcm = pcmOf(join(folder, clip));
      const ahead = (pcm) => streamed(pcm, server, LAST_SENTENCE_MS);
      const paths = [["whisper", whisper], ["streamed", streamed], ["ahead", ahead]].filter(([p]) => only.includes(p));
      const order = round % 2 ? paths : [...paths].reverse();
      for (const [path, fn] of order) {
        const r = await fn(pcm, server).catch((e) => ({ waitMs: null, text: "(failed: " + e.message + ")", cut: false }));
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
}

if (import.meta.filename === process.argv[1]) await main();
