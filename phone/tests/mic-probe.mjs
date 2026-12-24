import { execSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { openPhone, steps, sleep, loudest, likeness } from "../phone.mjs";
import { serveBootcamp } from "./bootcamp-server.mjs";
const CLIP = "how-do-you-know";
const site = await serveBootcamp(8787);
const phone = await openPhone();
phone.reach(8787);
const hear = async (ms, processed) => Buffer.from(await phone.run(async (ms, p) => {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: p, noiseSuppression: p, autoGainControl: p } });
  const audio = new AudioContext({ sampleRate: 16000 }); await audio.resume();
  const node = audio.createScriptProcessor(4096, 1, 1), out = [];
  node.onaudioprocess = (e) => { for (const v of e.inputBuffer.getChannelData(0)) out.push(Math.max(-1, Math.min(1, v)) * 0x7fff); };
  audio.createMediaStreamSource(stream).connect(node); node.connect(audio.destination);
  await new Promise((r) => setTimeout(r, ms));
  stream.getTracks().forEach((t) => t.stop()); await audio.close();
  const b = new Uint8Array(new Int16Array(out).buffer); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s);
}, ms, processed), "base64");
const sh = (c) => { try { return execSync(c, { encoding: "utf8" }); } catch (e) { return "! " + e.message.slice(0, 200); } };
async function hostHears(source, during) {
  const p = spawn("parec", ["--device=" + source, "--format=s16le", "--rate=16000", "--channels=1"]), parts = [];
  p.stdout.on("data", (d) => parts.push(d)); await sleep(300); await during(); await sleep(300); p.kill(); return loudest(Buffer.concat(parts));
}
const viaHost = (processed) => async () => {
  const got = hear(6000, processed); await sleep(1500);
  const state = sh("pactl list source-outputs | grep -E 'Source:|Corked|Mute'; pactl list short sources; adb shell dumpsys audio | grep -iE 'mic mute|session:.*src' | tail -4").replace(/\s+/g, " ");
  const host = await hostHears("phone_mic", () => phone.say(CLIP)); const heard = await got;
  return { host, heard: loudest(heard), likeness: likeness(CLIP, heard), max: heard.length ? new Int16Array(heard.buffer.slice(heard.byteOffset, heard.byteOffset + heard.length - heard.length % 2)).reduce((m, v) => Math.max(m, Math.abs(v)), 0) : -1, state };
};
await steps(phone, [
  ["open", async () => { await phone.open("http://localhost:8787/"); }],
  ["host-processed", viaHost(true)],
  ["host-plain", viaHost(false)],
  ["toggle-hostmicoff-on", async () => { sh("adb emu avd hostmicoff"); await sleep(500); const o = sh("adb emu avd hostmicon"); return { o, ...(await viaHost(false)()) }; }],
  ["grpc-inject", async () => {
    const require = createRequire(import.meta.url);
    const grpc = require("@grpc/grpc-js"), loader = require("@grpc/proto-loader");
    const proto = sh("find $ANDROID_HOME/emulator -name emulator_controller.proto | head -1").trim();
    const def = grpc.loadPackageDefinition(loader.loadSync(proto, { includeDirs: [proto.replace(/\/[^/]+$/, "")], enums: String, longs: String }));
    const client = new def.android.emulation.control.EmulatorController("127.0.0.1:8554", grpc.credentials.createInsecure());
    const got = hear(6000, false); await sleep(1500);
    const pcm = readFileSync(new URL(`../clips/${CLIP}.wav`, import.meta.url)).subarray(44);
    const end = await new Promise((r) => {
      const call = client.injectAudio((e, v) => r(e ? "error " + e.message : "ok"));
      call.on("error", (e) => r("error " + e.message));
      const format = { samplingRate: 16000, channels: "Mono", format: "AUD_FMT_S16" };
      let at = 0; const next = () => { if (at >= pcm.length) return call.end(); call.write({ format, audio: pcm.subarray(at, at + 9600) }); at += 9600; setTimeout(next, 290); }; next();
    });
    const heard = await got;
    return { proto, end, heard: loudest(heard), likeness: likeness(CLIP, heard) };
  }],
]);
