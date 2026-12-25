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

// A trainee's page in which each turn is answered in the order given, then with a plain reply. `newVoice` gives the
// page an iPhone's new voice, which fails on the sentence numbered `failsAt`.
async function trainee(replies: Reply[], newVoice?: { failsAt: number }) {
  const turns: Record<string, unknown>[] = [];
  let speak = () => {};
  const page = await openPage(
    (r) => {
      if (r.path === "/api/listen") return json({ text: "Go on.", complete: true });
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
          speak: (u: { onstart?: () => void; onend?: () => void }) => setTimeout(() => { u.onstart?.(); u.onend?.(); }, 0),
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
});
