// Drives a phone that android.sh or iphone.sh has started, the same way on both: PHONE=android or PHONE=iphone.
import { execFileSync, spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const OUT = "phone-out";
mkdirSync(OUT, { recursive: true });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SERVER = "http://127.0.0.1:4723";
const ELEMENT = "element-6066-11e4-a52e-4f735466cecf";
const RATE = 16000;

async function call(method, path, body, ms = 120_000) {
  const res = await fetch(SERVER + path, { method, headers: { "content-type": "application/json" }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  const { value } = await res.json();
  if (!res.ok) throw new Error(`${method} ${path.replace(/^\/session\/[^/]+/, "")}: ${String(value?.message).slice(0, 400)}`);
  return value;
}

const PHONES = {
  android: {
    caps: {
      platformName: "Android", browserName: "Chrome", "appium:automationName": "UiAutomator2",
      "appium:nativeWebScreenshot": true, "appium:adbExecTimeout": 120_000, "appium:uiautomator2ServerLaunchTimeout": 120_000,
      "goog:chromeOptions": { args: ["--disable-fre", "--no-first-run", "--use-fake-ui-for-media-stream"] },
    },
    shot: (file) => writeFileSync(file, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 1 << 26 })),
    reach: (port) => execFileSync("adb", ["reverse", `tcp:${port}`, `tcp:${port}`]),
    // The driver wipes Chrome as it opens it, permissions too, so the microphone is allowed after that.
    ready: () => execFileSync("adb", ["shell", "pm", "grant", "com.android.chrome", "android.permission.RECORD_AUDIO"]),
    play: ["paplay", "--device=mic_in", "--volume=52000"],
    named: (labels) => ({ using: "-android uiautomator", value: `new UiSelector().clickable(true).textMatches("(?i)(${labels})")` }),
  },
  iphone: {
    caps: {
      platformName: "iOS", browserName: "Safari", "appium:automationName": "XCUITest", "appium:udid": process.env.IPHONE_UDID,
      "appium:usePreinstalledWDA": true, "appium:prebuiltWDAPath": process.env.WDA_APP, "appium:nativeWebTap": true, "appium:autoAcceptAlerts": true, "appium:noReset": true,
      "appium:simulatorStartupTimeout": 240_000, "appium:wdaLaunchTimeout": 240_000, "appium:webviewConnectTimeout": 60_000,
    },
    shot: (file) => execFileSync("xcrun", ["simctl", "io", process.env.IPHONE_UDID, "screenshot", file], { stdio: "ignore" }),
    reach: () => {},
    play: ["afplay"],
    named: (labels) => ({ using: "-ios predicate string", value: `type == "XCUIElementTypeButton" AND label MATCHES[c] "${labels}"` }),
  },
};

export async function openPhone(kind = process.env.PHONE) {
  const own = PHONES[kind];
  if (!own) throw new Error("Set PHONE to android or iphone.");
  const log = createWriteStream(join(OUT, "appium.log"));
  const appium = spawn(join(here, "node_modules", ".bin", "appium"), ["--log-no-colors", "--allow-insecure", "uiautomator2:chromedriver_autodownload"], { cwd: here });
  appium.stdout.pipe(log); appium.stderr.pipe(log);
  const stuck = (why) => new Error(`${why}\n${readFileSync(join(OUT, "appium.log"), "utf8").slice(-4000)}`);
  for (const end = Date.now() + 240_000; !(await fetch(SERVER + "/status").then((r) => r.ok, () => false));) {
    if (appium.exitCode !== null || Date.now() > end) throw stuck("The driver did not start.");
    await sleep(1000);
  }
  const { sessionId, capabilities } = await call("POST", "/session", { capabilities: { alwaysMatch: own.caps } }, 600_000)
    .catch((e) => { throw stuck(e.message); });
  const at = `/session/${sessionId}`;
  own.ready?.();
  await call("POST", at + "/timeouts", { script: 60_000, pageLoad: 60_000 });

  let jobs = 0;
  const phone = {
    kind,
    about: { system: capabilities.platformVersion, device: capabilities.deviceName ?? capabilities.deviceModel },
    // The phone reaches this machine's `port` as localhost, which a browser counts as secure, so a page may ask for the microphone.
    reach: own.reach,
    open: (url) => call("POST", at + "/url", { url }),
    back: () => call("POST", at + "/back", {}),
    // Runs `fn` in the page and gives back what it returns or resolves to.
    async run(fn, ...args) {
      const got = await call("POST", at + "/execute/async", { args, script: `
        var done = arguments[arguments.length - 1], args = Array.prototype.slice.call(arguments, 0, -1);
        Promise.resolve().then(function () { return (${fn}).apply(null, args); })
          .then(function (v) { done({ value: v === undefined ? null : v }); }, function (e) { done({ error: String(e && e.name) + ": " + String(e && e.message) }); });` });
      if (got?.error) throw new Error("In the page: " + got.error);
      return got?.value;
    },
    // Taps `selector` and runs `fn` in answer to that tap, as a page's own button would; gives back a function that waits for
    // what `fn` resolves to. A phone lets a page speak, or hear, only once a tap has asked for it.
    async tapToRun(selector, fn, ...args) {
      const key = "job" + ++jobs;
      // On the element itself: Safari on an iPhone sends no click for a tap on plain text that has no listener of its own.
      await phone.find(selector);
      await phone.run(`(selector, key, args) => {
        const jobs = window.__jobs ??= {};
        document.querySelector(selector).addEventListener("click", () => { (async () => (${fn})(...args))().then((v) => { jobs[key] = { v }; }, (e) => { jobs[key] = { e: e.name + ": " + e.message }; }); }, { once: true });
      }`, selector, key, args);
      await phone.tap(selector);
      return async (ms = 30_000) => {
        const got = await phone.until("an answer from the page", (key) => window.__jobs?.[key], [key], ms);
        if (got.e) throw new Error("In the page: " + got.e);
        return got.v;
      };
    },
    async until(what, fn, args = [], ms = 20_000) {
      const end = Date.now() + ms;
      for (;;) {
        // While the phone asks something, its browser answers nothing, so that is waited out.
        const got = await phone.run(fn, ...args).catch((e) => { if (!/modal dialog/i.test(e.message)) throw e; });
        if (got) return got;
        if (Date.now() > end) throw new Error(`Not seen in ${ms / 1000} s: ${what}`);
        await sleep(300);
      }
    },
    async find(selector) {
      await phone.until(selector, (s) => { const e = document.querySelector(s); return Boolean(e && e.getClientRects().length); }, [selector]);
      return Object.values(await call("POST", at + "/element", { using: "css selector", value: selector }))[0];
    },
    async tap(selector) {
      const id = await phone.find(selector);
      // The keyboard moves the page as it closes, and a tap at that moment misses, so it is closed first.
      await phone.run(async (s) => {
        const target = document.querySelector(s), typing = document.activeElement;
        if (typing !== target && typing?.matches("input, textarea")) {
          typing.blur();
          for (let i = 0; i < 40 && innerHeight - visualViewport.height > 50; i++) await new Promise((r) => setTimeout(r, 100));
          await new Promise((r) => setTimeout(r, 800));
        }
        target.scrollIntoView({ block: "center" });
      }, selector);
      await call("POST", `${at}/element/${id}/click`, {});
    },
    async type(selector, text) { await call("POST", `${at}/element/${await phone.find(selector)}/value`, { text }); },
    // Taps the system's or the browser's own buttons, such as Allow, for as long as one of `labels` keeps coming up.
    async tapOutsideThePage(labels, ms = 8000) {
      const page = await call("GET", at + "/context");
      await call("POST", at + "/context", { name: "NATIVE_APP" });
      const tapped = [];
      try {
        for (let end = Date.now() + ms; Date.now() < end;) {
          const [found] = await call("POST", at + "/elements", own.named(labels));
          if (!found) { await sleep(500); continue; }
          const id = found[ELEMENT];
          const label = await call("GET", `${at}/element/${id}/text`).catch(() => "?");
          phone.shot(`asks-${tapped.length + 1}`);
          await call("POST", `${at}/element/${id}/click`, {});
          tapped.push(label);
          end = Date.now() + 4000;
        }
      } finally { await call("POST", at + "/context", { name: page }); }
      return tapped;
    },
    // Plays a clip from clips/ into the phone's microphone, and resolves when it has been said.
    say: (clip) => new Promise((resolve, reject) => {
      const file = join(here, "clips", clip + ".wav");
      if (!existsSync(file)) return reject(new Error("No such clip: " + clip));
      const p = spawn(own.play[0], [...own.play.slice(1), file], { stdio: ["ignore", "ignore", "pipe"] });
      let said = "";
      p.stderr.on("data", (d) => { said += d; });
      p.on("error", reject);
      p.on("close", (code) => (code ? reject(new Error(`${own.play[0]}: ${said.slice(0, 200)}`)) : resolve()));
    }),
    // Gives the page a microphone that says clips by itself, for where the phone's own cannot be fed. The browser's
    // permission and the phone's sound system are then not tried; all the page does with the sound is.
    async standInMicrophone(clips) {
      const sounds = Object.fromEntries(clips.map((c) => [c, readFileSync(join(here, "clips", c + ".wav")).toString("base64")]));
      await phone.run((sounds) => {
        window.__clips = sounds;
        navigator.mediaDevices.getUserMedia = async () => {
          const audio = new AudioContext();
          audio.resume();
          const out = audio.createMediaStreamDestination();
          window.__mic = { audio, out };
          return out.stream;
        };
      }, sounds);
      phone.say = (clip) => phone.run(async (name) => {
        const { audio, out } = window.__mic;
        const bytes = Uint8Array.from(atob(window.__clips[name]), (c) => c.charCodeAt(0));
        const source = audio.createBufferSource();
        source.buffer = await audio.decodeAudioData(bytes.buffer);
        source.connect(out);
        await new Promise((r) => { source.onended = r; source.start(); });
      }, clip);
    },
    shot: (name) => { try { own.shot(join(OUT, name + ".png")); } catch (e) { console.log("  no picture:", e.message.slice(0, 200)); } },
    async close() { await call("DELETE", at).catch(() => {}); appium.kill(); },
  };
  return phone;
}

// Loudness of 16-bit, 16 kHz sound, each 50 ms.
export function loudness(pcm) {
  const n = RATE / 20, out = [];
  for (let at = 0; at + n * 2 <= pcm.length; at += n * 2) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += (pcm.readInt16LE(at + i * 2) / 32768) ** 2;
    out.push(Math.sqrt(sum / n));
  }
  return out;
}
export const loudest = (pcm) => Math.round(Math.max(0, ...loudness(pcm)) * 1000) / 1000;
// How closely the rise and fall of `clip` is found in `heard`, at the best place: 1 is the same, and other sound gives little.
export function likeness(clip, heard) {
  const whole = loudness(readFileSync(join(here, "clips", clip + ".wav")).subarray(44)), b = loudness(heard);
  const from = whole.findIndex((v) => v > 0.01), a = whole.slice(from, whole.findLastIndex((v) => v > 0.01) + 1);
  const mean = (v) => v.reduce((x, y) => x + y, 0) / v.length;
  let best = 0;
  for (let at = 0; at + a.length <= b.length; at++) {
    const c = b.slice(at, at + a.length), ma = mean(a), mc = mean(c);
    let ac = 0, aa = 0, cc = 0;
    a.forEach((v, i) => { ac += (v - ma) * (c[i] - mc); aa += (v - ma) ** 2; cc += (c[i] - mc) ** 2; });
    if (aa && cc) best = Math.max(best, ac / Math.sqrt(aa * cc));
  }
  return Math.round(best * 100) / 100;
}
export function saveSound(name, pcm) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  writeFileSync(join(OUT, name + ".wav"), Buffer.concat([h, pcm]));
}

// Runs named steps one after another, prints each, takes a picture after each, and ends the process: 1 if any failed.
export async function steps(phone, list) {
  const results = {};
  for (const [name, run] of list) {
    const began = Date.now();
    let r;
    try { r = { ok: true, ...(await run()) }; } catch (e) { r = { ok: false, error: String(e.message).slice(0, 600) }; }
    results[name] = { ...r, seconds: Math.round((Date.now() - began) / 1000) };
    phone.shot(name);
    if (!r.ok) r.page = results[name].page = await phone.run(() => location.href + " | " + document.body.innerText.replace(/\s+/g, " ").slice(0, 500)).catch(() => "?");
    console.log(`${r.ok ? "PASS" : "FAIL"}  ${name}  ${JSON.stringify(results[name])}`);
  }
  writeFileSync(join(OUT, "results.json"), JSON.stringify({ phone: phone.kind, ...phone.about, results }, null, 2));
  await phone.close();
  process.exit(Object.values(results).every((r) => r.ok) ? 0 : 1);
}
