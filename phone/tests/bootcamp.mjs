// The boot camp on a phone: opened, tapped through, and trained by voice. The coach and the speech model are stand-ins.
import { openPhone, steps, sleep, loudest, likeness, saveSound } from "../phone.mjs";
import { serveBootcamp, WORDS } from "./bootcamp-server.mjs";

const PORT = 8787, CLIP = "how-do-you-know";
const site = await serveBootcamp(PORT);
const phone = await openPhone();
phone.reach(PORT);
console.log("Phone:", JSON.stringify(phone.about));

// What the phone's own microphone gives a page over `ms`, asked for as the boot camp asks for it.
const hear = (ms) => phone.start(async (ms) => {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const audio = new AudioContext({ sampleRate: 16000 });
  await audio.resume();
  const url = URL.createObjectURL(new Blob(["registerProcessor('tap', class extends AudioWorkletProcessor { process(i) { if (i[0][0]) this.port.postMessage(i[0][0].slice()); return true; } })"], { type: "text/javascript" }));
  await audio.audioWorklet.addModule(url);
  const node = new AudioWorkletNode(audio, "tap"), out = [];
  node.port.onmessage = (e) => { for (const v of e.data) out.push(Math.max(-1, Math.min(1, v)) * 0x7fff); };
  audio.createMediaStreamSource(stream).connect(node);
  await new Promise((r) => setTimeout(r, ms));
  const label = stream.getAudioTracks()[0].label;
  stream.getTracks().forEach((t) => t.stop());
  await audio.close();
  const bytes = new Uint8Array(new Int16Array(out).buffer);
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { label, state: audio.state, sound: btoa(s) };
}, ms);
let ownMicrophone = false;
const ALLOW = "allow|allow this time|allow while visiting the site|while using the app|ok";

await steps(phone, [
  ["1-opens", async () => {
    await phone.open(`http://localhost:${PORT}/`);
    await phone.find("#token");
    return phone.run(() => ({ screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`, touch: navigator.maxTouchPoints, browser: navigator.userAgent, gpu: Boolean(navigator.gpu) }));
  }],
  ["2-typing", async () => {
    await phone.tap("#token");
    await sleep(1000);
    phone.shot("2-keyboard");
    await phone.type("#token", "CODE");
    return { ok: (await phone.run(() => document.querySelector("#token").value)) === "CODE" };
  }],
  ["3-home", async () => {
    await phone.tap("#signin > button");
    await phone.find('#welcome [data-side="train"]');
    phone.shot("3-welcome");
    await phone.tap('#welcome [data-side="train"]');
    await phone.find('#groups [data-group="islam"]');
    await sleep(800);
    return { groups: await phone.run(() => document.querySelectorAll("#groups [data-group]").length) };
  }],
  ["4-a-groups-path", async () => {
    await phone.tap('#groups [data-group="islam"]');
    await phone.until("Your path", () => /Your path/.test(document.querySelector("#page").innerText));
    await sleep(500);
    return { ok: await phone.run(() => /Stage 1 of 5/.test(document.querySelector("#page").innerText)) };
  }],
  ["5-back", async () => {
    await phone.back();
    await phone.find('#groups [data-group="islam"]');
  }],
  // An iPhone speaks only once a tap has asked for it, so the page speaks in answer to one.
  ["6-speech-synthesis", async () => {
    await phone.run(() => {
      const events = (window.__spoke = []);
      document.addEventListener("click", () => {
        const u = new SpeechSynthesisUtterance("How do you know it was changed?");
        u.lang = "en-US";
        u.onstart = () => events.push("start"); u.onend = () => events.push("end"); u.onerror = (e) => events.push("error " + e.error);
        speechSynthesis.speak(u);
      }, { once: true, capture: true });
    });
    await phone.tap("#choose-title");
    const events = await phone.until("the end of the speech", () => /end|error/.test(window.__spoke.join()) && window.__spoke, [], 30_000);
    const voices = await phone.run(() => speechSynthesis.getVoices().map((v) => `${v.name} ${v.lang}`));
    return { ok: events.join() === "start,end", events, voices: voices.length, english: voices.filter((v) => / en/.test(v)).slice(0, 6) };
  }],
  ["7-the-microphone-hears-a-clip", async () => {
    const first = await hear(500);
    await sleep(1500);
    const tapped = await phone.tapOutsideThePage(ALLOW, 4000);
    const { label } = await first();
    const listen = async (sound) => { const got = await hear(7000); await sleep(1500); await sound(); return Buffer.from((await got()).sound, "base64"); };
    const quiet = await listen(async () => {}), heard = await listen(() => phone.say(CLIP));
    saveSound("page-heard-silence", quiet); saveSound("page-heard-clip", heard);
    const like = likeness(CLIP, heard), loud = loudest(heard), silence = loudest(quiet);
    ownMicrophone = like > 0.6 && loud > 0.02 && silence < 0.01;
    return { ok: ownMicrophone, tapped, label, likeness: like, loudest: loud, loudest_in_silence: silence };
  }],
  ["8-a-voice-session", async () => {
    await phone.tap('#groups [data-group="islam"]');
    await phone.until("Your path", () => /Your path/.test(document.querySelector("#page").innerText));
    await phone.run(() => { [...document.querySelectorAll("#page button")].find((b) => /Start voice session|Pick up where you left off/.test(b.innerText)).id = "start-here"; });
    if (!ownMicrophone) await phone.standInMicrophone([CLIP]);
    await phone.tap("#start-here");
    await sleep(2500);
    const tapped = await phone.tapOutsideThePage(ALLOW, 3000);
    const head = () => phone.run(() => document.getElementById("live-head").innerText);
    await phone.until("his turn to speak", () => mode === MODES.listening, [], 30_000);
    phone.shot("8-listening");
    const before = await head();
    await phone.say(CLIP);
    await phone.tap("#mute");
    for (let i = 0; i < 50 && site.turns.length < 2; i++) await sleep(200);
    const sound = Buffer.concat(site.sound);
    saveSound("site-heard", sound);
    return { microphone: ownMicrophone ? "the phone's own" : "a stand-in", ok: JSON.stringify(site.turns[1] ?? "").includes(WORDS), tapped, before, after: await head(), turns: site.turns.length, second_turn: JSON.stringify(site.turns[1] ?? null).slice(0, 200), likeness: likeness(CLIP, sound), loudest: loudest(sound) };
  }],
]);
