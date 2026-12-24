import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Window } from "happy-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";
import { json, openPage, type OpenedPage } from "./page-harness";

// Blueprint #537, T4: every trainee is offered the new voice, when the owner says so.

const OWNER = "o".repeat(40);
let env: Env;

beforeEach(() => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("schema.sql", "utf8"));
  const statement = (sql: string, args: unknown[] = []): unknown => ({
    bind: (...given: unknown[]) => statement(sql, given),
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
  });
  env = {
    DB: { prepare: (sql: string) => statement(sql), batch: async (all: { run(): Promise<unknown> }[]) => { for (const s of all) await s.run(); return []; } },
    OWNER_TOKEN: OWNER, ANTHROPIC_API_KEY: "a-key", TURNS_PER_MINUTE: "999", HEARING: "whisper",
  } as unknown as Env;
});

let pages: OpenedPage[] = [], windows: Window[] = [];
afterEach(async () => {
  for (const p of pages.splice(0)) await p.close();
  for (const w of windows.splice(0)) await w.happyDOM.close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const call = (path: string, body?: unknown, token = OWNER) =>
  worker.fetch(
    new Request("https://site.test" + path, {
      method: body ? "POST" : "GET",
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    }),
    env,
    { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext,
  );
const invited = async () => ((await (await call("/api/admin/users", { name: "Sam" })).json()) as { code: string }).code;
const offered = async (token: string) => ((await (await call("/api/status", undefined, token)).json()) as { new_voices: boolean }).new_voices;
const settle = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0)); };

// The owner's page, signed in, talking to the site itself.
async function ownersPage() {
  const window = new Window({ url: "https://bootcamp.test/admin", settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true, disableJavaScriptFileLoading: true, handleDisabledFileLoadingAsSuccess: true } });
  windows.push(window);
  window.sessionStorage.setItem("owner-token", OWNER);
  (window as unknown as Record<string, unknown>).fetch = async (path: string, init: { body?: string; headers: Record<string, string> }) =>
    call(path, init.body && JSON.parse(init.body), init.headers.authorization!.slice("Bearer ".length));
  window.document.write(readFileSync("public/admin.html", "utf8"));
  await settle();
  const line = () => (window.document.getElementById("voices")?.textContent ?? "").replace(/\s+/g, " ").trim();
  const press = async () => { (window.document.querySelector("#voices button") as unknown as { click(): void }).click(); await settle(); };
  return { line, press };
}

describe("C26: the owner's button", () => {
  it("starts at the trial link, offers the voices to everyone and takes them back", async () => {
    const code = await invited();
    const owner = await ownersPage();
    expect(owner.line()).toBe("The new voices: offered only through the trial link Offer them to everyone");
    expect(await offered(code)).toBe(false);
    await owner.press();
    expect(owner.line()).toBe("The new voices: offered to everyone Take them back");
    expect(await offered(code)).toBe(true);
    expect((await ownersPage()).line()).toBe(owner.line());
    await owner.press();
    expect(owner.line()).toBe("The new voices: offered only through the trial link Offer them to everyone");
    expect(await offered(code)).toBe(false);
  });

  it("can be changed by the owner alone", async () => {
    const code = await invited();
    for (const token of [code, "nobody"]) {
      const res = await call("/api/admin/new-voices", { offered: true }, token);
      expect([401, 403]).toContain(res.status);
    }
    expect(await offered(code)).toBe(false);
  });
});

const OFFER = "Hear the coach and the members in more human voices. It's a 67 MB download.";
const VERSION = "0.10.1/92741c5";
const DOWNLOADED = { "voice-kept": VERSION, "voice-tried": VERSION };

// A trainee's page, opened in a browser that keeps `stored`, on a site that does or doesn't offer the voices.
async function traineesPage(newVoices: boolean, stored: Record<string, string> = {}, voice = "Microsoft David", fails = false, gone?: { after: number }, wontStart = false, device: { iphone?: boolean; noAdapter?: boolean } = {}) {
  const heard = { loads: 0, made: [] as string[], browser: [] as string[], turns: [] as Record<string, unknown>[], speak: () => {} };
  const page = await openPage(
    (r) => {
      if (r.path.startsWith("https://huggingface.co/")) return new Response("voice bytes");
      if (r.path === "/api/listen") return json({ text: "Go on.", complete: true });
      if (r.path === "/api/cards") return json({ groups: {} });
      if (r.path === "/api/status") return json({ name: "Sam", allowance: true, new_voices: newVoices });
      if (r.path === "/api/turn") heard.turns.push(r.body as Record<string, unknown>);
      if (r.path === "/api/turn") return json({ session_id: "s1", reply: "Welcome to training." });
      return json({});
    },
    {
      hash: "#path/islam",
      stored: { "invite-code": "invited", "home-side": "train", ...stored },
      prepare: (window) => {
        const w = window as unknown as Record<string, any>;
        Object.defineProperty(window.navigator, "gpu", { value: { requestAdapter: async () => (device.noAdapter ? null : {}) }, configurable: true });
        if (device.iphone) Object.defineProperty(window.navigator, "userAgent", { value: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Version/26.0 Mobile/15E148 Safari/604.1", configurable: true });
        const has = Boolean(stored["voice-kept"]);
        // `gone`: the browser has thrown a file of the voice away, which the page finds after that many milliseconds.
        const match = async () => {
          if (gone) await new Promise((r) => setTimeout(r, gone.after));
          return has && !gone ? {} : undefined;
        };
        w.caches = { open: async () => ({ match, put: async () => {} }), delete: async () => {} };
        w.importVoice = async () => ({ PhononTTS: { load: async () => {
          heard.loads++;
          if (wontStart) throw new Error("no start");
          return { sampleRate: 24000, dispose() {}, synth: async () => new Float32Array(48000), async *stream(text: string) { if (fails) throw new Error("the voice failed"); heard.made.push(text); yield new Float32Array(240); } };
        } } });
        w.speechSynthesis = {
          getVoices: () => [{ name: voice, lang: "en-US", voiceURI: voice, default: true }],
          speak: (u: { text: string; onend?: () => void }) => { heard.browser.push(u.text); setTimeout(() => u.onend?.(), 0); },
          cancel: () => {},
        };
        // A microphone's listener, so that the test can speak as the trainee.
        w.vad = { MicVAD: { new: async (ears: { onSpeechEnd(sound: Float32Array): void }) => { heard.speak = () => ears.onSpeechEnd(new Float32Array(16000)); return { start() {}, pause() {}, destroy() {} }; } } };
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
  const wait = async () => { await new Promise((r) => setTimeout(r, 100)); await page.settle(); };
  const text = (id: string) => {
    const el = page.document.getElementById(id);
    return el && !(el as unknown as { hidden: boolean }).hidden ? (el.textContent ?? "").replace(/\s+/g, " ").trim() : "";
  };
  const stored_ = () => {
    const s = page.window.localStorage;
    return Object.fromEntries(Array.from({ length: s.length }, (_, i) => [s.key(i)!, s.getItem(s.key(i)!)!]));
  };
  await wait();
  return { page, heard, wait, text, stored: stored_, words: () => heard.browser.filter((t) => t.trim()), start: async () => { page.click('[data-act="start"]'); await wait(); } };
}

describe("C26: a trainee's page follows the next time it opens", () => {
  it("offers the voice to a browser that never opened the trial link, once it is offered to everyone", async () => {
    const t = await traineesPage(true);
    expect(t.text("voice-home")).toContain(OFFER);
  });

  it("speaks in the new voice once downloaded, and in the browser's own once they are taken back", async () => {
    const first = await traineesPage(true, DOWNLOADED);
    await first.start();
    expect(first.heard.made).toEqual(["Welcome to training."]);

    const later = await traineesPage(false, first.stored());
    for (const id of ["voice-welcome", "voice-home", "voice-foot"]) expect(later.text(id)).toBe("");
    await later.start();
    expect(later.heard.made).toEqual([]);
    expect(later.words()).toEqual(["Welcome to training."]);

    const after = await traineesPage(false, later.stored());
    expect(after.heard.loads).toBe(0);
  });

  it("loads the voice again at the opening where they are offered again", async () => {
    const t = await traineesPage(true, DOWNLOADED);
    expect(t.heard.loads).toBe(1);
  });

  it("takes the offer off a browser that had not downloaded them", async () => {
    const first = await traineesPage(true);
    const later = await traineesPage(false, first.stored());
    expect(later.text("voice-home")).toBe("");
  });

  it("keeps the new voice in a browser that opened the trial link", async () => {
    const t = await traineesPage(false, { ...DOWNLOADED, "voice-trial": "1" });
    await t.start();
    expect(t.heard.made).toEqual(["Welcome to training."]);
  });
});

// What the coach says, as Anthropic streams it.
const answered = (text: string) => {
  const events: [string, object][] = [
    ["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } } }],
    ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
    ["content_block_delta", { index: 0, delta: { type: "text_delta", text } }],
    ["content_block_stop", { index: 0 }],
    ["message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } }],
    ["message_stop", {}],
  ];
  return new Response(events.map(([type, body]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
};

// The log line the site writes for a turn that carries what the page sent with it.
async function logged(sent: Record<string, unknown>) {
  vi.stubGlobal("fetch", async () => answered("Welcome, and well said."));
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
  const { session_id: _, ...rest } = sent;
  await (await call("/api/turn", { ...rest, group: "islam", text: "A secret thing I said.", practice: { topic: "any" } })).text();
  const line = lines.find((l) => JSON.parse(l).event === "turn")!;
  expect(line).not.toContain("secret thing");
  expect(line).not.toContain("well said");
  return JSON.parse(line) as Record<string, unknown>;
}

// The second turn of a sitting on a trainee's page, sent once he has heard the first reply and answered it.
async function secondTurn(t: Awaited<ReturnType<typeof traineesPage>>) {
  await t.start();
  t.heard.speak();
  await t.wait();
  expect(t.heard.turns.length).toBeGreaterThan(1);
  return t.heard.turns.at(-1)!;
}

describe("C27: each turn's log line says which voice spoke the reply before it", () => {
  const cases: [string, Parameters<typeof traineesPage>, string, string | undefined][] = [
    ["the new one", [false, { ...DOWNLOADED, "voice-trial": "1" }], "new", undefined],
    ["the browser's, where it was not offered", [false, {}], "browser", "not offered"],
    ["the browser's, where its own voice is natural", [true, {}, "Microsoft Ava Online (Natural)"], "browser", "not offered"],
    ["the browser's, where it is not downloaded", [true, {}], "browser", "not downloaded"],
    ["the browser's, where the device can't run it", [true, { "voice-cannot": VERSION }], "browser", "can't run"],
    ["the browser's, where the browser has WebGPU but no graphics adapter", [true, {}, "Microsoft David", false, undefined, false, { noAdapter: true }], "browser", "can't run"],
    ["the browser's, where the page died with it", [true, { ...DOWNLOADED, "voice-died": VERSION }], "browser", "failed"],
  ];
  for (const [name, args, voice, why] of cases) {
    it(`says ${name}`, async () => {
      const t = await traineesPage(...args);
      const line = await logged(await secondTurn(t));
      expect([line.previous_voice, line.previous_voice_why]).toEqual([voice, why]);
    });
  }

  it("says the new voice failed, where the browser's took over", async () => {
    const t = await traineesPage(false, { ...DOWNLOADED, "voice-trial": "1" }, "Microsoft David", true);
    const line = await logged(await secondTurn(t));
    expect([line.previous_voice, line.previous_voice_why]).toEqual(["browser", "failed"]);
  });

  it("says the new voice failed, where the silent try threw on this page", async () => {
    const t = await traineesPage(false, { "voice-kept": VERSION, "voice-trial": "1" }, "Microsoft David", false, undefined, true);
    const line = await logged(await secondTurn(t));
    expect([line.previous_voice, line.previous_voice_why]).toEqual(["browser", "failed"]);
  });

  // An iPhone page that has spoken in the browser's voice keeps it until loaded afresh, though the device has the new one.
  const nextSitting = async (t: Awaited<ReturnType<typeof traineesPage>>) => {
    t.page.window.location.hash = "#path/islam";
    await t.wait();
    const before = t.heard.turns.length;
    const turn = await secondTurn(t);
    expect(t.heard.turns.length).toBe(before + 2);
    return logged(turn);
  };
  const endSitting = async (t: Awaited<ReturnType<typeof traineesPage>>) => { t.page.click("#end"); await t.wait(); };

  it("says an iPhone page that only needs loading afresh has not downloaded it, not that the device can't run it", async () => {
    const t = await traineesPage(true, {}, "Microsoft David", false, undefined, false, { iphone: true });
    await t.start();
    await endSitting(t);
    t.page.window.location.hash = "#home";
    await t.wait();
    t.page.click('#voice-home [data-voice="get"]');
    await t.wait();
    await t.wait();
    expect(t.stored()["voice-tried"]).toBe(VERSION);
    const line = await nextSitting(t);
    expect([line.previous_voice, line.previous_voice_why]).toEqual(["browser", "not downloaded"]);
  });

  it("says the new voice failed in an iPhone's next sitting, where it failed on that page", async () => {
    const t = await traineesPage(false, { ...DOWNLOADED, "voice-trial": "1" }, "Microsoft David", true, undefined, false, { iphone: true });
    await t.start();
    // He taps Again, and hears him in the browser's voice.
    t.page.click("#centre");
    await t.wait();
    await endSitting(t);
    t.page.window.location.hash = "#home";
    await t.wait();
    const line = await nextSitting(t);
    expect([line.previous_voice, line.previous_voice_why]).toEqual(["browser", "failed"]);
  });

  it("says the new voice failed in an iPhone's next sitting, where it would not load on that page (C27)", async () => {
    const t = await traineesPage(false, { ...DOWNLOADED, "voice-trial": "1" }, "Microsoft David", false, undefined, true, { iphone: true });
    await t.start();
    // He taps Again, and hears him in the browser's voice.
    t.page.click("#centre");
    await t.wait();
    await endSitting(t);
    t.page.window.location.hash = "#home";
    await t.wait();
    const line = await nextSitting(t);
    expect([line.previous_voice, line.previous_voice_why]).toEqual(["browser", "failed"]);
  });

  it("says nothing of a voice on a sitting's first turn, which has no reply before it", async () => {
    const t = await traineesPage(false);
    await t.start();
    const line = await logged(t.heard.turns[0]!);
    expect(line).not.toHaveProperty("previous_voice");
  });

  it("logs no words of its own that a page puts in those places", async () => {
    const line = await logged({ voice: "A secret thing I said.", voice_why: "A secret thing I said." });
    expect(line).not.toHaveProperty("previous_voice");
    const other = await logged({ voice: "browser", voice_why: "A secret thing I said." });
    expect(other).not.toHaveProperty("previous_voice_why");
  });

  it("stands beside how long the trainee waited", async () => {
    const line = await logged({ wait_ms: 900, voice: "browser", voice_why: "failed" });
    expect(line).toMatchObject({ previous_wait_ms: 900, previous_voice: "browser", previous_voice_why: "failed" });
  });
});

describe("C2 and C27: a file of the voice that has gone missing", () => {
  const trial = { ...DOWNLOADED, "voice-trial": "1" };
  const cases: [string, number][] = [["found as the page opens", 0], ["found once a sitting has begun", 300]];
  for (const [name, after] of cases) {
    it(`brings the offer back, ${name}, saying nothing of a device that can't run it, and logs it as not downloaded`, async () => {
      const t = await traineesPage(false, trial, "Microsoft David", false, { after });
      const announced: string[] = [];
      const status = t.page.document.getElementById("announce")!;
      const listen = setInterval(() => announced.push(status.textContent ?? ""), 10);
      await t.start();
      // The reply waits for the page to find the file gone; then he answers it.
      await new Promise((r) => setTimeout(r, 400));
      await t.wait();
      t.heard.speak();
      await t.wait();
      clearInterval(listen);
      expect(t.heard.turns.length).toBeGreaterThan(1);
      const turn = t.heard.turns.at(-1)!;
      expect(announced.join(" ")).not.toContain("can't run");
      expect(t.text("voice-home")).toContain(OFFER);
      const line = await logged(turn);
      expect([line.previous_voice, line.previous_voice_why]).toEqual(["browser", "not downloaded"]);
    });
  }
});
