import "./serve.mjs";
import { openPhone, steps, sleep } from "../phone/phone.mjs";
const phone = await openPhone("android");
phone.reach(8201); phone.reach(8202);
const look = () => phone.run(() => ({ home: document.getElementById("voice-home").innerText, foot: document.getElementById("voice-foot").innerText, isolated: self.crossOriginIsolated, ready: voiceReady, marks: Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith("voice"))) }));
const get = async (url) => {
  await phone.open(url);
  await phone.run(() => { localStorage.removeItem("voice-kept"); });
  await phone.open(url + (url.includes("?") ? "&" : "?") + "again");
  await phone.tap('#voice-home [data-voice="get"]');
  const began = Date.now();
  for (;;) {
    await sleep(1000);
    const s = await look();
    if (s.ready || /didn't|can't/.test(s.home) || Date.now() - began > 240_000) return { ...s, took: (Date.now() - began) / 1000 };
  }
};
const speak = () => phone.run(async () => {
  const v = await loaded, out = { device: v.device, threads: v.threads, why: v.threadsReason, said: [] };
  for (const text of ["Peace, my friend. Sit down and tell me what you believe about God.", "Tell me what you believe about God, and why you believe it."]) {
    const t = performance.now(), x = await v.synth(text, { voice: MAN_VOICE }), took = (performance.now() - t) / 1000;
    let peak = 0; for (const a of x) peak = Math.max(peak, Math.abs(a));
    out.said.push({ seconds: x.length / v.sampleRate, took, peak });
  }
  return out;
});
await steps(phone, [
  ["about", async () => phone.run(async () => {
    const a = await navigator.gpu?.requestAdapter().catch((e) => String(e));
    return { agent: navigator.userAgent, gpu: Boolean(navigator.gpu), adapter: a?.info ? { vendor: a.info.vendor, architecture: a.info.architecture, fallback: a.info.isFallbackAdapter, subgroups: [a.info.subgroupMinSize, a.info.subgroupMaxSize] } : a ?? null, cores: navigator.hardwareConcurrency };
  })],
  ["as-it-was", async () => { const s = await get("http://localhost:8202/"); if (!/didn't work/.test(s.home)) throw new Error("not the message he saw: " + JSON.stringify(s)); return s; }],
  ["mended", async () => { const s = await get("http://localhost:8201/"); if (!s.ready) throw new Error(JSON.stringify(s)); return s; }],
  ["speaks", speak],
  ["opened-again", async () => { await phone.open("http://localhost:8201/?third"); await phone.until("the voice", () => voiceReady, [], 60_000); return { ...(await look()), ...(await speak()) }; }],
  ["own-graphics", async () => { await phone.open("http://localhost:8201/?own"); await phone.run(async () => {
      window.__own = "waiting";
      (async () => { const { PhononTTS } = await import(VOICE_PROGRAM); const v = await PhononTTS.load({ lang: "en", model: VOICE_SPEC, voices: [COACH_VOICE], device: "webgpu" }); const t = performance.now(); const x = await v.synth("Good morning."); return "made " + x.length / v.sampleRate + " s in " + (performance.now() - t) / 1000; })().then((v) => { window.__own = v; }, (e) => { window.__own = "threw: " + e.message; });
    }); return { own: await phone.until("an answer", () => window.__own !== "waiting" && window.__own, [], 200_000) }; }],
]);
