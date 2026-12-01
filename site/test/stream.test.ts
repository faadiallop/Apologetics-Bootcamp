import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/index";
import { relay, timingOf } from "../src/stream";
import type { Ending, Opened, Socket } from "../src/stream";
import { streamCostMicros } from "../src/pricing";

// A socket that records what is sent to it and lets the test play the other side.
// Like a socket in a Worker, it hands over binary messages as Blobs unless asked for ArrayBuffers.
class Fake implements Socket {
  binaryType: "blob" | "arraybuffer" = "blob";
  sent: (string | ArrayBuffer)[] = [];
  closed = false;
  private handlers: Record<string, ((e: { data: unknown }) => void)[]> = {};
  send(data: string | ArrayBuffer) { if (this.closed) throw new Error("closed"); this.sent.push(data); }
  close() { if (this.closed) return; this.closed = true; this.fire("close"); }
  addEventListener(type: string, handler: (e: { data: unknown }) => void) { (this.handlers[type] ??= []).push(handler); }
  fire(type: string, data?: unknown) {
    if (data instanceof ArrayBuffer && this.binaryType === "blob") data = new Blob([data]);
    for (const h of this.handlers[type] ?? []) h({ data });
  }
  json() { return this.sent.filter((d): d is string => typeof d === "string").map((d) => JSON.parse(d)); }
  audio() { return this.sent.filter((d) => typeof d !== "string").reduce((n, d) => n + (d as ArrayBuffer).byteLength, 0); }
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const frame = (bytes = 2560) => new ArrayBuffer(bytes);   // 80 ms of 16 kHz audio

function setUp(refuse?: { reason: string; error: string }) {
  const page = new Fake(), model = new Fake();
  const spent: Ending[] = [];
  const timers: Record<number, () => void> = {};
  let opened = false;
  relay(
    page,
    async (hello): Promise<Opened> => {
      opened = hello.token === "code";
      if (refuse) return { refused: refuse };
      return { upstream: model, spent: async (ending) => void spent.push(ending) };
    },
    (ms, then) => { timers[ms] = then; return () => delete timers[ms]; },
  );
  return { page, model, spent, timers, wasOpened: () => opened };
}

describe("streamed hearing", () => {
  it("passes his voice on and sends back what he said once he has finished", async () => {
    const { page, model, spent, wasOpened } = setUp();
    page.fire("message", JSON.stringify({ token: "code", session_id: "s1" }));
    page.fire("message", frame());          // spoken before the model was connected: held, not lost
    await tick();
    expect(wasOpened()).toBe(true);
    page.fire("message", frame());
    expect(model.audio()).toBe(2 * 2560);
    model.fire("message", JSON.stringify({ event: "StartOfTurn", transcript: "" }));
    model.fire("message", JSON.stringify({ event: "Update", transcript: "God forbids" }));
    model.fire("message", JSON.stringify({ event: "EndOfTurn", transcript: " God forbids the bowing to images " }));
    expect(page.json()).toEqual([{ type: "speech" }, { type: "heard", text: "God forbids the bowing to images" }]);
    expect(page.closed && model.closed).toBe(true);
    expect(spent).toEqual([{ bytes: 2 * 2560, decidedMs: null, pauseMs: null, endedBy: null, words: 0 }]);   // written down once, for the audio passed on
  });

  it("listens on after a turn with no words in it", async () => {
    const { page, model } = setUp();
    page.fire("message", JSON.stringify({ token: "code" }));
    await tick();
    model.fire("message", JSON.stringify({ event: "EndOfTurn", transcript: "  " }));
    expect(page.closed).toBe(false);
  });

  it("refuses before anything is spent when he may not train", async () => {
    const { page, model, spent } = setUp({ reason: "user-day", error: "You've used today's training allowance." });
    page.fire("message", JSON.stringify({ token: "code" }));
    await tick();
    page.fire("message", frame());
    expect(page.json()).toEqual([{ type: "refused", reason: "user-day", error: "You've used today's training allowance." }]);
    expect(page.closed).toBe(true);
    expect(model.audio()).toBe(0);
    expect(spent).toEqual([]);
  });

  it("stops at the longest an answer may take, and says so", async () => {
    const { page, model, spent, timers } = setUp();
    page.fire("message", JSON.stringify({ token: "code" }));
    await tick();
    page.fire("message", frame());
    timers[3 * 60_000]();
    expect(page.json()).toEqual([{ type: "quiet" }]);
    expect(page.closed && model.closed).toBe(true);
    expect(spent).toEqual([{ bytes: 2560, decidedMs: null, pauseMs: null, endedBy: null, words: 0 }]);
  });

  it("drops the model when the page goes, and counts what was streamed", async () => {
    const { page, model, spent } = setUp();
    page.fire("message", JSON.stringify({ token: "code" }));
    await tick();
    page.fire("message", frame());
    page.close();                            // the trainee paused, or ended the training
    expect(model.closed).toBe(true);
    expect(spent).toEqual([{ bytes: 2560, decidedMs: null, pauseMs: null, endedBy: null, words: 0 }]);
  });

  it("tells the page when the model fails", async () => {
    const { page, model } = setUp();
    page.fire("message", JSON.stringify({ token: "code" }));
    await tick();
    model.close();
    expect(page.json()).toEqual([{ type: "lost" }]);
    expect(page.closed).toBe(true);
  });

  it("closes a socket that never says who it is", () => {
    const { page, timers } = setUp();
    timers[10_000]();
    expect(page.closed).toBe(true);
  });
});

describe("what streamed hearing costs", () => {
  it("is $0.0077 a minute of audio", () => {
    expect(streamCostMicros(32_000 * 60)).toBe(7700);
    expect(streamCostMicros(32_000)).toBe(129);   // one second, rounded up
    expect(streamCostMicros(0)).toBe(0);
  });
});

describe("how long the model took to decide he had finished", () => {
  it("is read from the model's own clock: its window's end, less his last word's end", async () => {
    const { page, model, spent } = setUp();
    page.fire("message", JSON.stringify({ token: "code" }));
    await tick();
    page.fire("message", frame());
    model.fire("message", JSON.stringify({
      event: "EndOfTurn", transcript: "How do you know?", audio_window_end: 4.2,
      words: [{ word: "how", end: 2.9 }, { word: "know", end: 3.4 }],
    }));
    expect(spent).toEqual([{ bytes: 2560, decidedMs: 800, pauseMs: null, endedBy: null, words: 2 }]);
  });
});

describe("how he paused, and what ended his turn", () => {
  // The shape of a real EndOfTurn from the model (Dec 1, 2026), its words cut short.
  const real = {
    event: "EndOfTurn", transcript: "So when you kiss the icon, you're honoring the saint.", audio_window_end: 7.0,
    words: [
      { word: "So", start: 0.4, end: 0.48 }, { word: "icon,", start: 1.36, end: 1.68 },
      { word: "you're", start: 3.44, end: 3.76 }, { word: "honoring", start: 3.76, end: 4.16 }, { word: "saint.", start: 4.32, end: 4.8 },
    ],
    end_of_turn_confidence: 0.9097, trigger: "timeout",
  };

  it("keeps the longest quiet between his words, and that the wait ended it", () => {
    expect(timingOf(real)).toEqual({ decidedMs: 2200, pauseMs: 1760, endedBy: "timeout", words: 5 });
  });

  it("passes them on with what he spent", async () => {
    const { page, model, spent } = setUp();
    page.fire("message", JSON.stringify({ token: "code" }));
    await tick();
    page.fire("message", frame());
    model.fire("message", JSON.stringify(real));
    expect(spent).toEqual([{ bytes: 2560, decidedMs: 2200, pauseMs: 1760, endedBy: "timeout", words: 5 }]);
  });

  it("has no pause for a single word, and keeps no ender it does not know the shape of", () => {
    expect(timingOf({ words: [{ start: 0.2, end: 0.5 }], trigger: "Time Out!" })).toEqual({ decidedMs: null, pauseMs: null, endedBy: null, words: 1 });
  });
});

describe("the streamed route", () => {
  const env = (hearing?: string) => ({ HEARING: hearing } as unknown as Env);
  const ask = (e: Env, headers: Record<string, string> = {}) =>
    worker.fetch(new Request("https://site.test/api/listen-stream", { headers }), e, {} as ExecutionContext);

  it("is shut while the site hears with Whisper, as it does by default", async () => {
    expect((await ask(env())).status).toBe(404);
    expect((await ask(env("whisper"))).status).toBe(404);
  });

  it("asks for a WebSocket when the site hears by stream", async () => {
    expect((await ask(env("flux"))).status).toBe(426);
  });
});
