import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

const KEEP_ALIVE_AFTER = 3000;
const DISCARD_UNUSED_SOCKET = 30000;

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static made: FakeSocket[] = [];
  static clock: { now: number };
  readyState = FakeSocket.CONNECTING;
  sent: unknown[] = [];
  closed = false;
  openedAt = FakeSocket.clock.now;
  onopen: (() => void) | null = null;
  onmessage: ((e: unknown) => void) | null = null;
  onclose: (() => void) | null = null;
  binaryType = "blob";
  constructor(public url: string) {
    FakeSocket.made.push(this);
  }
  open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }
  send(data: unknown) {
    this.sent.push(data);
  }
  close() {
    this.readyState = FakeSocket.CLOSED;
    this.closed = true;
  }
  silence() {
    return this.sent.filter((d) => typeof d !== "string" && new Int16Array(d as ArrayBuffer).every((s) => s === 0));
  }
}

class FakeAudio {
  audioWorklet = { addModule: async () => {} };
  resume() { return Promise.resolve(); }
  close() { return Promise.resolve(); }
}

function fakeClock(page: OpenedPage) {
  const timers = new Map<number, { at: number; every: number | null; run: () => void }>();
  let nextId = 1;
  const clock = {
    now: 0,
    async advanceTo(time: number) {
      for (;;) {
        let due: [number, { at: number; every: number | null; run: () => void }] | null = null;
        for (const entry of timers) if (entry[1].at <= time && (!due || entry[1].at < due[1].at)) due = entry;
        if (!due) break;
        const [id, timer] = due;
        clock.now = timer.at;
        if (timer.every === null) timers.delete(id);
        else timer.at += timer.every;
        timer.run();
        await new Promise((r) => setImmediate(r));
      }
      clock.now = time;
      await page.settle();
    },
  };
  const w = page.window as unknown as Record<string, unknown>;
  const add = (fn: (...a: unknown[]) => void, ms: unknown, every: boolean, args: unknown[]) => {
    const wait = Math.max(every ? 1 : 0, Number(ms) || 0);
    const id = nextId++;
    timers.set(id, { at: clock.now + wait, every: every ? wait : null, run: () => fn(...args) });
    return id;
  };
  w.setTimeout = (fn: (...a: unknown[]) => void, ms?: number, ...args: unknown[]) => add(fn, ms, false, args);
  w.setInterval = (fn: (...a: unknown[]) => void, ms?: number, ...args: unknown[]) => add(fn, ms, true, args);
  w.clearTimeout = w.clearInterval = (id: number) => void timers.delete(id);
  return clock;
}

let page: OpenedPage;
afterEach(() => page?.close());

async function coachSpeaksHisLastSentence(opts: { screenOff?: boolean } = {}) {
  FakeSocket.made = [];
  page = await openPage(
    (request) => {
      if (request.path === "/api/cards") return json({ groups: {} });
      if (request.path === "/api/status") return json({ hearing: "flux" });
      if (request.path === "/api/turn") return json({ session_id: "s1", reply: "Welcome to the training." });
      return json({});
    },
    { hash: "#path/islam", stored: { "invite-code": "invited" } },
  );
  const clock = fakeClock(page);
  FakeSocket.clock = clock;
  const w = page.window as unknown as Record<string, unknown>;
  w.WebSocket = FakeSocket;
  w.AudioContext = FakeAudio;
  const navigator = page.window.navigator as unknown as { mediaDevices: { getUserMedia: () => Promise<never> } };
  navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
  if (opts.screenOff) Object.defineProperty(page.document, "hidden", { configurable: true, get: () => true });

  page.click('[data-act="start"]');
  await page.settle();
  expect(page.spoken).toContain("Welcome to the training.");
  expect(FakeSocket.made).toHaveLength(1);
  const socket = FakeSocket.made[0];
  socket.open();
  return { clock, socket };
}

describe("the hearing socket opened ahead as the coach begins his last sentence", () => {
  it("C1: carries no silence before KEEP_ALIVE_AFTER_MS has passed since it opened, and carries silence after", async () => {
    const { clock, socket } = await coachSpeaksHisLastSentence();

    await clock.advanceTo(socket.openedAt + KEEP_ALIVE_AFTER - 1);
    expect(socket.silence()).toHaveLength(0);

    await clock.advanceTo(socket.openedAt + KEEP_ALIVE_AFTER);
    expect(socket.silence().length).toBeGreaterThan(0);
  });

  it("C2: is closed when no listen takes it within DISCARD_UNUSED_SOCKET_MS", async () => {
    const { clock, socket } = await coachSpeaksHisLastSentence({ screenOff: true });

    await clock.advanceTo(socket.openedAt + DISCARD_UNUSED_SOCKET - 1);
    expect(socket.closed).toBe(false);

    await clock.advanceTo(socket.openedAt + DISCARD_UNUSED_SOCKET);
    expect(socket.closed).toBe(true);
  });

  it("C2: is not closed when a listen takes it in time", async () => {
    const { clock, socket } = await coachSpeaksHisLastSentence();

    await clock.advanceTo(socket.openedAt + DISCARD_UNUSED_SOCKET - 1);
    expect(FakeSocket.made).toHaveLength(1);

    await clock.advanceTo(socket.openedAt + DISCARD_UNUSED_SOCKET + 1000);
    expect(socket.closed).toBe(false);

    socket.onmessage?.({ data: JSON.stringify({ type: "heard", text: "Hello, coach." }) });
    await page.settle();
    const turns = page.requests.filter((r) => r.path === "/api/turn");
    expect((turns.at(-1)?.body as { text: string }).text).toBe("Hello, coach.");
  });
});

describe("telling the site when he is asked to speak", () => {
  it("C14: the page sends {type: asked} on the socket once the listen takes it", async () => {
    const { clock, socket } = await coachSpeaksHisLastSentence();
    await clock.advanceTo(socket.openedAt + 10_000);
    const said = socket.sent.filter((d): d is string => typeof d === "string").map((d) => JSON.parse(d));
    expect(said.map((m) => m.type ?? "hello")).toEqual(["hello", "asked"]);
  });
});
