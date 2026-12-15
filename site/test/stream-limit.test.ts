import { describe, expect, it } from "vitest";
import { relay } from "../src/stream";
import type { Opened, Socket } from "../src/stream";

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
const LIMIT = 3 * 60_000;

// A virtual clock: timers fire when the clock is moved to their time.
async function setUp() {
  const page = new Fake(), model = new Fake();
  let now = 0;
  const timers = new Map<number, { at: number; then: () => void }>();
  let next = 1;
  relay(
    page,
    async (): Promise<Opened> => ({ upstream: model, spent: async () => {} }),
    (ms, then) => { const id = next++; timers.set(id, { at: now + ms, then }); return () => void timers.delete(id); },
  );
  page.fire("message", JSON.stringify({ token: "code" }));
  await tick();
  const advanceTo = (t: number) => {
    for (;;) {
      let due: [number, { at: number; then: () => void }] | null = null;
      for (const e of timers) if (e[1].at <= t && (!due || e[1].at < due[1].at)) due = e;
      if (!due) break;
      now = due[1].at;
      timers.delete(due[0]);
      due[1].then();
    }
    now = t;
  };
  return { page, model, advanceTo, setNow: (t: number) => { now = t; } };
}

const asked = JSON.stringify({ type: "asked" });

describe("the longest a streamed answer may take", () => {
  it("C13: waits for him to finish when the limit comes mid-turn, and passes on his words", async () => {
    const { page, model, advanceTo, setNow } = await setUp();
    setNow(0);
    page.fire("message", asked);
    model.fire("message", JSON.stringify({ event: "StartOfTurn", transcript: "" }));
    advanceTo(LIMIT);
    expect(page.closed).toBe(false);
    expect(page.json()).toEqual([{ type: "speech" }]);
    model.fire("message", JSON.stringify({ event: "EndOfTurn", transcript: " the whole of what he said " }));
    expect(page.json()).toEqual([{ type: "speech" }, { type: "heard", text: "the whole of what he said" }]);
    expect(page.closed && model.closed).toBe(true);
  });

  it("C13: still stops at the limit when he is not speaking", async () => {
    const { page, model, advanceTo } = await setUp();
    page.fire("message", asked);
    advanceTo(LIMIT);
    expect(page.json()).toEqual([{ type: "quiet" }]);
    expect(page.closed && model.closed).toBe(true);
  });

  it("C14: counts the limit from when he was first asked to speak, not from the stream opening", async () => {
    const { page, model, advanceTo } = await setUp();
    advanceTo(25_000);
    page.fire("message", asked);
    advanceTo(LIMIT);
    expect(page.closed).toBe(false);
    model.fire("message", JSON.stringify({ event: "StartOfTurn", transcript: "" }));
    advanceTo(25_000 + LIMIT - 1);
    expect(page.closed).toBe(false);
    advanceTo(25_000 + LIMIT);
    expect(page.closed).toBe(false);
    expect(page.json()).toEqual([{ type: "speech" }]);
  });

  it("C14: a second ask does not move the limit", async () => {
    const { page, advanceTo } = await setUp();
    advanceTo(25_000);
    page.fire("message", asked);
    advanceTo(50_000);
    page.fire("message", asked);
    advanceTo(25_000 + LIMIT);
    expect(page.json()).toEqual([{ type: "quiet" }]);
  });
});
