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
async function traineesPage(newVoices: boolean, stored: Record<string, string> = {}, voice = "Microsoft David") {
  const heard = { loads: 0, made: [] as string[], browser: [] as string[], turns: [] as Record<string, unknown>[] };
  const page = await openPage(
    (r) => {
      if (r.path.startsWith("https://huggingface.co/")) return new Response("voice bytes");
      if (r.path === "/api/cards") return json({ groups: {} });
      if (r.path === "/api/status") return json({ name: "Sam", allowance: true, new_voices: newVoices });
      if (r.path === "/api/turn") return json({ session_id: "s1", reply: "Welcome to training." });
      return json({});
    },
    {
      hash: "#path/islam",
      stored: { "invite-code": "invited", "home-side": "train", ...stored },
      prepare: (window) => {
        const w = window as unknown as Record<string, any>;
        Object.defineProperty(window.navigator, "gpu", { value: { requestAdapter: async () => ({}) }, configurable: true });
        const has = Boolean(stored["voice-kept"]);
        w.caches = { open: async () => ({ match: async () => (has ? {} : undefined), put: async () => {} }), delete: async () => {} };
        w.importVoice = async () => ({ PhononTTS: { load: async () => {
          heard.loads++;
          return { sampleRate: 24000, dispose() {}, synth: async () => new Float32Array(48000), async *stream(text: string) { heard.made.push(text); yield new Float32Array(240); } };
        } } });
        w.speechSynthesis = {
          getVoices: () => [{ name: voice, lang: "en-US", voiceURI: voice, default: true }],
          speak: (u: { text: string; onend?: () => void }) => { heard.browser.push(u.text); setTimeout(() => u.onend?.(), 0); },
          cancel: () => {},
        };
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
