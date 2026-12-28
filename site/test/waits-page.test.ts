import { readFileSync } from "node:fs";
import { Window } from "happy-dom";
import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

// What the page forgets of the time it takes of each wait, from his last sound to the first sound of the coach's voice,
// where the site can't tell it from a true one (blueprint #553, D5).

const VERSION = "0.10.1/92741c5";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Version/26.0 Mobile/15E148 Safari/604.1";

let pages: OpenedPage[] = [];
afterEach(async () => {
  for (const p of pages.splice(0)) await p.close();
});

type Reply = () => Response | Promise<Response>;
const says = (reply: string): Reply => () => json({ session_id: "s1", reply });
const brokenOff: Reply = () => new Response(`data: ${JSON.stringify({ say: "Well said. " })}\n\n`, { headers: { "content-type": "text/event-stream" } });
const never: Reply = () => new Promise<Response>(() => {});

// Leaving the page, or locking the phone, and coming back.
function look(page: OpenedPage, hidden: boolean) {
  Object.defineProperty(page.document, "hidden", { configurable: true, get: () => hidden });
  page.document.dispatchEvent(new page.window.Event("visibilitychange"));
}

// A trainee's page in which each turn is answered in the order given, then with a plain reply. `newVoice` gives the
// page an iPhone's new voice, which fails on the sentence numbered `failsAt`.
async function trainee(replies: Reply[], newVoice?: { failsAt: number }) {
  const turns: Record<string, unknown>[] = [];
  let speak = () => {};
  // What the browser's voice reports of each sentence, and what hearing his words waits for.
  const voice = { reports: "all" as "all" | "end" | "nothing" };
  const hearing = { until: Promise.resolve() };
  const page = await openPage(
    (r) => {
      if (r.path === "/api/listen") return hearing.until.then(() => json({ text: "Go on.", complete: true }));
      if (r.path === "/api/cards") return json({ groups: {} });
      if (r.path === "/api/status") return json({ name: "Sam", allowance: true });
      if (r.path.startsWith("/api/session")) return json({ id: "s1" });
      if (r.path === "/api/turn") {
        turns.push(r.body as Record<string, unknown>);
        return (replies[turns.length - 1] ?? says("Go on."))();
      }
      return json({});
    },
    {
      hash: "#path/islam",
      stored: { "invite-code": "invited", "home-side": "train", ...(newVoice ? { "voice-kept": VERSION, "voice-tried": VERSION } : {}) },
      prepare: (window) => {
        const w = window as unknown as Record<string, any>;
        w.speechSynthesis = {
          getVoices: () => [],
          speak: (u: { onstart?: () => void; onend?: () => void }) => {
            const reports = voice.reports;
            if (reports !== "nothing") setTimeout(() => { if (reports === "all") u.onstart?.(); u.onend?.(); }, 0);
          },
          cancel: () => {},
        };
        w.vad = { MicVAD: { new: async (ears: { onSpeechEnd(sound: Float32Array): void }) => { speak = () => ears.onSpeechEnd(new Float32Array(16000)); return { start() {}, pause() {}, destroy() {} }; } } };
        if (!newVoice) return;
        Object.defineProperty(window.navigator, "gpu", { value: { requestAdapter: async () => ({}) }, configurable: true });
        Object.defineProperty(window.navigator, "userAgent", { value: IPHONE, configurable: true });
        w.caches = { open: async () => ({ match: async () => ({}), put: async () => {} }), delete: async () => {} };
        let made = 0;
        w.importVoice = async () => ({ PhononTTS: { load: async () => ({
          sampleRate: 24000, dispose() {}, synth: async () => new Float32Array(48000),
          async *stream() { if (++made === newVoice.failsAt) throw new Error("the voice failed"); yield new Float32Array(240); },
        }) } });
        const began = performance.now();
        w.AudioContext = class {
          state = "running";
          destination = {};
          get currentTime() { return (performance.now() - began) / 1000; }
          async resume() {}
          createBuffer(_: number, length: number, rate: number) { const data = new Float32Array(length); return { duration: length / rate, getChannelData: () => data }; }
          createBufferSource() { return { connect() {}, disconnect() {}, start() {}, stop() {} }; }
        };
      },
    },
  );
  pages.push(page);
  const wait = async () => { await new Promise((r) => setTimeout(r, 200)); await page.settle(); };
  await wait();
  return {
    page,
    turns,
    wait,
    voice,
    hearing,
    async click(selector: string) { page.click(selector); await wait(); },
    // He says something, and the page hears it.
    async answer() { speak(); await wait(); },
    // Which turns carried a wait: the page sends none as null.
    waits: () => turns.map((t) => (typeof t.wait_ms === "number" ? "wait" : "none")),
  };
}

async function threeTurns(second: Reply) {
  const t = await trainee([says("Welcome."), second]);
  await t.click('[data-act="start"]');
  await t.answer();
  await t.answer();
  return t.waits();
}

describe("C20: the page forgets the wait of a reply that was not one", () => {
  it("sends the wait for a reply with his next words", async () => {
    expect(await threeTurns(says("Well said."))).toEqual(["none", "none", "wait"]);
  });

  it("forgets that of a reply that was refused", async () => {
    expect(await threeTurns(() => json({ error: "Say something first." }, 400))).toEqual(["none", "none", "none"]);
  });

  it("forgets that of a reply that failed", async () => {
    expect(await threeTurns(() => Promise.reject(new Error("offline")))).toEqual(["none", "none", "none"]);
  });

  it("forgets that of a reply that broke off after its first words", async () => {
    expect(await threeTurns(brokenOff)).toEqual(["none", "none", "none"]);
  });

  it("forgets that of a reply that began in a conversation he has left", async () => {
    const t = await trainee([says("Welcome."), never]);
    await t.click('[data-act="start"]');
    await t.answer();
    await t.click("#end");
    t.page.window.location.hash = "#path/islam";
    await t.wait();
    await t.click('[data-act="start"]');
    await t.answer();
    expect(t.turns).toHaveLength(4);
    expect(t.waits().slice(2)).toEqual(["none", "none"]);
  });

  it("forgets that of a reply that waited for his tap before its first sound", async () => {
    const t = await trainee([says("Welcome."), says("Well said.")], { failsAt: 2 });
    await t.click('[data-act="start"]');
    await t.answer();
    expect(t.page.document.getElementById("live-head")!.textContent).toBe("The coach's voice stopped");
    await t.click("#centre");
    await t.answer();
    expect(t.turns).toHaveLength(3);
    expect(t.waits()).toEqual(["none", "none", "none"]);
  });

  it("forgets that of the reply to a Time out he tapped while it was listening", async () => {
    const reply = "Here's Yusuf. You're at a stall with Yusuf. <member>Hello there.</member>";
    const t = await trainee([says(reply), says(reply)]);
    await t.click('[data-act="start"]');
    await t.answer();
    expect(t.page.document.getElementById("centre")!.textContent).toBe("Time out");
    await t.click("#centre");
    await t.answer();
    expect(t.turns.map((turn) => turn.text).slice(1)).toEqual(["Go on.", "Time out.", "Go on."]);
    // The Time out itself brings the wait of the reply before it, which is a true one.
    expect(t.waits()).toEqual(["none", "none", "wait", "none"]);
  });

  it("forgets that of the reply to a Time out he tapped after he had begun to speak", async () => {
    const reply = "Here's Yusuf. You're at a stall with Yusuf. <member>Hello there.</member>";
    const t = await trainee([says(reply), says(reply), says(reply)]);
    await t.click('[data-act="start"]');
    await t.answer();
    // His words are still being heard when he taps.
    let heard = () => {};
    t.hearing.until = new Promise<void>((resolve) => (heard = resolve));
    await t.answer();
    await t.click("#centre");
    heard();
    await t.wait();
    await t.answer();
    expect(t.turns.map((turn) => turn.text).slice(1)).toEqual(["Go on.", "Time out.", "Go on."]);
    expect(t.waits()).toEqual(["none", "none", "wait", "none"]);
  });
});

// A reply that comes when the test lets it.
function held(reply: string) {
  let come = () => {};
  const answered = new Promise<Response>((resolve) => (come = () => resolve(json({ session_id: "s1", reply }))));
  return { reply: () => answered, come };
}

describe("C20: the page forgets a wait he was away for", () => {
  it("forgets it when he locks his phone or leaves the page before the reply begins", async () => {
    const late = held("Well said.");
    const t = await trainee([says("Welcome."), late.reply]);
    await t.click('[data-act="start"]');
    await t.answer();
    look(t.page, true);
    look(t.page, false);
    late.come();
    await t.wait();
    await t.answer();
    expect(t.waits()).toEqual(["none", "none", "none"]);
  });

  it("forgets it when he leaves and comes back while his words are still being heard", async () => {
    const t = await trainee([says("Welcome."), says("Well said.")]);
    await t.click('[data-act="start"]');
    let heard = () => {};
    t.hearing.until = new Promise<void>((resolve) => (heard = resolve));
    await t.answer();
    look(t.page, true);
    look(t.page, false);
    heard();
    await t.wait();
    await t.answer();
    expect(t.waits()).toEqual(["none", "none", "none"]);
  });

  // In one answer he speaks, looks away and comes back, and a second later speaks again; then he may look away once
  // more. `since` is taken from when he speaks again to after the third turn, which carries the wait.
  async function speaksOnceBack(looksAwayAgain: boolean) {
    const t = await trainee([says("Welcome."), says("Well said.")]);
    await t.click('[data-act="start"]');
    let heard = () => {};
    t.hearing.until = new Promise<void>((resolve) => (heard = resolve));
    await t.answer();
    look(t.page, true);
    look(t.page, false);
    await new Promise((r) => setTimeout(r, 1000));
    const spokeAgain = performance.now();
    await t.answer();
    if (looksAwayAgain) {
      look(t.page, true);
      look(t.page, false);
    }
    heard();
    await t.wait();
    await t.answer();
    return { waits: t.waits(), length: t.turns[2].wait_ms, since: performance.now() - spokeAgain };
  }

  it("times it from what he says once he is back", async () => {
    const { waits, length, since } = await speaksOnceBack(false);
    expect(waits).toEqual(["none", "none", "wait"]);
    // Timed from the sound before he left, it would have over a second more, and be longer than that.
    expect(length).toBeLessThanOrEqual(Math.ceil(since));
  });

  it("forgets that one too when he leaves again", async () => {
    expect((await speaksOnceBack(true)).waits).toEqual(["none", "none", "none"]);
  });

  it("forgets it when the reply begins while he is still away", async () => {
    const late = held("Well said.");
    const t = await trainee([says("Welcome."), late.reply]);
    await t.click('[data-act="start"]');
    await t.answer();
    look(t.page, true);
    late.come();
    await t.wait();
    look(t.page, false);
    await t.answer();
    expect(t.waits()).toEqual(["none", "none", "none"]);
  });

  it("keeps the wait of a reply that had begun before he left", async () => {
    const t = await trainee([says("Welcome."), says("Well said.")]);
    await t.click('[data-act="start"]');
    await t.answer();
    look(t.page, true);
    look(t.page, false);
    await t.answer();
    expect(t.waits()).toEqual(["none", "none", "wait"]);
  });

  it("takes none for words heard while the page is hidden", async () => {
    const t = await trainee([says("Welcome."), says("Well said.")]);
    await t.click('[data-act="start"]');
    look(t.page, true);
    await t.answer();
    look(t.page, false);
    await t.answer();
    expect(t.turns).toHaveLength(3);
    expect(t.waits()).toEqual(["none", "none", "none"]);
  });
});

describe("C20: the page forgets the wait of a reply with no first sound", () => {
  const member = "Here's Yusuf. You're at a stall with Yusuf. <member>Hello there.</member>";

  it("forgets it when the reply is stopped", async () => {
    const more = says("<member>Hello again.</member>");
    const t = await trainee([says(member), () => { t.voice.reports = "nothing"; return more(); }, () => { t.voice.reports = "all"; return more(); }]);
    await t.click('[data-act="start"]');
    await t.answer();
    // A Time out stops the reply, and brings no new wait of its own.
    expect(t.page.document.getElementById("centre")!.textContent).toBe("Time out");
    await t.click("#centre");
    await t.answer();
    expect(t.turns.map((turn) => turn.text).slice(1)).toEqual(["Go on.", "Time out.", "Go on."]);
    expect(t.waits()).toEqual(["none", "none", "none", "none"]);
  });

  it("forgets it when the reply ends", async () => {
    const t = await trainee([says("Welcome."), () => { t.voice.reports = "end"; return says("Well said.")(); }]);
    await t.click('[data-act="start"]');
    await t.answer();
    // He has the reply said again, which does report its first sound.
    t.voice.reports = "all";
    expect(t.page.document.getElementById("centre")!.textContent).toBe("Again");
    await t.click("#centre");
    await t.answer();
    expect(t.turns).toHaveLength(3);
    expect(t.waits()).toEqual(["none", "none", "none"]);
  });
});

// A trainee's page that hears him as he speaks, over a socket, with a microphone that says how loud each sound is.
async function heardLive() {
  const turns: Record<string, unknown>[] = [];
  let asked: { says(message: object): void } | null = null;
  let microphone: { port: { onmessage?: (e: { data: object }) => void } } | null = null;
  const page = await openPage(
    (r) => {
      if (r.path === "/api/cards") return json({ groups: {} });
      if (r.path === "/api/status") return json({ name: "Sam", allowance: true, hearing: "flux" });
      if (r.path === "/api/turn") {
        turns.push(r.body as Record<string, unknown>);
        return json({ session_id: "s1", reply: "Well said." });
      }
      return json({});
    },
    {
      hash: "#path/islam",
      stored: { "invite-code": "invited", "home-side": "train" },
      prepare: (window) => {
        const w = window as unknown as Record<string, any>;
        w.speechSynthesis = { getVoices: () => [], cancel: () => {}, speak: (u: { onstart?: () => void; onend?: () => void }) => setTimeout(() => { u.onstart?.(); u.onend?.(); }, 0) };
        w.TextDecoderStream = (globalThis as unknown as { TextDecoderStream: unknown }).TextDecoderStream;
        w.WebSocket = class {
          static CONNECTING = 0;
          static OPEN = 1;
          static CLOSED = 3;
          readyState = 1;
          onmessage: ((e: { data: string }) => void) | null = null;
          send(data: unknown) { if (typeof data === "string" && data.includes('"asked"')) asked = this; }
          close() {}
          says(message: object) { this.onmessage?.({ data: JSON.stringify(message) }); }
        };
        w.AudioContext = class {
          audioWorklet = { addModule: async () => {} };
          createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
          async resume() {}
          async close() {}
        };
        w.AudioWorkletNode = class { port = {}; constructor() { microphone = this; } };
        w.URL.createObjectURL = () => "blob:capture";
        w.URL.revokeObjectURL = () => {};
        w.navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [{ muted: false, stop() {}, addEventListener() {} }] });
      },
    },
  );
  pages.push(page);
  const wait = async () => { await new Promise((r) => setTimeout(r, 200)); await page.settle(); };
  await wait();
  return {
    page,
    async start() { page.click('[data-act="start"]'); await wait(); },
    // He answers: the sound reaches the loudness mark or stays under it, and then his words are heard, with how long ago
    // the last of them ended where the hearing says so.
    async answer(loud: boolean, ended_ms_ago?: number) {
      microphone!.port.onmessage!({ data: { pcm: new ArrayBuffer(2), loud: loud ? 1 : 0 } });
      asked!.says({ type: "heard", text: "Go on.", ended_ms_ago });
      await wait();
    },
    waits: () => turns.map((t) => (typeof t.wait_ms === "number" ? "wait" : "none")),
    lengths: () => turns.map((t) => t.wait_ms),
  };
}

describe("C20: the page times a wait only from a sound of this answer", () => {
  it("takes none from the answer before, when this one is too quiet for the loudness mark", async () => {
    const t = await heardLive();
    await t.start();
    await t.answer(true);
    await t.answer(false);
    await t.answer(true);
    // The third turn brings the wait of the first answer, which was loud enough; the fourth has none to bring.
    expect(t.waits()).toEqual(["none", "none", "wait", "none"]);
  });
});

describe("the page counts a wait from the end of his last word, as the hearing times it", () => {
  const AGO = 500;
  const pass = (ms: number) => new Promise((r) => setTimeout(r, ms));

  // His last word ended half a second before the hearing was sure of it, and a sound came with that news. What he says
  // next brings the wait.
  async function waitCounted({ loud = true, meanwhile = async (_: OpenedPage) => {} } = {}) {
    const t = await heardLive();
    await t.start();
    await pass(AGO);
    await meanwhile(t.page);
    await t.answer(loud, AGO);
    await t.answer(true);
    expect(t.lengths()).toHaveLength(3);
    return t.lengths()[2];
  }
  const leaves = async (page: OpenedPage) => { look(page, true); look(page, false); };

  it("and not from a sound that came after it", async () => {
    expect(await waitCounted()).toBeGreaterThanOrEqual(AGO);
  });

  it("also where he spoke too softly for the loudness mark", async () => {
    expect(await waitCounted({ loud: false })).toBeGreaterThanOrEqual(AGO);
  });

  it("but forgets one he was away for, though a sound came once he was back", async () => {
    expect(await waitCounted({ meanwhile: leaves })).toBeNull();
  });

  // A phone may take in no sound while he is away, and the hearing, which counts by the sound it gets, then puts his last
  // word too late.
  it("and one whose last word seems to have ended while he was away", async () => {
    const away = async (page: OpenedPage) => { look(page, true); await pass(AGO + 200); look(page, false); };
    expect(await waitCounted({ meanwhile: away })).toBeNull();
  });

  it("and keeps it where he had left and come back before that word", async () => {
    expect(await waitCounted({ meanwhile: async (page) => { await leaves(page); await pass(AGO + 100); } })).toBeGreaterThanOrEqual(AGO);
  });
});

// The owner's page, shown the figures the site would give.
async function ownersPage(waits: object | null) {
  const window = new Window({ url: "https://bootcamp.test/admin", settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true, disableJavaScriptFileLoading: true, handleDisabledFileLoadingAsSuccess: true } });
  window.sessionStorage.setItem("owner-token", "o".repeat(40));
  const usd = { site_month: 1, site_today: 1, you_month: 1, you_today: 1 };
  (window as unknown as Record<string, unknown>).fetch = async (path: string) => {
    if (path === "/api/admin/waits") return waits ? json({ waits }) : json({ error: "Not found." }, 500);
    return json(path === "/api/status" ? { spent_usd: usd, limits_usd: usd, paused: false } : path === "/api/admin/users" ? { users: [] } : path === "/api/admin/own-answers" ? { answers: [] } : { signins: [] });
  };
  window.document.write(readFileSync("public/admin.html", "utf8"));
  await new Promise((r) => setTimeout(r, 30));
  const document = window.document;
  const got = {
    heading: document.querySelector("#waits")?.previousElementSibling?.textContent,
    lines: [...document.querySelectorAll("#waits p")].map((p) => p.textContent),
    shown: !(document.getElementById("app") as unknown as { hidden: boolean }).hidden,
  };
  await window.happyDOM.close();
  return got;
}

describe("C21: the owner's page says how long they wait for the coach", () => {
  const before = { replies: 540, median_ms: 3300, p90_ms: 4400 };

  it("gives a line for training and one for practice, with the version before", async () => {
    const got = await ownersPage({
      training: { live: { replies: 212, median_ms: 3100, p90_ms: 4200 }, before },
      practice: { live: { replies: 100, median_ms: 2060, p90_ms: 2960 }, before: null },
    });
    expect(got.heading).toBe("How long they wait for the coach");
    expect(got.lines).toEqual([
      "Training: 3.1 seconds, and over 4.2 for one reply in ten (212 replies). The version before: 3.3 and 4.4 (540 replies).",
      "Practice: 2.1 seconds, and over 3.0 for one reply in ten (100 replies).",
    ]);
  });

  it("gives only the number under a hundred", async () => {
    const got = await ownersPage({ training: { live: { replies: 12 }, before }, practice: { live: { replies: 0 }, before: null } });
    expect(got.lines).toEqual([
      "Training: 12 replies so far, too few to say. The version before: 3.3 and 4.4 (540 replies).",
      "Practice: 0 replies so far, too few to say.",
    ]);
  });

  it("shows the rest of the page when the figures can't be read", async () => {
    const got = await ownersPage(null);
    expect(got.shown).toBe(true);
    expect(got.lines).toEqual(["The times could not be read."]);
  });
});
