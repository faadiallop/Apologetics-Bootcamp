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
const measure = (threads) => async () => {
  await phone.open("http://localhost:8201/?measure" + threads);
  await phone.run((threads) => {
    window.__m = null; const at = performance.now(), secs = () => Math.round(performance.now() - at) / 1000, out = { asked: threads, isolated: self.crossOriginIsolated };
    (async () => {
      const { PhononTTS } = await import(VOICE_PROGRAM);
      const v = await PhononTTS.load({ lang: "en", model: VOICE_SPEC, voices: [COACH_VOICE], device: "cpu", threads });
      Object.assign(out, { load: secs(), threads: v.threads, why: v.threadsReason, features: v.features, said: [] });
      for (let i = 0; i < 4; i++) for (const text of i ? [TRY_SENTENCES[1]] : TRY_SENTENCES) {
        const t = performance.now(), sound = v.stream(text); let n = 0; for await (const pcm of sound) n += pcm.length;
        const d = await sound.done; out.said.push([Math.round(performance.now() - t) / 1000, n / v.sampleRate, Math.round((performance.now() - t) / 10 / (n / v.sampleRate)) / 100, Math.round(d.firstAudioMs), Math.round(d.stepMs.avg), Math.round(d.stepMs.min), Math.round(d.stepMs.max)]);
      }
      v.dispose();
    })().then(() => { window.__m = out; }, (e) => { window.__m = { ...out, threw: e.message }; });
  }, threads);
  return phone.until("an answer", () => window.__m, [], 150_000);
};
const fresh = (query) => async () => {
  const url = "http://localhost:8201/?" + query;
  await phone.open(url);
  await phone.run(async () => { for (const k of await caches.keys()) await caches.delete(k); for (const k of Object.keys(localStorage)) if (k.startsWith("voice")) localStorage.removeItem(k); });
  await phone.open(url + "&again");
  await phone.tap('#voice-home [data-voice="get"]');
  const began = Date.now(); let s;
  do { await sleep(1000); s = await look(); } while (!s.ready && !/didn't|can't/.test(s.home) && Date.now() - began < 130_000);
  return { ready: s.ready, home: s.home, took: (Date.now() - began) / 1000, log: await phone.run(() => window.__log) };
};
const retry = async () => {
  await phone.tap('#voice-home [data-voice="reload"]');
  await sleep(1500);
  const began = Date.now(); let s;
  do { await sleep(1000); s = await look(); } while (!s.ready && !/didn't|can't/.test(s.home) && Date.now() - began < 130_000);
  return { ready: s.ready, home: s.home, took: (Date.now() - began) / 1000, log: await phone.run(() => window.__log), ...(s.ready ? await speak() : {}) };
};
const first = async () => { const got = await fresh("a")(); return got.ready ? { ...got, ...(await speak()) } : { ...got, thenTriedAgain: await retry() }; };
// What the page takes from elsewhere, the real thing: the voice detector and its runtime from jsDelivr, and the fonts.
await steps(phone, [["download", first], ["reopened", async () => { await phone.open("http://localhost:8201/?again"); await phone.until("the voice", () => voiceReady, [], 100_000); return { ...(await look()), ...(await speak()) }; }], ["elsewhere", async () => {
  await phone.open("http://localhost:8201/?cdn");
  await phone.run(() => { window.__e = null; (async () => {
    const e = await openEars(); let frames = 0; const was = micLevel; await e.start(); await new Promise((r) => setTimeout(r, 4000)); await e.pause();
    return { isolated: self.crossOriginIsolated, detector: typeof e.start, cores: ort.env.wasm.numThreads, level: micLevel, was, fonts: (await document.fonts.load("16px Inter")).length };
  })().then((v) => { window.__e = v; }, (e) => { window.__e = { threw: String(e) }; }); });
  const got = await phone.until("an answer", () => window.__e, [], 60_000);
  if (got.threw || !got.isolated) throw new Error(JSON.stringify(got));
  return got;
}]]);
