import { createRequire } from "node:module";
import { createServer } from "node:http";
import { execFileSync, spawn } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { relay } from "../../site/src/stream.ts";

const site = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "site");
const { _android: android } = createRequire(join(site, "rounds", "package.json"))("playwright");
const LIVE = "https://bootcamp-site.bootcamp-site.workers.dev/";
const OUT = "phone-out";
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...args) => execFileSync("adb", args, { encoding: "utf8", maxBuffer: 1 << 26 });
const shot = (name) => writeFileSync(join(OUT, name + ".png"), execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 1 << 26 }));

const results = {};
async function step(name, run) {
  const began = Date.now();
  let r;
  try { r = await run(); } catch (e) { r = { ok: false, error: String(e.message).slice(0, 600) }; }
  results[name] = { ...r, seconds: Math.round((Date.now() - began) / 1000) };
  try { shot(name); } catch {}
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${name}  ${JSON.stringify(results[name])}`);
}

// What is on the phone's screen outside the page: Android's and Chrome's own buttons.
async function tapNative(pattern, tries = 8) {
  for (let i = 0; i < tries; i++) {
    let xml = "";
    try { adb("shell", "uiautomator", "dump", "/sdcard/ui.xml"); xml = adb("shell", "cat", "/sdcard/ui.xml"); } catch {}
    for (const node of xml.match(/<node [^>]*>/g) ?? []) {
      const label = /text="([^"]*)"/.exec(node)?.[1] || /content-desc="([^"]*)"/.exec(node)?.[1] || "";
      const box = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node);
      if (!pattern.test(label) || !box) continue;
      const [x1, y1, x2, y2] = box.slice(1).map(Number);
      adb("shell", "input", "tap", String((x1 + x2) >> 1), String((y1 + y2) >> 1));
      return label;
    }
    await sleep(700);
  }
  return null;
}

const RATE = 16000;
function wav(name, pcm) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  writeFileSync(join(OUT, name + ".wav"), Buffer.concat([h, pcm]));
}
// Loudness each 50 ms.
function loudness(pcm) {
  const n = RATE / 20, out = [];
  for (let at = 0; at + n * 2 <= pcm.length; at += n * 2) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += (pcm.readInt16LE(at + i * 2) / 32768) ** 2;
    out.push(Math.sqrt(sum / n));
  }
  return out;
}
// How closely the rise and fall of one sound follows another, at the best offset (1 is the same).
function match(sound, whole) {
  let best = 0;
  for (let at = 0; at + sound.length <= whole.length; at++) {
    const b = whole.slice(at, at + sound.length);
    const ma = sound.reduce((x, y) => x + y) / sound.length, mb = b.reduce((x, y) => x + y) / b.length;
    let ab = 0, aa = 0, bb = 0;
    sound.forEach((v, i) => { ab += (v - ma) * (b[i] - mb); aa += (v - ma) ** 2; bb += (b[i] - mb) ** 2; });
    if (aa && bb) best = Math.max(best, ab / Math.sqrt(aa * bb));
  }
  return Math.round(best * 100) / 100;
}
const peak = (levels) => Math.round(Math.max(0, ...levels) * 1000) / 1000;
// What the sound device `source` hears while `during` runs.
async function record(source, during) {
  const p = spawn("parec", [`--device=${source}`, "--format=s16le", `--rate=${RATE}`, "--channels=1"]);
  const parts = [];
  p.stdout.on("data", (d) => parts.push(d));
  const got = await during();
  p.kill();
  return { got, pcm: Buffer.concat(parts) };
}

const SPEECH = "/tmp/speech.wav";
execFileSync("espeak-ng", ["-v", "en-us", "-s", "150", "-w", SPEECH, "How do you know it was changed? And who changed it?"]);
const say = () => new Promise((r) => spawn("paplay", ["--device=mic_in", SPEECH]).on("close", r));

const server = createServer((req, res) => {
  const p = join(site, "public", new URL(req.url, "http://x").pathname.replace(/\/$/, "/index.html"));
  if (!existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": { ".html": "text/html", ".png": "image/png", ".svg": "image/svg+xml" }[extname(p)] ?? "text/plain" });
  res.end(readFileSync(p));
}).listen(8787);
adb("reverse", "tcp:8787", "tcp:8787");
// Over adb reverse the phone reaches the runner as localhost, which Chrome counts as secure, so the microphone is allowed.
const BASE = "http://localhost:8787/index.html";

const status = { name: "Sam", owner: false, hearing: "flux", allowance: true, paused: false,
  spent_usd: { you_today: 0.4, you_month: 2, site_today: 1, site_month: 20 }, limits_usd: { you_today: 1.25, you_month: 21, site_today: 4, site_month: 105 } };
const card = { v: 1, group: "islam", started_at: "2026-11-03", stage: "foundation", beginner: true, next: "Finish the lesson on how to carry yourself.",
  lessons: [{ id: "scripture_on_error", passes_in_row: 2, passes_needed: 2 }], stopped_in: { kind: "lesson", id: "carry_yourself", progress: "part_way" },
  tactics: [], hard_tactics: [], last_round: null, on_topic: null, personas: [1, 2, 3].map((level) => ({ level, passed: false })),
  milestones: { street_ready: null, capable: null, master: null }, rapid_fire: null, real_conversations: 0, coaching: { passes_in_row: 0, trainees_debriefed: 0 },
  bridge: { gospel_in_row: 0, crossing_hits_last5: 0, full_passes: 0 }, passages: [], new_objections: [] };
const cards = { groups: { islam: { fields: card, saved_at: Date.now() - 864e5, last_turn_at: Date.now() - 864e5 },
  "jehovahs-witnesses": null, "jewish-people": null, atheism: null, "icon-veneration": null, "latter-day-saints": null } };

const [device] = await android.devices();
const phone = { model: device.model(), android: adb("shell", "getprop", "ro.build.version.release").trim(),
  chrome: /versionName=(\S+)/.exec(adb("shell", "dumpsys", "package", "com.android.chrome"))?.[1] };
console.log("Phone:", JSON.stringify(phone));
const context = await device.launchBrowser();
context.setDefaultTimeout(30_000);
const page = await context.newPage();
page.on("pageerror", (e) => console.log("  pageerror:", e.message));

await step("1-live-site", async () => {
  await page.goto(LIVE);
  await page.locator("#signin-view").waitFor();
  await sleep(1500);
  return { ok: true, title: await page.title(), screen: await page.evaluate(() => `${innerWidth}x${innerHeight}@${devicePixelRatio}`), touch: await page.evaluate(() => navigator.maxTouchPoints) };
});

await page.route(/cdn\.jsdelivr\.net/, (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
await page.route("**/api/**", (route) => {
  const path = new URL(route.request().url()).pathname;
  const body = { "/api/signin": { name: "Sam", owner: false }, "/api/status": status, "/api/cards": cards }[path];
  return route.fulfill({ status: body ? 200 : 404, contentType: "application/json", body: JSON.stringify(body ?? { error: "Not found." }) });
});

await step("2a-typing-on-the-phones-keyboard", async () => {
  await page.goto(BASE);
  await page.tap("#token");
  await sleep(1500);
  const before = await page.evaluate(() => innerHeight - visualViewport.height);
  adb("shell", "input", "text", "CODE");
  await sleep(500);
  return { ok: (await page.inputValue("#token")) === "CODE", keyboard: adb("shell", "dumpsys", "input_method").includes("mInputShown=true"), covers_px: Math.round(before) };
});
await step("2b-home", async () => {
  await page.tap("#signin > button");
  await page.locator("#choose:not(.gone) #groups [data-group]").first().waitFor();
  await sleep(1500);
  return { ok: true, groups: await page.locator("#groups [data-group]").count() };
});
await step("2c-a-groups-path", async () => {
  await page.tap('#groups [data-group="islam"]');
  await page.locator("h1", { hasText: "Your path" }).waitFor();
  await sleep(1000);
  return { ok: /Stage 1 of 5/.test(await page.locator("#page").innerText()) };
});
await step("2d-androids-back-gesture", async () => {
  adb("shell", "input", "keyevent", "KEYCODE_BACK");
  await page.locator("#choose:not(.gone) #groups [data-group]").first().waitFor();
  return { ok: true };
});

await step("3-speech-synthesis", async () => {
  const { got, pcm } = await record("speaker.monitor", () => page.evaluate(async () => {
    let voices = [];
    for (let i = 0; i < 50 && !(voices = speechSynthesis.getVoices()).length; i++) await new Promise((r) => setTimeout(r, 200));
    const u = new SpeechSynthesisUtterance("How do you know it was changed?");
    u.lang = "en-US";
    const events = [];
    const began = performance.now();
    await new Promise((r) => {
      u.onstart = () => events.push("start " + Math.round(performance.now() - began));
      u.onend = () => { events.push("end " + Math.round(performance.now() - began)); r(); };
      u.onerror = (e) => { events.push("error " + e.error); r(); };
      setTimeout(r, 20000);
      speechSynthesis.speak(u);
    });
    return { count: voices.length, english: voices.filter((v) => v.lang.startsWith("en")).map((v) => `${v.name} ${v.lang}`).slice(0, 8), events };
  }));
  wav("phone-speaks", pcm);
  return { ok: got.count > 0 && got.events.some((e) => e.startsWith("end")), ...got, loudest_heard_from_speaker: peak(loudness(pcm)) };
});

const hear = (ms) => page.evaluate(async (ms) => {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const audio = new AudioContext({ sampleRate: 16000 });
  await audio.resume();
  const url = URL.createObjectURL(new Blob(["registerProcessor('tap', class extends AudioWorkletProcessor { process(i) { if (i[0][0]) this.port.postMessage(i[0][0].slice()); return true; } })"], { type: "text/javascript" }));
  await audio.audioWorklet.addModule(url);
  const node = new AudioWorkletNode(audio, "tap");
  const out = [];
  node.port.onmessage = (e) => { for (const v of e.data) out.push(Math.max(-1, Math.min(1, v)) * 0x7fff); };
  audio.createMediaStreamSource(stream).connect(node);
  window.__hearing = true;
  await new Promise((r) => setTimeout(r, ms));
  window.__hearing = false;
  stream.getTracks().forEach((t) => t.stop());
  await audio.close();
  const bytes = new Uint8Array(new Int16Array(out).buffer);
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}, ms);

await step("4a-microphone-permission", async () => {
  const asked = hear(1000);
  asked.catch(() => {});
  await sleep(2500);
  shot("4a-the-question");
  const tapped = [];
  for (let i = 0; i < 3; i++) {
    const label = await tapNative(/^(allow|allow this time|allow while visiting the site|while using the app|continue)$/i, 4);
    if (!label) break;
    tapped.push(label);
    await sleep(1200);
    if (i === 0) shot("4a-the-second-question");
  }
  await Promise.race([asked, sleep(15000).then(() => { throw new Error("The microphone never opened; tapped: " + tapped.join(", ")); })]);
  return { ok: true, tapped };
});
await step("4b-recorded-speech-reaches-the-page", async () => {
  const listen = async (sound) => {
    const got = hear(9000);
    await page.waitForFunction(() => window.__hearing);
    await sleep(1000);
    await sound();
    return Buffer.from(await got, "base64");
  };
  const quiet = await listen(async () => {});
  const heard = await listen(say);
  wav("page-heard-silence", quiet);
  wav("page-heard-speech", heard);
  const source = (await record("mic_in.monitor", say)).pcm;
  wav("speech-played", source);
  const levels = loudness(source), from = levels.findIndex((v) => v > 0.01), to = levels.findLastIndex((v) => v > 0.01);
  const played = levels.slice(from, to + 1);
  const like = match(played, loudness(heard)), control = match(played, loudness(quiet));
  return { ok: like > 0.7 && control < 0.5, likeness: like, likeness_of_silence: control, loudest: peak(loudness(heard)), loudest_in_silence: peak(loudness(quiet)) };
});

await step("5-mute-after-speaking", async () => {
  const p = await context.newPage();
  p.on("pageerror", (e) => console.log("  pageerror:", e.message));
  await p.route(/cdn\.jsdelivr\.net/, (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
  const socketOf = (on) => {
    const handlers = { message: [], close: [], error: [] };
    return { ...on, addEventListener: (type, f) => handlers[type].push(f), fire: (type, data) => handlers[type].forEach((f) => f({ data })) };
  };
  await p.routeWebSocket(/listen-stream/, (ws) => {
    const client = socketOf({ send: (d) => ws.send(d), close: () => ws.close() });
    let words = "", silence = 0;
    const model = socketOf({ close() {}, send(sound) {
      const loud = new Int16Array(sound).some((v) => Math.abs(v) > 600);
      silence = loud ? 0 : silence + sound.byteLength / 32;
      const says = (event) => model.fire("message", JSON.stringify({ event, transcript: words }));
      if (loud) { const first = !words; words = "How do you know"; says(first ? "StartOfTurn" : "Update"); }
      if (words && silence >= 2000) says("EndOfTurn");
    } });
    relay(client, async () => ({ upstream: model, spent: async () => {} }));
    ws.onMessage((m) => client.fire("message", typeof m === "string" ? m : new Uint8Array(m).buffer));
    ws.onClose(() => client.fire("close"));
  });
  await p.goto(BASE);
  await p.evaluate(() => { enterLive("islam"); live.inRound = true; window.__turn = listenStreamed(); });
  await sleep(2500);
  const beforeSpeech = await p.evaluate(() => lastPieceEnd !== null);
  const saying = say();
  const heard = await p.waitForFunction(() => lastPieceEnd !== null, null, { timeout: 15_000 }).then(() => true, () => false);
  await saying;
  shot("5-listening");
  const tapped = Date.now();
  await p.tap("#mute");
  const head = await p.evaluate(() => document.getElementById("live-head").textContent);
  const button = await p.getAttribute("#mute", "aria-label");
  const words = await p.evaluate(() => Promise.race([window.__turn.catch((e) => "error " + e.message), new Promise((r) => setTimeout(() => r("nothing sent"), 10000))]));
  return { ok: !beforeSpeech && heard && words === "How do you know" && button === "Unmute", beforeSpeech, heard, head, button, words, ms: Date.now() - tapped };
});

await step("6-an-android-app", async () => {
  await context.close().catch(() => {});
  const apps = adb("shell", "pm", "list", "packages", "-3").trim().split(/\s+/);
  adb("shell", "am", "start", "-a", "android.settings.SETTINGS");
  await sleep(2500);
  const tapped = await tapNative(/^(network (&amp;|&) internet|connected devices|display.*)$/i);
  await sleep(1500);
  return { ok: Boolean(tapped), installed_during_this_run: apps, tapped };
});

writeFileSync(join(OUT, "results.json"), JSON.stringify({ phone, results }, null, 2));
await device.close().catch(() => {});
server.close();
process.exit(Object.values(results).every((r) => r.ok) ? 0 : 1);
