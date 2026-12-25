import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error: a plain script, with no types
import { VOICE_FILES, partsOf } from "../scripts/fetch-voice.mjs";
import { json, openPage, type OpenedPage, type Site } from "./page-harness";

const OFFER = "Hear the coach and the members in more human voices. It's a 67 MB download.";
const MODEL = "https://huggingface.co/gradium/phonon-31m-en/resolve/92741c5b07d085ff840e26fea8ce43110b87852f/";
const VOICES = "https://huggingface.co/gradium/phonon-voices/resolve/6eb682034a8b7ddf8b0cc14664975b93f1bcb403/voices/";
const FILES = [
  MODEL + "model.q8.gguf", MODEL + "tokenizer.json", MODEL + "config.json",
  VOICES + "qIxlZ7Ei8KvWlyQH.safetensors", VOICES + "d9XCyhjo4JhkHF1d.safetensors", VOICES + "bXwrkHhURL1VFJdG.safetensors",
];
// Where the page asks the site for them.
const SERVED: string[] = VOICE_FILES.flatMap((file: unknown) => partsOf(file).map((name: string) => `/voice-files/92741c5/${name}`));
const version = JSON.parse(readFileSync("package.json", "utf8")).dependencies["phonon-tts"];
const VERSION = `${version}/92741c5`;

// What the device keeps and can do: the browser's Cache API, its WebGPU and its list of voices.
type Device = { kept: Map<string, Map<string, unknown>>; gpu: boolean | "no adapter"; hub: number | "unreachable"; storage: "open" | "refused" | "full" | "small files only" | "the model only" };
const device = (over: Partial<Device> = {}): Device => ({ kept: new Map(), gpu: true, hub: 200, storage: "open", ...over });
const storedFiles = (d: Device) => [...d.kept.values()].flatMap((c) => [...c.keys()]);

// A voice program that stands in for the real one.
const standIn = (over: { load?: () => Promise<unknown> } = {}) => ({
  PhononTTS: { load: over.load ?? (async () => ({ sampleRate: 24000, synth: async () => new Float32Array(48000), dispose() {} })) },
});

const fieldsFree = { "/api/status": { name: "Sam", owner: false, paused: false, allowance: true }, "/api/cards": { groups: {} } };
const site = (d: Device): Site => (r) => {
  if (r.path.startsWith("/voice-files/")) {
    if (d.hub === "unreachable") throw new TypeError("Failed to fetch <b>it</b>");
    return new Response(r.path.split("/").pop(), { status: d.hub });
  }
  return json((fieldsFree as Record<string, unknown>)[r.path] ?? {});
};

let pages: OpenedPage[] = [];
afterEach(async () => { for (const p of pages.splice(0)) await p.close(); });

type Opening = { stored?: Record<string, string>; side?: "train" | "welcome"; imported?: string[]; program?: unknown; reloads?: string[] };
async function open(d: Device, { stored = {}, side = "train", imported = [], program = standIn(), reloads = [] }: Opening = {}) {
  const page = await openPage(site(d), {
    stored: { "invite-code": "code", ...(side === "train" ? { "home-side": "train" } : {}), ...stored },
    prepare: (window) => {
      const w = window as unknown as Record<string, unknown>;
      // The page's long waits, between two timings of the voice (8 s) and for a start that hangs (90 s), are over soon.
      const wait = window.setTimeout.bind(window);
      w.setTimeout = (does: () => void, ms?: number) => wait(does, ms === 8_000 ? 10 : ms === 90_000 ? 200 : ms);
      // Before the page's script runs, so that a load during its own startup is seen too.
      w.importVoice = async (url: string) => { imported.push(url); return program; };
      // Without one the page never speaks in the new voice, so would load no program at its opening.
      w.AudioContext = class { state = "running"; resume = async () => {}; };
      window.location.reload = () => void reloads.push("reload");
      (w.speechSynthesis as { getVoices: () => unknown[] }).getVoices = () => [{ name: "Microsoft David", lang: "en-US", voiceURI: "david", default: true }];
      if (d.gpu) Object.defineProperty(window.navigator, "gpu", { value: { requestAdapter: async () => (d.gpu === "no adapter" ? null : {}) }, configurable: true });
      w.caches = {
        open: async (name: string) => {
          if (d.storage === "refused") throw new Error("storage is refused");
          if (!d.kept.has(name)) d.kept.set(name, new Map());
          const cache = d.kept.get(name)!;
          return { match: async (url: string) => cache.get(url), put: async (url: string, res: unknown) => {
            if (d.storage === "full" || (d.storage === "small files only" && url.endsWith(".gguf")) || (d.storage === "the model only" && !url.endsWith(".gguf"))) throw new Error("the device is full");
            cache.set(url, res);
          } };
        },
        delete: async (name: string) => d.kept.delete(name),
      };
    },
  });
  pages.push(page);
  return page;
}
// What a line says, without the browser's own words for what went wrong, which are folded away under it.
const text = (page: OpenedPage, id: string) => {
  const el = page.document.getElementById(id);
  if (!el || (el as unknown as { hidden: boolean }).hidden) return "";
  return ((el.textContent ?? "").replace(el.querySelector("details")?.textContent ?? "", "")).replace(/\s+/g, " ").trim();
};
const fault = (page: OpenedPage) => page.document.querySelector("#voice-home details")?.textContent ?? "";
const asked = (page: OpenedPage) => page.requests.map((r) => r.path).filter((p) => /huggingface|\/voice-files\/|\/voice\//.test(p));
const stored = (page: OpenedPage) => {
  const s = page.window.localStorage;
  return Object.fromEntries(Array.from({ length: s.length }, (_, i) => [s.key(i)!, s.getItem(s.key(i)!)!]));
};
async function download(page: OpenedPage) {
  page.click('#voice-home [data-voice="get"]');
  await page.settle();
}

describe("C1: what the page asks for", () => {
  it("is the same files at the same commits as the site's build copies", () => {
    expect(VOICE_FILES.map((file: { url: string }) => file.url)).toEqual(FILES);
  });

  // On the owner's phone Hugging Face's download failed at once in two browsers (Dec 25, 2026).
  it("asks the site alone for each file and for the program", async () => {
    const d = device(), imported: string[] = [];
    const page = await open(d, { imported });
    await download(page);
    expect(asked(page)).toEqual(SERVED);
    expect(page.requests.filter((r) => /huggingface|hf\.co/.test(r.path))).toEqual([]);
    expect(imported).toEqual([`/voice/${version}/index.js`]);
  });
});

describe("what the page keeps of the files", () => {
  it("is each one whole, under the address the program looks for it by, which a device that has the voice kept it under", async () => {
    const d = device();
    await download(await open(d));
    expect(storedFiles(d).sort()).toEqual([...FILES].sort());
    const kept = [...d.kept.values()][0]!;
    expect(await (kept.get(MODEL + "model.q8.gguf") as Response).text()).toBe("model.q8.gguf.1model.q8.gguf.2model.q8.gguf.3");
    expect(await (kept.get(MODEL + "config.json") as Response).text()).toBe("config.json");
  });
});

describe("C2: the offer, and nothing fetched before the tap", () => {
  it("offers the download on the welcome screen and on home, fetching nothing and loading no program", async () => {
    for (const side of ["welcome", "train"] as const) {
      const imported: string[] = [];
      const page = await open(device(), { side, imported });
      const box = side === "welcome" ? "voice-welcome" : "voice-home";
      expect(text(page, box)).toContain(OFFER);
      expect(page.document.querySelector(`#${box} [data-voice="get"]`)?.textContent).toBe("Download");
      expect(asked(page)).toEqual([]);
      expect(imported).toEqual([]);
    }
  });

  it("offers it again, fetching nothing, when a file has gone missing", async () => {
    const d = device();
    const first = await open(d);
    await download(first);
    [...d.kept.values()][0]!.delete(FILES[0]!);
    const imported: string[] = [];
    const again = await open(d, { stored: stored(first), imported });
    expect(text(again, "voice-home")).toContain(OFFER);
    expect(asked(again)).toEqual([]);
    // The library would fetch the missing file itself, with no tap.
    expect(imported).toEqual([]);
  });
});

describe("a browser that has the voice from the trial link", () => {
  it("keeps it, with nothing to download again", async () => {
    const d = device();
    await download(await open(d));
    const imported: string[] = [];
    const later = await open(d, { stored: { "voice-trial": "1", "voice-kept": VERSION, "voice-tried": VERSION }, imported });
    expect(text(later, "voice-foot")).toBe("Use this device's own voice");
    expect(text(later, "voice-home")).toBe("");
    expect(asked(later)).toEqual([]);
    expect(imported.length).toBe(1);
  });
});

const FAILED = "The new voices didn't work here, so you hear this device's own.";
const NOT_FETCHED = "The new voices couldn't be downloaded, so you hear this device's own. Check your connection, then try again.";
const UNTIL_CLOSED = "The new voices work until you close this page, because this browser wouldn't store them. A private tab or a full device can cause that.";

describe("C3: where the files are kept", () => {
  it("is the cache the voice's program reads first", async () => {
    const d = device();
    const page = await open(d);
    await download(page);
    const read = readFileSync("node_modules/phonon-tts/fetch.js", "utf8").match(/export const CACHE_NAME = '([^']+)'/)![1];
    expect([...d.kept.keys()]).toEqual([read]);
  });
});

describe("C4: a download that fails", () => {
  it("says so, and Try again starts it afresh", async () => {
    const d = device({ hub: 503 });
    const page = await open(d);
    await download(page);
    expect(text(page, "voice-home")).toBe(`${NOT_FETCHED}Try again`);
    expect(fault(page)).toBe("What went wrongError: 503 from /voice-files/92741c5/model.q8.gguf.1");
    await new Promise((r) => setTimeout(r, 100));
    expect(page.document.getElementById("announce")!.textContent).toBe(NOT_FETCHED);
    const again = page.document.querySelector('#voice-home [data-voice="get"]');
    expect(again?.textContent).toBe("Try again");
    expect(storedFiles(d)).toEqual([]);
    d.hub = 200;
    const before = asked(page).length;
    await download(page);
    expect(asked(page).slice(before)).toEqual(SERVED);
    expect(storedFiles(d).sort()).toEqual([...FILES].sort());
  });

  it("says the same where the site can't be reached", async () => {
    const page = await open(device({ hub: "unreachable" }));
    await download(page);
    expect(text(page, "voice-home")).toBe(`${NOT_FETCHED}Try again`);
    expect(fault(page)).toContain("Failed to fetch <b>it</b>");
  });

  for (const [storage, why] of [["refused", "storage is refused"], ["full", "the device is full"]] as const) {
    it(`has the voices all the same where the browser's storage is ${storage}, until the page closes, and says so`, async () => {
      const d = device({ storage });
      const given: { cache: boolean; model: { weights: { q8: string }; tokenizer: string; config: string; voices: Record<string, string> } }[] = [];
      const page = await open(d, { program: { PhononTTS: { load: async (options: (typeof given)[0]) => {
        given.push(options);
        return { sampleRate: 24000, synth: async () => new Float32Array(48000), dispose() {} };
      } } } });
      await download(page);
      expect(text(page, "voice-home")).toBe(UNTIL_CLOSED);
      expect(fault(page)).toContain(why);
      expect(text(page, "voice-welcome")).toBe("");
      await new Promise((r) => setTimeout(r, 100));
      expect(page.document.getElementById("announce")!.textContent).toBe(UNTIL_CLOSED);
      // The program is given each file from the page's memory, whole.
      // It isn't asked to copy them back into a storage that has refused them.
      expect(given[0]!.cache).toBe(false);
      const { weights, tokenizer, config, voices } = given[0]!.model;
      const files = [weights.q8, tokenizer, config, ...Object.values(voices)];
      expect(files.length).toBe(FILES.length);
      for (const at of files) expect(at).toMatch(/^blob:/);
      expect(new Set(files).size).toBe(FILES.length);

      // The next opening has nothing of it, and offers it again.
      const later = await open(d, { stored: stored(page) });
      expect(text(later, "voice-home")).toContain(OFFER);
      expect(asked(later)).toEqual([]);
    });
  }

  // A part left in storage, and not read from there, would be fetched again from Hugging Face by the program.
  for (const storage of ["small files only", "the model only"] as const) {
    it(`holds them all in the page where the browser stores ${storage}`, async () => {
      const d = device({ storage });
      const given: { model: { weights: { q8: string }; tokenizer: string; config: string; voices: Record<string, string> } }[] = [];
      const page = await open(d, { program: { PhononTTS: { load: async (options: (typeof given)[0]) => {
        given.push(options);
        return { sampleRate: 24000, synth: async () => new Float32Array(48000), dispose() {} };
      } } } });
      await download(page);
      expect(text(page, "voice-home")).toBe(UNTIL_CLOSED);
      expect(storedFiles(d)).toEqual([]);
      expect(asked(page)).toEqual(SERVED);
      const { weights, tokenizer, config, voices } = given[0]!.model;
      for (const at of [weights.q8, tokenizer, config, ...Object.values(voices)]) expect(at).toMatch(/^blob:/);
      // Nor are their marks where another tab would find them and, with no files beside them, clear them.
      expect(stored(page)).not.toHaveProperty("voice-kept");
      expect(stored(page)).not.toHaveProperty("voice-tried");
    });
  }

  it("takes Download as his word to try again, where the last page died with the voice", async () => {
    const page = await open(device({ storage: "full" }), { stored: { "voice-died": VERSION } });
    await download(page);
    expect(text(page, "voice-home")).toBe(UNTIL_CLOSED);
  });

  it("says that trying again downloads them again, where a voice the page holds won't start", async () => {
    const page = await open(device({ storage: "full" }), { program: standIn({ load: async () => { throw new Error("no start"); } }) });
    await download(page);
    expect(text(page, "voice-home")).toBe(`${FAILED} Trying again means downloading them again.Try again`);
    expect(fault(page)).toContain("no start");
  });

  it("doesn't say so where Try again starts them from the page itself, as after another tab took it for dead", async () => {
    const page = await open(device({ storage: "full" }));
    page.click('#voice-home [data-voice="get"]');
    page.window.localStorage.setItem("voice-died", VERSION);
    await page.settle();
    expect(text(page, "voice-home")).toBe(`${FAILED}Try again`);
    const before = asked(page).length;
    page.click('#voice-home [data-voice="retry"]');
    await page.settle();
    expect(text(page, "voice-home")).toBe(UNTIL_CLOSED);
    expect(asked(page).length).toBe(before);
  });

  it("lets go of what the page holds when he goes back to the device's own voice", async () => {
    const page = await open(device({ storage: "full" }));
    const let_go: string[] = [];
    const URL_ = (page.window as unknown as { URL: { revokeObjectURL: (at: string) => void } }).URL;
    URL_.revokeObjectURL = (at) => void let_go.push(at);
    await download(page);
    page.click('#voice-foot [data-voice="remove"]');
    await page.settle();
    expect(let_go.length).toBe(FILES.length);
    expect(text(page, "voice-home")).toContain(OFFER);
  });
});

describe("C5: going back to the device's own voice", () => {
  it("has a link at the foot of home that removes the files and brings the offer back", async () => {
    const d = device();
    const page = await open(d);
    expect(text(page, "voice-foot")).toBe("");
    await download(page);
    expect(text(page, "voice-foot")).toBe("Use this device's own voice");
    expect(text(page, "voice-home")).toBe("");
    expect(page.document.querySelector("#choose .home")!.lastElementChild!.id).toBe("voice-foot");
    page.click('#voice-foot [data-voice="remove"]');
    await page.settle();
    expect(storedFiles(d)).toEqual([]);
    expect(text(page, "voice-home")).toContain(OFFER);
    expect(text(page, "voice-foot")).toBe("");
    const later = await open(d, { stored: stored(page) });
    expect(text(later, "voice-home")).toContain(OFFER);
    expect(asked(later)).toEqual([]);
  });
});

const CANNOT = "The new voices can't run here, so you hear this device's own.";

describe("C9: a device that can't run the voice", () => {
  const wontStart = standIn({ load: async () => { throw new Error("no adapter"); } });
  const tooSlow = standIn({ load: async () => ({
    sampleRate: 24000, dispose() {},
    synth: async () => { await new Promise((r) => setTimeout(r, 60)); return new Float32Array(2400); },
  }) });

  it("says so where the voice was downloaded, there is no WebGPU any more, and the processor is too slow", async () => {
    const d = device();
    const first = await open(d);
    await download(first);
    d.gpu = false;
    const later = await open(d, { stored: stored(first), program: tooSlow });
    await new Promise((r) => setTimeout(r, 700));
    expect(text(later, "voice-home")).toBe(CANNOT);
    expect(later.document.querySelector("[data-voice]")).toBeNull();
    expect(asked(later)).toEqual([]);
    expect(text(later, "voice-welcome")).toBe("");
  });

  it("says so when it is too slow in the silent try, then and at the next opening", async () => {
    const d = device();
    const page = await open(d, { program: tooSlow });
    await download(page);
    await new Promise((r) => setTimeout(r, 700));
    expect(text(page, "voice-home")).toBe(CANNOT);
    expect(storedFiles(d)).toEqual([]);
    expect(text(page, "voice-foot")).toBe("");
    const later = await open(d, { stored: stored(page) });
    expect(text(later, "voice-home")).toBe(CANNOT);
    expect(asked(later)).toEqual([]);
  });

  const throwsOnce = async (d: Device) => {
    const reloads: string[] = [];
    const page = await open(d, { program: wontStart, reloads });
    await download(page);
    return { page, reloads };
  };

  it("keeps the files the first time the try throws, and Try again loads the page afresh", async () => {
    const d = device();
    const { page, reloads } = await throwsOnce(d);
    for (const id of ["voice-welcome", "voice-home"]) expect(text(page, id)).toBe(`${FAILED}Try again`);
    expect(storedFiles(d).sort()).toEqual([...FILES].sort());
    await new Promise((r) => setTimeout(r, 100));
    expect(page.document.getElementById("announce")!.textContent).toBe(FAILED);
    const before = asked(page).length;
    page.click('#voice-home [data-voice="reload"]');
    await page.settle();
    expect(reloads).toEqual(["reload"]);
    expect(asked(page).length).toBe(before);
    // Taken off and downloaded again on the same page, which makes no second try, it still says what went wrong.
    const said = fault(page);
    expect(said).toContain("no adapter");
    page.click('#voice-foot [data-voice="remove"]');
    await page.settle();
    await download(page);
    expect(text(page, "voice-home")).toBe(`${FAILED}Try again`);
    expect(fault(page)).toBe(said);
  });

  it("makes the try again at the next opening, with nothing downloaded twice", async () => {
    const d = device();
    const { page } = await throwsOnce(d);
    const imported: string[] = [];
    const later = await open(d, { stored: stored(page), imported });
    expect(imported.length).toBe(1);
    expect(asked(later)).toEqual([]);
    expect(text(later, "voice-home")).toBe("");
    expect(text(later, "voice-foot")).toBe("Use this device's own voice");
  });

  it("says it can't run when the try throws the second time running, then and at the next opening", async () => {
    const d = device();
    const { page } = await throwsOnce(d);
    const second = await open(d, { stored: stored(page), program: wontStart });
    expect(text(second, "voice-home")).toBe(CANNOT);
    expect(storedFiles(d)).toEqual([]);
    expect(text(second, "voice-foot")).toBe("");
    const later = await open(d, { stored: stored(second) });
    expect(text(later, "voice-home")).toBe(CANNOT);
    expect(asked(later)).toEqual([]);
  });

  it("counts a throw afresh after a try that ran to its end", async () => {
    const d = device();
    const { page } = await throwsOnce(d);
    const passed = await open(d, { stored: stored(page) });
    passed.click('#voice-foot [data-voice="remove"]');
    await passed.settle();
    const again = await open(d, { stored: stored(passed), program: wontStart });
    await download(again);
    expect(text(again, "voice-home")).toBe(`${FAILED}Try again`);
    expect(storedFiles(d).sort()).toEqual([...FILES].sort());
  });

  it("says it didn't work, with Try again, where a voice that has run here won't load at one opening", async () => {
    const d = device(), reloads: string[] = [];
    const first = await open(d);
    await download(first);
    const dropped = await open(d, { stored: stored(first), program: wontStart, reloads });
    expect(text(dropped, "voice-home")).toBe(`${FAILED}Try again`);
    await new Promise((r) => setTimeout(r, 100));
    expect(dropped.document.getElementById("announce")!.textContent).toBe(FAILED);
    dropped.click('#voice-home [data-voice="reload"]');
    expect(reloads).toEqual(["reload"]);
    const later = await open(d, { stored: stored(dropped) });
    expect(text(later, "voice-home")).toBe("");
    expect(asked(later)).toEqual([]);
  });

  it("offers nothing and says nothing where the voice was never downloaded and there is no WebGPU", async () => {
    for (const side of ["welcome", "train"] as const) {
      const page = await open(device({ gpu: false }), { side });
      for (const id of ["voice-welcome", "voice-home", "voice-foot"]) expect(text(page, id)).toBe("");
      expect(asked(page)).toEqual([]);
    }
  });
});

describe("the voice runs on the device's processor where its graphics chip fails", () => {
  // Each chip's part: it runs the voice, makes it too slowly, or throws as it starts. `asked` says which were tried.
  type Chip = "runs" | "too slow" | "throws" | "hangs" | "slow at first";
  const chips = (webgpu: Chip, cpu: Chip, asked: string[] = []) => ({
    PhononTTS: { load: async ({ device: chip, threads }: { device: "webgpu" | "cpu"; threads: number }) => {
      expect(threads).toBe(2);
      asked.push(chip);
      const does = chip === "webgpu" ? webgpu : cpu;
      if (does === "throws") throw new Error("the chip gave out");
      if (does === "hangs") await new Promise(() => {});
      const slow = async () => { await new Promise((r) => setTimeout(r, 60)); return new Float32Array(2400); };
      const runs = async () => new Float32Array(48000);
      let made = 0;
      return { sampleRate: 24000, dispose() {}, synth: () => (does === "runs" || (does === "slow at first" && ++made > 3) ? runs() : slow()) };
    } },
  });
  const settled = async (page: OpenedPage) => { await new Promise((r) => setTimeout(r, 700)); await page.settle(); };

  for (const graphics of ["throws", "too slow"] as const) {
    it(`tries the processor where the graphics chip ${graphics === "throws" ? graphics : "is too slow"}, and later openings go straight to it`, async () => {
      const d = device(), asked_: string[] = [];
      const page = await open(d, { program: chips(graphics, "runs", asked_) });
      await download(page);
      await settled(page);
      expect(asked_).toEqual(["webgpu", "cpu"]);
      expect(text(page, "voice-home")).toBe("");
      expect(text(page, "voice-foot")).toBe("Use this device's own voice");
      const next: string[] = [];
      const later = await open(d, { stored: stored(page), program: chips(graphics, "runs", next) });
      expect(next).toEqual(["cpu"]);
      expect(text(later, "voice-home")).toBe("");
    });
  }

  it("says it didn't work where the start hangs, so that Try again loads the page afresh", async () => {
    const d = device(), reloads: string[] = [];
    const page = await open(d, { program: chips("throws", "hangs"), reloads });
    await download(page);
    await settled(page);
    expect(text(page, "voice-home")).toBe(`${FAILED}Try again`);
    expect(storedFiles(d).sort()).toEqual([...FILES].sort());
    page.click('#voice-home [data-voice="reload"]');
    expect(reloads).toEqual(["reload"]);
  });

  it("leaves the processor alone where the graphics chip runs it", async () => {
    const d = device(), asked_: string[] = [];
    const page = await open(d, { program: chips("runs", "runs", asked_) });
    await download(page);
    const later = await open(d, { stored: stored(page), program: chips("runs", "runs", asked_) });
    expect(text(later, "voice-foot")).toBe("Use this device's own voice");
    expect(asked_).toEqual(["webgpu", "webgpu"]);
  });

  it("waits out a phone that is busy, and keeps the voice once its processor is free", async () => {
    const d = device();
    const page = await open(d, { program: chips("throws", "slow at first") });
    await download(page);
    await settled(page);
    expect(text(page, "voice-home")).toBe("");
    expect(text(page, "voice-foot")).toBe("Use this device's own voice");
    expect(stored(page)["voice-chip"]).toBe("cpu");
  });

  it("keeps what each chip said for whoever is asked what he saw", async () => {
    const page = await open(device(), { program: chips("too slow", "throws") });
    await download(page);
    await settled(page);
    expect(text(page, "voice-home")).toBe(`${FAILED}Try again`);
    expect(fault(page)).toBe("What went wrongOn the graphics chip: too slow. On the processor: Error: the chip gave out");
  });

  it("says it can't run only once both are too slow", async () => {
    const d = device();
    const page = await open(d, { program: chips("too slow", "too slow") });
    await download(page);
    await settled(page);
    expect(text(page, "voice-home")).toBe(CANNOT);
    expect(storedFiles(d)).toEqual([]);
  });

  it("goes on speaking from the processor where the browser gives no graphics adapter any more", async () => {
    const d = device();
    const page = await open(d, { program: chips("throws", "runs") });
    await download(page);
    for (const gone of [false, "no adapter"] as const) {
      d.gpu = gone;
      const asked_: string[] = [];
      const later = await open(d, { stored: stored(page), program: chips("throws", "runs", asked_) });
      expect(asked_).toEqual(["cpu"]);
      expect(text(later, "voice-home")).toBe("");
      expect(text(later, "voice-foot")).toBe("Use this device's own voice");
    }
  });

  for (const gone of [false, "no adapter"] as const) {
    it(`tries the processor alone where the graphics adapter the voice ran on is gone (${gone || "no WebGPU"})`, async () => {
      const d = device();
      const first = await open(d);
      await download(first);
      d.gpu = gone;
      const asked_: string[] = [];
      const later = await open(d, { stored: stored(first), program: chips("throws", "runs", asked_) });
      await settled(later);
      expect(asked_).toEqual(["cpu"]);
      expect(text(later, "voice-home")).toBe("");
      expect(text(later, "voice-foot")).toBe("Use this device's own voice");
    });
  }

  for (const processor of ["too slow", "throws"] as const) {
    it(`keeps the voice for when a graphics adapter that has gone for a while comes back, where the processor ${processor === "throws" ? processor : "is too slow"}`, async () => {
      const d = device();
      let kept = stored(await (async () => { const p = await open(d); await download(p); return p; })());
      d.gpu = "no adapter";
      for (let opening = 0; opening < 3; opening++) {
        const without = await open(d, { stored: kept, program: chips("throws", processor) });
        await settled(without);
        expect(text(without, "voice-home")).toBe(CANNOT);
        kept = stored(without);
      }
      expect(storedFiles(d).sort()).toEqual([...FILES].sort());
      d.gpu = true;
      const back = await open(d, { stored: kept, program: chips("runs", processor) });
      await settled(back);
      expect(text(back, "voice-home")).toBe("");
      expect(text(back, "voice-foot")).toBe("Use this device's own voice");
    });
  }

  it("tries the processor at the next opening where the graphics chip passed the try and wouldn't start later", async () => {
    const d = device();
    const first = await open(d);
    await download(first);
    const broke = await open(d, { stored: stored(first), program: chips("throws", "runs") });
    expect(text(broke, "voice-home")).toBe(`${FAILED}Try again`);
    const asked_: string[] = [];
    const next = await open(d, { stored: stored(broke), program: chips("throws", "runs", asked_) });
    await settled(next);
    expect(asked_).toEqual(["cpu"]);
    expect(text(next, "voice-home")).toBe("");
    const then: string[] = [];
    await open(d, { stored: stored(next), program: chips("throws", "runs", then) });
    expect(then).toEqual(["cpu"]);
  });

  it("goes back to the graphics chip where that failed once and the processor is too slow", async () => {
    const d = device();
    const first = await open(d);
    await download(first);
    const broke = await open(d, { stored: stored(first), program: chips("throws", "runs") });
    const asked_: string[] = [];
    const next = await open(d, { stored: stored(broke), program: chips("runs", "too slow", asked_) });
    await settled(next);
    expect(asked_).toEqual(["cpu", "webgpu"]);
    const then: string[] = [];
    const later = await open(d, { stored: stored(next), program: chips("runs", "too slow", then) });
    expect(then).toEqual(["webgpu"]);
    expect(text(later, "voice-home")).toBe("");
  });

  for (const [died, other] of [["webgpu", "cpu"], ["cpu", "webgpu"]] as const) {
    it(`begins with ${other} at Try again, once the page has died with the voice on ${died}`, async () => {
      const d = device(), asked_: string[] = [];
      const first = await open(d, { program: chips(died === "webgpu" ? "runs" : "throws", "runs") });
      await download(first);
      const page = await open(d, { stored: { ...stored(first), "voice-busy": VERSION }, program: chips("runs", "runs", asked_) });
      expect(text(page, "voice-home")).toBe(`${FAILED}Try again`);
      expect(asked_).toEqual([]);
      page.click('#voice-home [data-voice="retry"]');
      await settled(page);
      expect(asked_).toEqual([other]);
      expect(text(page, "voice-home")).toBe("");
    });
  }

  it("keeps the voice it has at Try again, where a second tab marked this page as died", async () => {
    const d = device(), asked_: string[] = [];
    const { PhononTTS } = chips("runs", "runs", asked_);
    // The second tab opens as this one starts the voice, takes its mark for that of a page that died, and marks its
    // chip as the one that failed.
    const page: OpenedPage = await open(d, { program: { PhononTTS: { load: (o: Parameters<typeof PhononTTS.load>[0]) => {
      page.window.localStorage.setItem("voice-died", VERSION);
      page.window.localStorage.setItem("voice-failed-on", "webgpu");
      setTimeout(() => page.window.localStorage.removeItem("voice-tried"), 20);
      return PhononTTS.load(o);
    } } } });
    await download(page);
    expect(text(page, "voice-home")).toBe(`${FAILED}Try again`);
    page.click('#voice-home [data-voice="retry"]');
    await settled(page);
    expect(asked_).toEqual(["webgpu"]);
    expect(text(page, "voice-home")).toBe("");
    expect(stored(page)["voice-tried"]).toBe(VERSION);
    const then: string[] = [];
    await open(d, { stored: stored(page), program: chips("runs", "runs", then) });
    expect(then).toEqual(["webgpu"]);
  });

  it("holds nothing against a chip that failed while the page was hidden", async () => {
    const d = device(), asked_: string[] = [];
    let hidden = false, failing = true;
    const page: OpenedPage = await open(d, { program: { PhononTTS: { load: async ({ device: chip }: { device: string }) => {
      asked_.push(chip);
      if (failing) {
        failing = false;
        show(true);
        setTimeout(() => show(false), 50);
        throw new Error("the page was hidden");
      }
      return { sampleRate: 24000, dispose() {}, synth: async () => new Float32Array(48000) };
    } } } });
    Object.defineProperty(page.document, "hidden", { get: () => hidden, configurable: true });
    const show = (to: boolean) => { hidden = to; page.document.dispatchEvent(new (page.window as any).Event("visibilitychange")); };
    await download(page);
    await settled(page);
    expect(asked_).toEqual(["webgpu", "webgpu"]);
    expect(stored(page)["voice-chip"]).toBe("webgpu");
  });

  it("keeps the files, and tries again another day, where a device that has run the voice is too slow today", async () => {
    const d = device();
    await download(await open(d));
    // What a device that has had the voice since before the processor was tried has kept.
    const broke = await open(d, { stored: { "voice-kept": VERSION, "voice-tried": VERSION }, program: chips("throws", "runs") });
    const slow = await open(d, { stored: stored(broke), program: chips("too slow", "too slow") });
    await settled(slow);
    expect(text(slow, "voice-home")).toBe(CANNOT);
    expect(storedFiles(d).sort()).toEqual([...FILES].sort());
    const next = await open(d, { stored: stored(slow), program: chips("runs", "too slow") });
    await settled(next);
    expect(text(next, "voice-home")).toBe("");
    expect(text(next, "voice-foot")).toBe("Use this device's own voice");
  });

  it("asks nothing of the processor once he has gone back to the device's own voice", async () => {
    const d = device(), asked_: string[] = [];
    const page = await open(d, { program: chips("too slow", "runs", asked_) });
    page.click('#voice-home [data-voice="get"]');
    await new Promise((r) => setTimeout(r, 40));
    expect(asked_).toEqual(["webgpu"]);
    page.click('#voice-foot [data-voice="remove"]');
    await settled(page);
    expect(asked_).toEqual(["webgpu"]);
    expect(storedFiles(d)).toEqual([]);
    expect(text(page, "voice-home")).toContain(OFFER);
  });

  it("times the processor no more once he has gone back to the device's own voice", async () => {
    const d = device();
    let made = 0;
    const page = await open(d, { program: { PhononTTS: { load: async ({ device: chip }: { device: string }) => {
      if (chip === "webgpu") throw new Error("the chip gave out");
      return { sampleRate: 24000, dispose() {}, synth: async () => { made++; await new Promise((r) => setTimeout(r, 60)); return new Float32Array(2400); } };
    } } } });
    page.click('#voice-home [data-voice="get"]');
    await new Promise((r) => setTimeout(r, 100));
    page.click('#voice-foot [data-voice="remove"]');
    await settled(page);
    expect(made).toBe(2);
  });

  it("starts the count of throws afresh once the processor has taken over", async () => {
    const d = device();
    const first = await open(d, { program: chips("throws", "throws") });
    await download(first);
    expect(stored(first)["voice-threw"]).toBeTruthy();
    const next = await open(d, { stored: stored(first), program: chips("throws", "runs") });
    await settled(next);
    expect(stored(next)["voice-threw"]).toBeUndefined();
  });

  // Marks left by the site as it was when it tried the graphics chip alone.
  it("offers the voice again where only the graphics chip was tried and couldn't run it", async () => {
    const page = await open(device(), { stored: { "voice-cannot": VERSION } });
    expect(text(page, "voice-home")).toContain(OFFER);
  });

  it("tries the processor, with nothing downloaded again, where only the graphics chip was tried and threw once", async () => {
    const d = device(), asked_: string[] = [];
    await download(await open(d));
    const page = await open(d, { stored: { "voice-kept": VERSION, "voice-threw": VERSION }, program: chips("throws", "runs", asked_) });
    await settled(page);
    expect(asked_).toEqual(["webgpu", "cpu"]);
    expect(asked(page)).toEqual([]);
    expect(text(page, "voice-home")).toBe("");
  });
});
