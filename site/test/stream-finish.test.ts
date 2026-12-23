import { describe, expect, it } from "vitest";
import { END_OF_TURN_TIMEOUT_MS, STREAM_RATE, relay } from "../src/stream";
import type { Ending, Opened, Socket } from "../src/stream";

class Fake implements Socket {
  binaryType: "blob" | "arraybuffer" = "blob";
  sent: (string | ArrayBuffer)[] = [];
  closed = false;
  private handlers: Record<string, ((e: { data: unknown }) => void)[]> = {};
  send(data: string | ArrayBuffer) { if (this.closed) throw new Error("closed"); this.sent.push(data); }
  close() { if (this.closed) return; this.closed = true; this.fire("close"); }
  addEventListener(type: string, handler: (e: { data: unknown }) => void) { (this.handlers[type] ??= []).push(handler); }
  fire(type: string, data?: unknown) { for (const h of this.handlers[type] ?? []) h({ data }); }
  json() { return this.sent.filter((d): d is string => typeof d === "string").map((d) => JSON.parse(d)); }
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const VOICE = 7;
const voiced = () => new Int16Array(1280).fill(VOICE).buffer;
const finish = JSON.stringify({ type: "finish" });

async function setUp() {
  const page = new Fake(), model = new Fake();
  const spent: Ending[] = [];
  let now = 0, next = 1;
  const timers = new Map<number, { at: number; then: () => void }>();
  let open!: () => void;
  const opened = new Promise<Opened>((resolve) => (open = () => resolve({ upstream: model, spent: async (e) => void spent.push(e) })));
  relay(page, () => opened, (ms, then) => { const id = next++; timers.set(id, { at: now + ms, then }); return () => void timers.delete(id); });
  page.fire("message", JSON.stringify({ token: "code" }));
  const pass = (ms: number) => {
    const to = now + ms;
    for (;;) {
      const due = [...timers].filter(([, t]) => t.at <= to).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      now = due[1].at;
      timers.delete(due[0]);
      due[1].then();
    }
    now = to;
  };
  const says = (event: string, transcript: string, more = {}) => model.fire("message", JSON.stringify({ event, transcript, ...more }));
  // What the model was sent after his last voiced sound, in milliseconds of silence.
  const silenceMs = () => {
    const loud = model.sent.map((d) => new Int16Array(d as ArrayBuffer).some((v) => v !== 0));
    const after = model.sent.slice(loud.lastIndexOf(true) + 1) as ArrayBuffer[];
    return (after.reduce((bytes, sound) => bytes + sound.byteLength, 0) / 2 / STREAM_RATE) * 1000;
  };
  return { page, model, spent, open: async () => { open(); await tick(); }, pass, says, silenceMs };
}

describe("the page says he has finished", () => {
  it("gives the model enough silence at once to end his turn by itself, and passes on all he said", async () => {
    const { page, model, spent, open, says, silenceMs } = await setUp();
    await open();
    page.fire("message", voiced());
    says("StartOfTurn", "How");

    page.fire("message", finish);
    expect(silenceMs()).toBeGreaterThan(END_OF_TURN_TIMEOUT_MS);
    says("Update", "How do you");
    says("EndOfTurn", "How do you know?", { audio_window_end: 4.4, words: [{ end: 2 }] });

    expect(page.json()).toEqual([{ type: "speech" }, { type: "heard", text: "How do you know?" }]);
    expect(page.closed && model.closed).toBe(true);
    // He decided it, not the model, so the time the model took is not recorded.
    expect(spent.map((s) => s.decidedMs)).toEqual([null]);
  });

  it("sends the words written so far when the model never ends the turn, two seconds after they last grew", async () => {
    const { page, open, pass, says } = await setUp();
    await open();
    page.fire("message", voiced());
    says("StartOfTurn", "How");
    page.fire("message", finish);
    pass(1500);
    says("Update", "How do you know?");
    pass(1500);
    says("Update", "How do you know?");
    expect(page.closed).toBe(false);
    pass(500);
    expect(page.json().at(-1)).toEqual({ type: "heard", text: "How do you know?" });
    expect(page.closed).toBe(true);
  });

  it("says so within two seconds when there were no words", async () => {
    const { page, open, pass } = await setUp();
    await open();
    pass(5000);
    page.fire("message", voiced());
    page.fire("message", finish);
    pass(1999);
    expect(page.closed).toBe(false);
    pass(1);
    expect(page.json()).toEqual([{ type: "quiet" }]);
    expect(page.closed).toBe(true);
  });

  it("before the model is reached, keeps his voice and the finish in order until it is", async () => {
    const { page, model, open, pass, says, silenceMs } = await setUp();
    page.fire("message", voiced());
    page.fire("message", finish);
    pass(3500);
    expect(page.closed).toBe(false);
    await open();
    expect(new Int16Array(model.sent[0] as ArrayBuffer)[0]).toBe(VOICE);
    expect(silenceMs()).toBeGreaterThan(END_OF_TURN_TIMEOUT_MS);
    says("EndOfTurn", "Yes");
    expect(page.json()).toEqual([{ type: "heard", text: "Yes" }]);
  });

  it("after a slow connection, waits for the model to catch up before it says there were no words", async () => {
    const { page, open, pass, says } = await setUp();
    page.fire("message", voiced());
    page.fire("message", finish);
    pass(3500);
    await open();
    pass(4500);
    expect(page.closed).toBe(false);
    says("StartOfTurn", "Yes");
    pass(2000);
    expect(page.json()).toEqual([{ type: "speech" }, { type: "heard", text: "Yes" }]);
  });

  it("just before the longest an answer may take, still passes on what he said", async () => {
    const { page, open, pass, says } = await setUp();
    await open();
    page.fire("message", voiced());
    says("StartOfTurn", "How do you know?");
    pass(3 * 60_000 + 29_000);
    page.fire("message", finish);
    pass(2000);
    expect(page.json().at(-1)).toEqual({ type: "heard", text: "How do you know?" });
  });
});
