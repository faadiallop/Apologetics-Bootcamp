import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage, type SiteRequest } from "./page-harness";

// Blueprint #537, T3: a sitting goes on when the new voice can't, on an iPhone too.

const VERSION = "0.10.1/92741c5";
const ON_DEVICE = { "voice-kept": VERSION, "voice-tried": VERSION };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const GETTING = "Getting the coach's voice ready…";
const REPLY = "Welcome to training. Here is the first thing.";
const SENTENCES = ["Welcome to training.", "Here is the first thing."];

const held = <T = void>() => {
  let yes!: (value: T) => void, no!: (error: Error) => void;
  const promise = new Promise<T>((a, b) => ((yes = a), (no = b)));
  promise.catch(() => {});
  return { promise, yes, no };
};

type Opts = {
  stored?: Record<string, string>;
  iphone?: boolean;
  load?: () => Promise<unknown>;
  turns?: object[];
  hearing?: string;
  // How long each sentence of the stand-in voice lasts, and which sentence it fails on, counted from 1.
  seconds?: number;
  fail?: number;
};

let pages: OpenedPage[] = [];
afterEach(async () => { for (const p of pages.splice(0)) await p.close(); });

async function open({ stored = ON_DEVICE, iphone = false, load = async () => {}, turns = [], hearing, seconds = 0.01, fail = 0 }: Opts = {}) {
  const heard = {
    loads: 0, made: [] as string[], browser: [] as string[], cancels: 0, sessions: [] as string[], mics: 0, contexts: 0, reloads: 0, hidden: false, frozen: null as number | null,
    long: [] as (() => void)[], answers: [...turns], fail, seconds, refused: 0, stopped: 0, now: () => 0,
    // What the stand-in voice waits for before it gives a sentence's sound.
    making: null as (() => Promise<void>) | null,
  };
  const program = { PhononTTS: { load: async () => {
    heard.loads++;
    await load();
    return {
      sampleRate: 24000, dispose() {},
      synth: async () => new Float32Array(48000),
      async *stream(text: string) {
        if (heard.made.push(text) === heard.fail) throw new Error("the voice failed");
        if (heard.making) await heard.making();
        yield new Float32Array(Math.round(24000 * heard.seconds));
      },
    };
  } } };
  const page = await openPage(
    (r: SiteRequest) => {
      if (r.path.startsWith("/voice-files/")) return new Response("voice bytes");
      if (r.path === "/api/cards") return json({ groups: {} });
      if (r.path === "/api/status") return json({ name: "Sam", allowance: true, hearing, sittings_left: { today: 2, month: 30 }, sittings_a_day: 2 });
      if (r.path === "/api/turn") {
        const answer = heard.answers.shift() ?? { session_id: "s1", reply: REPLY };
        return typeof answer === "function" ? (answer as () => Response)() : json(answer);
      }
      return json({});
    },
    {
      hash: "#path/islam",
      stored: { "invite-code": "invited", "home-side": "train", ...stored },
      prepare: (window) => {
        const w = window as unknown as Record<string, any>;
        if (iphone) Object.defineProperty(window.navigator, "userAgent", { value: IPHONE, configurable: true });
        Object.defineProperty(window.navigator, "gpu", { value: { requestAdapter: async () => ({}) }, configurable: true });
        const audioSession = { set type(t: string) { heard.sessions.push(t); }, get type() { return heard.sessions.at(-1) ?? "auto"; } };
        Object.defineProperty(window.navigator, "audioSession", { value: audioSession, configurable: true });
        const files = new Map<string, unknown>();
        const real = Boolean(stored["voice-kept"]);
        w.caches = {
          open: async () => ({ match: async (url: string) => (real ? {} : files.get(url)), put: async (url: string, res: unknown) => void files.set(url, res) }),
          delete: async () => files.clear(),
        };
        w.importVoice = async () => program;
        w.speechSynthesis = {
          getVoices: () => [{ name: "Microsoft David", lang: "en-US", voiceURI: "david", default: true }],
          speak: (u: { text: string; onend?: () => void }) => { heard.browser.push(u.text); setTimeout(() => u.onend?.(), 0); },
          cancel: () => heard.cancels++,
        };
        const began = performance.now();
        heard.now = () => (performance.now() - began) / 1000;
        w.AudioContext = class {
          state = "running";
          destination = {};
          audioWorklet = { addModule: async () => {} };
          constructor() { heard.contexts++; }
          get currentTime() { return heard.frozen ?? heard.now(); }
          async resume() {}
          async close() {}
          createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
          createBuffer(_: number, length: number, rate: number) { const data = new Float32Array(length); return { duration: length / rate, getChannelData: () => data }; }
          createBufferSource() { return { connect() {}, disconnect() {}, start() {}, stop() {} }; }
        };
        w.AudioWorkletNode = class { port = {}; };
        w.URL.createObjectURL = () => "blob:capture";
        w.URL.revokeObjectURL = () => {};
        w.WebSocket = class { static CONNECTING = 0; static OPEN = 1; readyState = 0; send() {} close() {} };
        w.TextDecoderStream = (globalThis as unknown as { TextDecoderStream: unknown }).TextDecoderStream;
        // Safari gives no microphone while the page's audio session is set to anything that can't record.
        (window.navigator as any).mediaDevices.getUserMedia = async () => {
          if (!["auto", "play-and-record"].includes(audioSession.type)) {
            heard.refused++;
            throw Object.assign(new Error("AudioSession category is not compatible with audio capture"), { name: "InvalidStateError" });
          }
          heard.mics++;
          return { getTracks: () => [{ stop: () => heard.stopped++ }] };
        };
        Object.defineProperty(window.document, "hidden", { get: () => heard.hidden, configurable: true });
        // The page's long waits are fired by the test, not waited out.
        const timer = w.setTimeout.bind(window);
        w.setTimeout = (fn: (...args: unknown[]) => void, ms: number, ...args: unknown[]) => (ms >= 30000 ? heard.long.push(() => fn(...args)) : timer(fn, ms, ...args));
      },
    },
  );
  pages.push(page);
  const window = page.window as unknown as Record<string, any>;
  window.location.reload = () => heard.reloads++;
  const wait = async (ms = 60) => { await new Promise((r) => setTimeout(r, ms)); await page.settle(); };
  const text = (id: string) => {
    const el = page.document.getElementById(id);
    if (!el || (el as unknown as { hidden: boolean }).hidden) return "";
    // Without the browser's own words for what went wrong, which are folded away under a line.
    return (el.textContent ?? "").replace(el.querySelector("details")?.textContent ?? "", "").replace(/\s+/g, " ").trim();
  };
  return {
    page, heard, wait, text,
    words: () => heard.browser.filter((t) => t.trim()),
    start: async () => { page.click('[data-act="start"]'); await wait(); },
    end: async () => { page.click("#end"); await wait(); },
    visibility: async (hidden: boolean) => { heard.hidden = hidden; page.document.dispatchEvent(new page.window.Event("visibilitychange")); await wait(); },
    stored: () => {
      const s = page.window.localStorage;
      return Object.fromEntries(Array.from({ length: s.length }, (_, i) => [s.key(i)!, s.getItem(s.key(i)!)!]));
    },
  };
}

describe("C19: the voice is settled at the tap that starts a sitting", () => {
  it("starts loading the new voice when the page opens, and it speaks for the sitting", async () => {
    const t = await open();
    expect(t.heard.loads).toBe(1);
    await t.start();
    expect(t.heard.made).toEqual(SENTENCES);
    expect(t.words()).toEqual([]);
  });

  it("says it is getting the voice ready while a sitting started sooner waits for it", async () => {
    const loading = held();
    const t = await open({ load: () => loading.promise });
    await t.start();
    expect(t.text("live-head")).toBe(GETTING);
    expect(t.heard.made).toEqual([]);
    expect(t.words()).toEqual([]);
    loading.yes();
    await t.wait();
    expect(t.heard.made).toEqual(SENTENCES);
    expect(t.text("live-head")).not.toBe(GETTING);
  });

  it("counts it as failed after thirty seconds, and the browser's voice speaks", async () => {
    const t = await open({ load: () => new Promise(() => {}) });
    await t.start();
    expect(t.words()).toEqual([]);
    for (const fire of t.heard.long.splice(0)) fire();
    await t.wait();
    expect(t.words()).toEqual(SENTENCES);
    expect(t.text("live-head")).not.toBe(GETTING);
  });

  it("waits again at the next sitting for a voice that came too late", async () => {
    const loads = [held(), held()];
    let n = 0;
    const t = await open({ load: () => loads[n++]!.promise });
    await t.start();
    for (const fire of t.heard.long.splice(0)) fire();
    await t.wait();
    loads[0]!.yes();
    await t.wait();
    await t.end();
    t.page.window.location.hash = "#path/islam";
    await t.wait();
    await t.start();
    expect(t.text("live-head")).toBe(GETTING);
  });

  it("keeps the browser's voice for a whole sitting begun before the new one was on the device, which speaks from the next", async () => {
    const loading = held(), reply = { session_id: "s1", reply: REPLY };
    const t = await open({ stored: { "voice-kept": VERSION }, load: () => loading.promise, turns: [reply] });
    await t.start();
    loading.yes();
    await t.wait();
    expect(t.stored()["voice-tried"]).toBe(VERSION);
    t.page.click("#centre");
    await t.wait();
    expect(t.heard.made).toEqual([]);
    await t.end();
    t.page.window.location.hash = "#path/islam";
    await t.wait();
    await t.start();
    expect(t.heard.made).toEqual(SENTENCES);
  });
});

const NEXT = { topic: "crucifixion", topic_name: "Was Jesus crucified?", member: "Academic" };
const COACHED = {
  session_id: "practice-1", reply: "<member>Peace be with you.</member> Coach here. That worked well.", round: "ended: practice", in_round: false,
  sitting_closed: true, sittings_left: { today: 1, month: 29 },
  practice_end: { worked: "Which Injil do you mean?", try_saying: "Which Gospel did they have?", next: NEXT },
};
async function startPractice(t: Awaited<ReturnType<typeof open>>) {
  const b = t.page.document.createElement("button");
  b.id = "try-practice";
  b.dataset.act = "practice";
  b.dataset.group = "islam";
  t.page.document.body.appendChild(b);
  t.page.click("#try-practice");
  await t.wait();
}

describe("C20: the tap opens the page's own sound, and on an iPhone the microphone", () => {
  for (const hearing of ["flux", "whisper"]) {
    it(`on an iPhone, at the tap itself, opens sound and microphone to play and record (${hearing} hearing), and never touches the browser's speech`, async () => {
      const loading = held();
      const t = await open({ iphone: true, hearing, load: () => loading.promise });
      let ears = 0;
      (t.page.window as unknown as Record<string, any>).vad.MicVAD.new = async () => { ears++; return { start() {}, pause() {}, destroy() {} }; };
      t.page.click('[data-act="start"]');
      expect(t.heard.contexts).toBeGreaterThan(0);
      expect(t.heard.sessions).toEqual(["play-and-record"]);
      expect(hearing === "flux" ? t.heard.mics : ears).toBe(1);
      loading.yes();
      await t.wait(150);
      t.page.click("#centre");
      await t.wait(150);
      await t.end();
      expect(t.heard.browser).toEqual([]);
      expect(t.heard.cancels).toBe(0);
      expect(t.heard.sessions.at(-1)).toBe("playback");
    });
  }

  it("on an iPhone, plays Replay after a practice with the microphone closed, to playback", async () => {
    const t = await open({ iphone: true, hearing: "flux", turns: [COACHED] });
    await startPractice(t);
    await t.wait(150);
    expect(t.heard.sessions.at(-1)).toBe("playback");
    const before = t.heard.made.length;
    t.page.click("#coaching-voice");
    await t.wait(150);
    expect(t.heard.made.length).toBeGreaterThan(before);
    expect(t.heard.sessions.at(-1)).toBe("playback");
    expect(t.heard.browser).toEqual([]);
    expect(t.heard.cancels).toBe(0);
  });

  it("elsewhere, opens the page's sound at the tap and leaves the microphone and the audio session be", async () => {
    const loading = held();
    const t = await open({ hearing: "flux", load: () => loading.promise });
    t.page.click('[data-act="start"]');
    expect(t.heard.contexts).toBeGreaterThan(0);
    expect(t.heard.sessions).toEqual([]);
    expect(t.heard.mics).toBe(0);
  });
});

const startNext = (t: Awaited<ReturnType<typeof open>>) => t.page.click("#coaching-start button");

describe("C20: a sitting in the browser's voice can open the microphone after the new voice was used", () => {
  const HEARING = { iphone: true, hearing: "flux" } as const;

  // The sitting that follows asks for the microphone, and Safari gives it.
  async function givesTheMicrophone(t: Awaited<ReturnType<typeof open>>, tap: () => void) {
    const before = t.heard.mics;
    tap();
    await t.wait(200);
    expect(t.heard.refused).toBe(0);
    expect(t.heard.mics).toBeGreaterThan(before);
    expect(t.words().length).toBeGreaterThan(0);
  }
  async function startFromHome(t: Awaited<ReturnType<typeof open>>) {
    t.page.window.location.hash = "#path/islam";
    await t.wait();
    await givesTheMicrophone(t, () => t.page.click('[data-act="start"]'));
  }

  it("after a sitting in the new voice, End and \"Use this device's own voice\"", async () => {
    const t = await open(HEARING);
    await t.start();
    await t.end();
    t.page.click('[data-voice="remove"]');
    await t.wait();
    await startFromHome(t);
  });

  it("after a Replay in which the new voice fails, and Replay again, at Start this practice", async () => {
    const t = await open({ ...HEARING, fail: 4, turns: [COACHED] });
    await startPractice(t);
    await t.wait(200);
    t.page.click("#coaching-voice");
    await t.wait(200);
    t.page.click("#coaching-voice");
    await t.wait(200);
    // Idle after the failure, the page is set to playback again.
    expect(t.heard.sessions.at(-1)).toBe("playback");
    await givesTheMicrophone(t, () => startNext(t));
  });

  it("after a sitting in the new voice, End, and the voice marked as died by a second window", async () => {
    const t = await open(HEARING);
    await t.start();
    await t.end();
    t.page.window.localStorage.setItem("voice-died", VERSION);
    await startFromHome(t);
  });
});

describe("C20: Start this practice, tapped while Replay speaks, keeps the microphone that tap opened", () => {
  it("leaves it open, to play and record, while the practice speaks", async () => {
    const t = await open({ iphone: true, hearing: "flux", turns: [COACHED] });
    await startPractice(t);
    await t.wait(200);
    t.heard.seconds = 20;
    t.page.click("#coaching-voice");
    await t.wait(150);
    const before = { mics: t.heard.mics, stopped: t.heard.stopped };
    startNext(t);
    await t.wait(200);
    expect(t.heard.mics).toBe(before.mics + 1);
    expect(t.heard.stopped).toBe(before.stopped);
    expect(t.heard.sessions.at(-1)).toBe("play-and-record");
  });
});

// A reply whose parts the test sends when it likes.
function inParts() {
  let sent!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => { sent = c; } });
  return {
    answer: () => new Response(body, { headers: { "content-type": "text/event-stream" } }),
    send: (event: object) => sent.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`)),
    close: () => sent.close(),
  };
}

describe("the wait between the member's goodbye and the coaching", () => {
  for (const [voice, stored] of [["new", ON_DEVICE], ["browser's", {}]] as const) {
    it(`is shown as a wait with no Time out, and the coaching is then said, in the ${voice} voice`, async () => {
      const reply = inParts();
      const t = await open({ stored, turns: [reply.answer] });
      await startPractice(t);
      reply.send({ say: "Here's Bilal. <member>Peace be with you.</member> " });
      await t.wait(500);
      const said = () => [...t.heard.made, ...t.words()];
      expect(said()).toEqual(["Here's Bilal.", "Peace be with you."]);
      expect(t.text("live-head")).toBe("Thinking…");
      expect(t.text("centre")).toBe("");
      expect(t.page.document.getElementById("live")!.classList.contains("speaking")).toBe(false);
      t.heard.seconds = 20;
      reply.send({ say: "Coach here. " });
      await t.wait(500);
      expect(said().at(-1)).toBe("Coach here.");
      expect(t.text("live-head")).toBe("Coach is speaking");
    });
  }

  const NOT_THEN = {
    "while more of the member's words may come": { begin: startPractice, say: "Here's Bilal. <member>Peace be with you. " },
    "in a round of the training": { begin: (t: Awaited<ReturnType<typeof open>>) => t.start(), say: "Here's Bilal. <member>Peace be with you.</member> " },
  };
  for (const [when, { begin, say }] of Object.entries(NOT_THEN)) {
    it(`is not shown ${when}`, async () => {
      const reply = inParts();
      const t = await open({ turns: [reply.answer] });
      await begin(t);
      reply.send({ say });
      await t.wait(500);
      expect(t.heard.made).toEqual(["Here's Bilal.", "Peace be with you."]);
      expect(t.text("live-head")).toBe("Bilal is speaking");
      expect(t.text("centre")).toBe("Time out");
    });
  }

  it("does not make the coaching screen say that the coaching is finished while its first words are being made", async () => {
    const reply = inParts();
    const t = await open({ turns: [reply.answer] });
    await startPractice(t);
    reply.send({ say: "Here's Bilal. <member>Peace be with you.</member> " });
    await t.wait(500);
    expect(t.text("live-head")).toBe("Thinking…");
    t.heard.making = () => new Promise(() => {});
    reply.send({ say: "Coach here. " });
    reply.send({ end: { status: 200, ...COACHED } });
    await t.wait();
    expect(t.text("coaching-status")).toContain("Coach is speaking");
  });

  it("is not shown over the browser's voice, where the new one breaks on the coach's first words", async () => {
    const reply = inParts();
    const t = await open({ seconds: 40, fail: 3, turns: [reply.answer] });
    (t.page.window as any).speechSynthesis.speak = (u: { text: string }) => t.heard.browser.push(u.text);
    await startPractice(t);
    reply.send({ say: "Here's Bilal. <member>Peace be with you.</member> Coach here. " });
    await t.wait(500);
    const due = async (at: number, order: "in turn" | "last first") => {
      t.heard.frozen = at;
      const fires = t.heard.long.splice(0);
      for (const fire of order === "in turn" ? fires : fires.reverse()) fire();
      await t.wait();
    };
    await due(50, "in turn");
    expect(t.text("live-head")).toBe("Bilal is speaking");
    // Two of the page's waits are for the end of his words, and either can be the first to fire.
    await due(90, "last first");
    expect(t.words()).toEqual(["Coach here."]);
    expect(t.text("live-head")).toBe("Coach is speaking");
  });

  // Every headline shown from the wait for a reply to his turn, where the reply comes whole.
  async function headlines(seconds: number, making: (() => Promise<void>) | null) {
    const reply = inParts(), words = "Here's Bilal. <member>Peace be with you. How are you?</member> Coach here. <member>One more thing.</member>";
    const t = await open({ seconds, turns: [reply.answer] });
    await startPractice(t);
    t.heard.making = making;
    const shown = [t.text("live-head")];
    new t.page.window.MutationObserver((changes) => {
      for (const { textContent } of changes.flatMap((c) => [...c.addedNodes])) if (textContent && textContent !== shown.at(-1)) shown.push(textContent);
    }).observe(t.page.document.getElementById("live-head")!, { childList: true });
    reply.send({ say: words });
    reply.send({ end: { status: 200, session_id: "practice-1", reply: words } });
    reply.close();
    await t.wait(2500);
    return shown;
  }

  it("is not shown where the coach's words are made in time, nor once the reply has been said", async () => {
    expect(await headlines(0.2, null)).toEqual(["Thinking…", "Coach is speaking", "Bilal is speaking", "Coach is speaking", "Bilal is speaking", "Your turn: speak now"]);
  }, 20_000);

  it("is shown while the coach's words are still being made, and not while the member's are", async () => {
    const slowly = () => new Promise<void>((r) => setTimeout(r, 300));
    expect(await headlines(0.02, slowly)).toEqual(["Thinking…", "Coach is speaking", "Bilal is speaking", "Thinking…", "Coach is speaking", "Bilal is speaking", "Your turn: speak now"]);
  }, 20_000);
});

describe("C30: a practice started while the coach is still speaking goes on to the trainee's turn", () => {
  const streamed = (answer: typeof COACHED) => () => new Response(
    [{ say: answer.reply }, { end: { status: 200, ...answer } }].map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""),
    { headers: { "content-type": "text/event-stream" } },
  );
  const OFFERED = { ...COACHED, sitting_closed: false, second_try: { finish: "Keep that line. That is all for today." } };

  // The next practice is started over the coach's words, and nothing left of them may move it from the trainee's turn.
  async function goesOn(t: Awaited<ReturnType<typeof open>>) {
    t.heard.seconds = 0.01;
    const said = t.heard.made.length;
    startNext(t);
    await t.wait(300);
    expect(t.heard.made.slice(said)).toEqual(SENTENCES);
    expect(t.text("live-head")).toBe("Your turn: speak now");
  }

  it("at a practice's end", async () => {
    const t = await open({ seconds: 20, turns: [streamed(COACHED)] });
    await startPractice(t);
    await goesOn(t);
  });

  it("in a Replay", async () => {
    const t = await open({ turns: [COACHED] });
    await startPractice(t);
    await t.wait(200);
    t.heard.seconds = 20;
    t.page.click("#coaching-voice");
    await t.wait(150);
    await goesOn(t);
  });

  async function skip(t: Awaited<ReturnType<typeof open>>) {
    await startPractice(t);
    await t.wait(200);
    expect(t.page.document.getElementById("centre")!.textContent).toBe("Skip");
    t.heard.seconds = 20;
    t.page.click("#centre");
    await t.wait(200);
  }

  it("after a second try that was skipped", async () => {
    const t = await open({ turns: [OFFERED, COACHED] });
    await skip(t);
    await goesOn(t);
  });

  it("after a second try that was cut short", async () => {
    const t = await open({ turns: [OFFERED, () => json({ error: "no" }, 500)] });
    await skip(t);
    await goesOn(t);
  });
});

const READY = "The new voices are ready.";
describe("C21: an iPhone page that has spoken in the browser's voice keeps it until loaded afresh", () => {
  async function downloadAfterBrowserSitting(iphone: boolean) {
    const t = await open({ iphone, stored: {} });
    await t.start();
    expect(t.words()).toEqual(SENTENCES);
    await t.end();
    t.page.window.location.hash = "#home";
    await t.wait();
    t.page.click('#voice-home [data-voice="get"]');
    await t.wait(200);
    expect(t.stored()["voice-tried"]).toBe(VERSION);
    return t;
  }

  it("says on home that the new voices are ready, and Use them now loads the page afresh", async () => {
    const t = await downloadAfterBrowserSitting(true);
    expect(t.text("voice-home")).toBe(`${READY}Use them now`);
    t.page.window.location.hash = "#path/islam";
    await t.wait();
    await t.start();
    expect(t.heard.made).toEqual([]);
    await t.end();
    t.page.click('#voice-home [data-voice="reload"]');
    expect(t.heard.reloads).toBe(1);
  });

  it("says nothing of it elsewhere, where the next sitting speaks in the new voice", async () => {
    const t = await downloadAfterBrowserSitting(false);
    expect(t.text("voice-home")).toBe("");
    t.page.window.location.hash = "#path/islam";
    await t.wait();
    await t.start();
    expect(t.heard.made).toEqual(SENTENCES);
  });

  it("says that the new voices didn't work, not that they are ready, where they wouldn't load", async () => {
    const t = await open({ iphone: true, load: async () => { throw new Error("no connection"); } });
    await t.start();
    t.page.click("#centre");
    await t.wait();
    expect(t.words()).toEqual(SENTENCES);
    await t.end();
    expect(t.text("voice-home")).toBe(`${DIDNT}Try again`);
    expect(t.page.document.querySelector("#voice-home details")?.textContent).toBe("What went wrongOn the graphics chip: Error: no connection");
  });

  it("says nothing of it on an iPhone whose page has not spoken in the browser's voice", async () => {
    const t = await open({ iphone: true });
    expect(t.text("voice-home")).toBe("");
  });
});

const STOPPED = "The coach's voice stopped";
const TAP_AGAIN = "Tap Again to hear him in this device's own voice";
describe("C23: on an iPhone, where the browser's voice needs a tap, a new voice that fails waits for one", () => {
  const centre = (t: Awaited<ReturnType<typeof open>>) => t.page.document.getElementById("centre")!;

  it("says so on the live screen and to a screen reader, and Again says his last reply over in the browser's voice, at the tap", async () => {
    const t = await open({ iphone: true, fail: 2 });
    await t.start();
    await t.wait(150);
    expect(t.text("live-head")).toBe(STOPPED);
    expect(t.text("live-sub")).toBe(TAP_AGAIN);
    expect(t.text("announce")).toBe(`${STOPPED}. ${TAP_AGAIN}`);
    expect(t.heard.browser).toEqual([]);
    expect(centre(t).textContent).toBe("Again");
    expect(centre(t).getAttribute("aria-disabled")).toBe("false");
    t.page.click("#centre");
    expect(t.heard.browser).toEqual([SENTENCES[0]]);
    await t.wait(150);
    expect(t.words()).toEqual(SENTENCES);
    expect(t.text("live-head")).toBe("Your turn: speak now");
    // The reply to his answer is said with no tap.
    t.page.click("#centre");
    await t.wait(150);
    expect(t.words()).toEqual([...SENTENCES, ...SENTENCES]);
    expect(t.text("live-head")).toBe("Your turn: speak now");
  });

  it("shows Again in a round too, and the sitting goes on from there in that voice", async () => {
    const t = await open({ iphone: true, fail: 3, turns: [{ session_id: "s1", reply: "Here's Bilal. <member>Peace to you.</member>" }, { session_id: "s1", reply: "<member>Sit down.</member>" }] });
    await t.start();
    await t.wait(150);
    t.page.click("#centre");
    await t.wait(150);
    expect(t.heard.browser).toEqual([]);
    expect(t.text("live-head")).toBe(STOPPED);
    expect(centre(t).textContent).toBe("Again");
    t.page.click("#centre");
    await t.wait(150);
    expect(t.words()).toEqual(["Sit down."]);
    expect(t.text("live-head")).toBe("Your turn: speak now");
  });

  it("waits for the tap too when the voice is not ready in thirty seconds", async () => {
    const t = await open({ iphone: true, load: () => new Promise(() => {}) });
    await t.start();
    for (const fire of t.heard.long.splice(0)) fire();
    await t.wait(150);
    expect(t.text("live-head")).toBe(STOPPED);
    expect(t.words()).toEqual([]);
    t.page.click("#centre");
    await t.wait(150);
    expect(t.words()).toEqual(SENTENCES);
  });

  it("does the same in practice, and the conversation goes on from there", async () => {
    const t = await open({ iphone: true, fail: 1, turns: [{ session_id: "p1", reply: "Here's Bilal. <member>Peace to you.</member>" }] });
    await startPractice(t);
    await t.wait(150);
    expect(t.text("live-head")).toBe(STOPPED);
    expect(centre(t).textContent).toBe("Again");
    t.page.click("#centre");
    await t.wait(150);
    expect(t.words()).toEqual(["Here's Bilal.", "Peace to you."]);
    expect(t.text("live-head")).toBe("Your turn: speak now");
  });

  it("on the coaching screen, says the closing reply over on Replay, where it failed in saying it", async () => {
    const t = await open({ iphone: true, fail: 1, turns: [COACHED] });
    await startPractice(t);
    await t.wait(150);
    expect(t.text("coaching-status")).toContain(STOPPED);
    t.page.click("#coaching-voice");
    await t.wait(200);
    expect(t.words()).toEqual(["Peace be with you.", "Coach here.", "That worked well."]);
    expect(t.text("coaching-status")).toContain("Coaching finished");
  });

  it("on the coaching screen, Replay does the same", async () => {
    const t = await open({ iphone: true, fail: 4, turns: [COACHED] });
    await startPractice(t);
    await t.wait(200);
    t.page.click("#coaching-voice");
    await t.wait(200);
    expect(t.text("coaching-status")).toBe(`${STOPPED}Tap Replay to hear him in this device's own voice`);
    expect(t.text("announce")).toBe(`${STOPPED}. Tap Replay to hear him in this device's own voice`);
    expect(t.words()).toEqual([]);
    t.page.click("#coaching-voice");
    expect(t.words().length).toBe(1);
    await t.wait(200);
    expect(t.words()).toEqual(["Coach here.", "That worked well."]);
  });

  it("does not wait for a tap elsewhere: the browser's voice says the rest at once", async () => {
    const t = await open({ fail: 2 });
    await t.start();
    await t.wait(150);
    expect(t.words()).toEqual([SENTENCES[1]]);
    expect(t.text("live-head")).not.toBe(STOPPED);
  });
});

const DIDNT = "The new voices didn't work here, so you hear this device's own.";
describe("C24: a page that died while the new voice was loading or speaking", () => {
  const dies = { "while it was loading": { load: () => new Promise<void>(() => {}) }, "while it was speaking": { seconds: 30 } };
  async function reopenedAfter(how: keyof typeof dies, before?: (t: Awaited<ReturnType<typeof open>>) => Promise<void>) {
    const first = await open(dies[how]);
    if (how === "while it was speaking") await first.start();
    await before?.(first);
    // Opened again with what the first page had stored, which never heard it was leaving.
    return open({ stored: first.stored() });
  }

  for (const how of Object.keys(dies) as (keyof typeof dies)[]) {
    it(`uses its own voice from the next opening when it died ${how}, and home says so`, async () => {
      const t = await reopenedAfter(how);
      expect(t.heard.loads).toBe(0);
      expect(t.text("voice-home")).toBe(`${DIDNT}Try again`);
      await t.start();
      expect(t.heard.made).toEqual([]);
      expect(t.words()).toEqual(SENTENCES);
      await t.end();
      const later = await open({ stored: t.stored() });
      expect(later.text("voice-home")).toBe(`${DIDNT}Try again`);
      later.page.click('#voice-home [data-voice="retry"]');
      await later.wait();
      expect(later.text("voice-home")).toBe("");
      expect(later.heard.loads).toBe(1);
      await later.start();
      expect(later.heard.made).toEqual(SENTENCES);
    });

    it(`does not count as dying a page left, closed or locked ${how}`, async () => {
      for (const leave of [
        (t: Awaited<ReturnType<typeof open>>) => t.visibility(true),
        async (t: Awaited<ReturnType<typeof open>>) => void t.page.window.dispatchEvent(new t.page.window.Event("pagehide")),
      ]) {
        const t = await reopenedAfter(how, leave);
        expect(t.text("voice-home")).toBe("");
        expect(t.heard.loads).toBe(1);
      }
    });
  }

  it("counts a page that died after it came back to the voice still loading", async () => {
    const t = await reopenedAfter("while it was loading", async (first) => { await first.visibility(true); await first.visibility(false); });
    expect(t.text("voice-home")).toBe(`${DIDNT}Try again`);
  });

  it("does not count a page that died once the voice had loaded and said its reply", async () => {
    const first = await open();
    await first.start();
    await first.wait(100);
    const t = await open({ stored: first.stored() });
    expect(t.text("voice-home")).toBe("");
    expect(t.heard.loads).toBe(1);
  });

  it("lasts only until a newer version of the voice ships", async () => {
    const t = await open({ stored: { ...ON_DEVICE, "voice-died": "0.10.0/92741c5" } });
    expect(t.text("voice-home")).toBe("");
    expect(t.heard.loads).toBe(1);
  });
});

describe("C25: the sentence cut off by leaving the page is said again", () => {
  // Leaving an iPhone's page holds its sound where it was; coming back lets it go on.
  async function leaveAndReturn(t: Awaited<ReturnType<typeof open>>, held: boolean, away = 500) {
    if (held) t.heard.frozen = t.heard.now();
    await t.visibility(true);
    await t.wait(away);
    await t.visibility(false);
    t.heard.frozen = null;
    await t.wait(100);
  }

  it("in the new voice, makes the sentence that was cut off again, and then the rest", async () => {
    const t = await open({ seconds: 30 });
    await t.start();
    expect(t.heard.made).toEqual(SENTENCES);
    await leaveAndReturn(t, true);
    expect(t.heard.made).toEqual([...SENTENCES, ...SENTENCES]);
    expect(t.words()).toEqual([]);
  });

  it("in the new voice, leaves alone a sentence that played on while the page was away", async () => {
    const t = await open({ seconds: 30 });
    await t.start();
    await leaveAndReturn(t, false);
    expect(t.heard.made).toEqual(SENTENCES);
  });

  it("in the browser's voice, says it again as before", async () => {
    const t = await open({ stored: {} });
    const speech = (t.page.window as unknown as Record<string, any>).speechSynthesis;
    let playing: { text: string; onend?: () => void; onerror?: () => void } | null = null;
    speech.speak = (u: NonNullable<typeof playing>) => { if (u.text.trim()) { t.heard.browser.push(u.text); playing = u; } };
    await t.start();
    await t.visibility(true);
    playing!.onerror!();
    await t.wait();
    await t.visibility(false);
    expect(t.words()).toEqual([SENTENCES[0], SENTENCES[0]]);
  });
});

describe("#547, C2: the microphone isn't asked for while the new voice speaks", () => {
  it("waits, when something other than a voice has muted it", async () => {
    const t = await open({ iphone: true, hearing: "flux", seconds: 20 });
    const w = t.page.window as any, now = w.Date.now.bind(w.Date);
    const track = { muted: false, onmute: null as (() => void) | null, stop() {} };
    let asked = 0, ahead = 0;
    w.Date.now = () => now() + ahead;
    w.navigator.mediaDevices.getUserMedia = async () => { asked++; return { getTracks: () => [track] }; };
    await t.start();
    await t.wait(200);
    expect(asked).toBe(1);
    track.muted = true;
    track.onmute!();
    ahead = 51_000;
    // The page looks once a second.
    await t.wait(1200);
    expect(asked).toBe(1);
  });

  for (const [slowly, making] of [["", null], [", and is still being made when that one ends", () => new Promise<void>(() => {})]] as const) {
    it(`waits through a sentence that came while the one before it was sounding${slowly}`, async () => {
      const reply = inParts();
      const t = await open({ iphone: true, hearing: "flux", seconds: 1, turns: [reply.answer] });
      const w = t.page.window as any, now = w.Date.now.bind(w.Date);
      const track = { muted: false, onmute: null as (() => void) | null, stop() {} };
      let asked = 0, ahead = 0;
      w.Date.now = () => now() + ahead;
      w.navigator.mediaDevices.getUserMedia = async () => { asked++; return { getTracks: () => [track] }; };
      await t.start();
      reply.send({ say: "The first sentence. " });
      await t.wait(300);
      Object.assign(t.heard, { seconds: 20, making });
      reply.send({ say: "The second sentence. " });
      await t.wait(300);
      expect(t.heard.made).toEqual(["The first sentence.", "The second sentence."]);
      track.muted = true;
      track.onmute!();
      ahead = 51_000;
      // The first sentence ends, and the page looks once a second.
      await t.wait(2000);
      expect(asked).toBe(1);
      // Its waits alone take most of the usual five seconds.
    }, 20_000);
  }
});

describe("the chip that failed is kept for the next opening, which tries the other one first", () => {
  it("though what it made before it failed is heard afterwards", async () => {
    const t = await open({ seconds: 1, fail: 2 });
    await t.start();
    await t.wait(1600);
    expect(t.words().length).toBeGreaterThan(0);
    expect(t.stored()["voice-failed-on"]).toBe("webgpu");
  });

  it("not where the start failed while the page was hidden", async () => {
    const loading = held();
    const t = await open({ load: async () => { await loading.promise; throw new Error("no graphics while hidden"); } });
    await t.visibility(true);
    loading.yes();
    await t.wait();
    await t.visibility(false);
    expect(t.stored()).not.toHaveProperty("voice-failed-on");
    const shown = await open({ load: async () => { throw new Error("the chip gave out"); } });
    await shown.wait();
    expect(shown.stored()["voice-failed-on"]).toBe("webgpu");
  });
});

it("says on an iPhone that the voices are ready after Try again, where its page has spoken in the browser's voice", async () => {
  const loading = held();
  const t = await open({ iphone: true, load: () => loading.promise });
  // A second tab opens while this one starts the voice.
  t.page.window.localStorage.setItem("voice-died", VERSION);
  t.page.window.localStorage.setItem("voice-failed-on", "webgpu");
  t.page.window.localStorage.removeItem("voice-tried");
  await t.start();
  await t.end();
  loading.yes();
  await t.wait();
  t.page.click('#voice-home [data-voice="retry"]');
  await t.wait();
  expect(t.text("voice-home")).toContain("The new voices are ready.");
});
