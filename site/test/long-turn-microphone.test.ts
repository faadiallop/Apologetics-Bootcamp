import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

// #548: Safari puts up a box when a page asks for the microphone more than a minute after it was last live, so the page
// opens a muted one again while the coach's turn is still going on. The voice, the clock and the iPhone are stand-ins.

type Utterance = { text: string; onstart?: () => void; onend?: () => void };
class FakeTrack extends EventTarget {
  muted = false;
  stopped = false;
  onmute: (() => void) | null = null;
  onunmute: (() => void) | null = null;
  constructor() {
    super();
    this.addEventListener("mute", () => this.onmute?.());
    this.addEventListener("unmute", () => this.onunmute?.());
  }
  stop() { this.stopped = true; }
}
class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 3;
  static made: FakeSocket[] = [];
  readyState = FakeSocket.CONNECTING;
  binaryType = "";
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor() { FakeSocket.made.push(this); setTimeout(() => { this.readyState = FakeSocket.OPEN; this.onopen?.(); }, 0); }
  send() {}
  close() { this.readyState = FakeSocket.CLOSED; }
  says(message: object) { this.onmessage?.({ data: JSON.stringify(message) }); }
}

let page: OpenedPage;
afterEach(() => page?.close());

// The clock: the page's timers and its time of day move only when the test moves them.
let now = 0, ids = 0;
let timers = new Map<number, { at: number; run: () => void; every?: number }>();
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); };
async function pass(ms: number) {
  const until = now + ms;
  await flush();
  for (;;) {
    let first: [number, { at: number; run: () => void; every?: number }] | null = null;
    for (const t of timers) if (t[1].at <= until && (!first || t[1].at < first[1].at)) first = t;
    if (!first) break;
    const [id, t] = first;
    now = Math.max(now, t.at);
    if (t.every) t.at = now + t.every; else timers.delete(id);
    t.run();
    await flush();
  }
  now = until;
}

// The iPhone: it mutes a live microphone a second and a half after its voice starts.
type Asking = { at: number; sinceMuting: number; whileSpeaking: boolean; whileUnanswered: boolean };
let tracks: FakeTrack[] = [];
let askings: Asking[] = [];
let mutedAt = 0, unanswered = 0, hidden = false;
let answerAsking: ((give: () => unknown) => Promise<unknown>) | null = null;
let soundStopped = false;

// The voice: each part takes PART_MS, unless its end is to go unreported.
const PART_MS = 10_000;
let spoken: { text: string; at: number }[] = [];
let speaking: Utterance | null = null;
let unreported: RegExp | null = null;

type Reply = { say(words: string): Promise<void>; end(more?: object): Promise<void> };
let replies: Reply[] = [];
function reply() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
  const event = async (data: object) => { controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(data)}\n\n`)); await flush(); };
  let whole = "";
  replies.push({
    say: (words) => { whole += words; return event({ say: words }); },
    end: async (more = {}) => { await event({ end: { status: 200, session_id: "s1", reply: whole, ...more } }); controller.close(); await flush(); },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

function mute(track: FakeTrack) { track.muted = true; mutedAt = now; track.dispatchEvent(new Event("mute")); }
const live = () => tracks.filter((t) => !t.stopped && !t.muted);
const open = () => tracks.filter((t) => !t.stopped).length;
const fail = async () => { throw Object.assign(new Error("changing over"), { name: "NotReadableError" }); };
const bringsMuted = async (give: () => unknown) => { const stream = give(); tracks.at(-1)!.muted = true; return stream; };
let release: () => void = () => {};
const held = (then: (give: () => unknown) => unknown = (give) => give()) => (give: () => unknown) =>
  new Promise((resolve, reject) => (release = () => { Promise.resolve(then(give)).then(resolve, reject); }));

async function begin() {
  now = 0; timers = new Map(); tracks = []; askings = []; mutedAt = 0; unanswered = 0; hidden = false; answerAsking = null; soundStopped = false;
  spoken = []; speaking = null; unreported = null; replies = []; FakeSocket.made = [];
  page = await openPage(
    (r) => {
      if (r.path === "/api/cards") return json({ groups: {} });
      if (r.path === "/api/status") return json({ hearing: "flux", sittings_left: { today: 2, month: 30 }, sittings_a_day: 2 });
      if (r.path === "/api/turn") return reply();
      return json({});
    },
    { hash: "#path/islam", stored: { "invite-code": "invited" } },
  );
  const w = page.window as unknown as Record<string, any>;
  const later = (run: () => void, ms = 0, every?: number) => { timers.set(++ids, { at: now + ms, run, every }); return ids; };
  w.setTimeout = (f: () => void, ms?: number) => later(f, ms);
  w.setInterval = (f: () => void, ms: number) => later(f, ms, ms);
  w.clearTimeout = w.clearInterval = (id: number) => { timers.delete(id); };
  w.Date = class extends Date { static now() { return Date.UTC(2026, 11, 24) + now; } };
  Object.defineProperty(w.performance, "now", { configurable: true, value: () => now });
  w.TextDecoderStream = (globalThis as unknown as { TextDecoderStream: unknown }).TextDecoderStream;
  w.WebSocket = FakeSocket;
  w.AudioContext = class {
    audioWorklet = { addModule: async () => {} };
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    async resume() { soundStopped = false; }
    async close() {}
  };
  w.AudioWorkletNode = class { port = {}; };
  w.URL.createObjectURL = () => "blob:capture";
  w.URL.revokeObjectURL = () => {};
  w.navigator.mediaDevices.getUserMedia = async () => {
    askings.push({ at: now, sinceMuting: now - mutedAt, whileSpeaking: speaking !== null, whileUnanswered: unanswered > 0 });
    const give = () => { const track = new FakeTrack(); tracks.push(track); return { getTracks: () => [track] }; };
    unanswered++;
    try { return await (answerAsking ? answerAsking(give) : give()); } finally { unanswered--; }
  };
  Object.defineProperty(w.document, "hidden", { configurable: true, get: () => hidden });
  w.speechSynthesis = {
    getVoices: () => [],
    cancel: () => { speaking = null; },
    speak(u: Utterance) {
      if (!u.text.trim()) return;
      speaking = u;
      spoken.push({ text: u.text, at: now });
      u.onstart?.();
      later(() => { if (speaking === u) { soundStopped = true; live().forEach(mute); } }, 1500);
      if (!unreported?.test(u.text)) later(() => { if (speaking === u) { speaking = null; u.onend?.(); } }, PART_MS);
    },
  };
}

const state = () => page.document.querySelector("#live")!.getAttribute("data-state");
const tap = async (selector: string) => { page.click(selector); await flush(); };
const socket = () => FakeSocket.made.at(-1)!;
// A sentence of about a hundred characters, so that the page would let it run 21 seconds.
const part = (word: string) => `The ${word} thing to weigh here is what he has said about the book, and how he came to think that it is so. `;
const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth"];
const words = () => spoken.map((s) => ORDINALS.find((o) => s.text.includes(`The ${o} `)) ?? s.text);

// The first turn: the member speaks, and at his turn the microphone is opened for the first time.
async function hisFirstTurn() {
  await begin();
  await tap('[data-act="start"]');
  await replies[0].say("Here is Ahmed. <member>Peace be with you, friend.</member>");
  await replies[0].end();
  await pass(2 * PART_MS);
  expect(state()).toBe("turn");
  expect(askings).toHaveLength(1);
  spoken = [];
}
// He answers, and the coach's turn begins with a wait for the reply.
async function answers() {
  socket().says({ type: "heard", text: "How do you know" });
  await flush();
  return replies.at(-1)!;
}
const hisTurnAgain = () => expect(state()).toBe("turn");
const lateAskings = () => askings.slice(1).filter((a) => a.sinceMuting > 55_000);

describe("C1: a muted microphone is opened again before Safari would ask", () => {
  it("asks no later than 55 seconds after a muting over a long turn of the coach's, tapped Mute or not", async () => {
    await hisFirstTurn();
    let r = await answers();
    await tap("#mute");
    unreported = /The second /;
    await r.say(part("first") + part("second"));
    await pass(40_000);
    // A gap in the middle of the reply.
    await pass(30_000);
    await r.say(`<member>${part("third") + part("fourth") + part("fifth")}</member>`);
    await r.end();
    await pass(12_000);
    await tap("#centre");
    r = replies.at(-1)!;
    expect(replies).toHaveLength(3);
    await pass(30_000);
    for (const o of ORDINALS) await r.say(part(o));
    await r.end();
    await pass(80_000);
    expect(now).toBeGreaterThan(180_000);
    expect(lateAskings()).toEqual([]);
    expect(askings.length).toBeGreaterThan(3);
    // His turn, with the microphone off by his own tap.
    expect(state()).toBe("muted");
  });

  it("asks nothing before his turn in a turn of 20 seconds", async () => {
    await hisFirstTurn();
    const r = await answers();
    await r.say(part("first") + part("second"));
    await r.end();
    await pass(2 * PART_MS - 1);
    expect(askings).toHaveLength(1);
    await pass(1);
    hisTurnAgain();
  });
});

// A part is spoken, and the reply pauses long enough that the microphone must be opened before the next one.
async function beforeAPartThatNeedsTheMicrophone(answer: NonNullable<typeof answerAsking>) {
  await hisFirstTurn();
  const r = await answers();
  await r.say(`<member>${part("first")}</member>`);
  await pass(PART_MS);
  await pass(30_000);
  answerAsking = answer;
  await r.say(`<member>${part("second")}</member>`);
  expect(askings).toHaveLength(2);
  return r;
}

describe("C2: no asking over a part or another asking, and the next part waits", () => {
  it("holds the next part until the microphone comes, and speaks every part once and in order", async () => {
    const r = await beforeAPartThatNeedsTheMicrophone(held());
    await r.say(part("third"));
    await pass(1000);
    expect(words()).toEqual(["first"]);
    await r.say(part("fourth"));
    await r.end();
    release();
    await pass(4 * PART_MS);
    expect(words()).toEqual(["first", "second", "third", "fourth"]);
    hisTurnAgain();
  });

  it("waits two seconds at most, and starts no other asking while one is unanswered", async () => {
    const r = await beforeAPartThatNeedsTheMicrophone(held());
    await pass(1999);
    expect(words()).toEqual(["first"]);
    await pass(1);
    expect(words()).toEqual(["first", "second"]);
    await r.say(part("third") + part("fourth") + part("fifth") + part("sixth"));
    await r.end();
    await pass(8 * PART_MS);
    expect(words()).toEqual(ORDINALS);
    expect(askings).toHaveLength(2);
    hisTurnAgain();
  });

  it("starts no asking while a part is being spoken", async () => {
    await hisFirstTurn();
    const r = await answers();
    unreported = /The (second|fourth) /;
    await r.say(ORDINALS.map(part).join(""));
    await r.end();
    await pass(150_000);
    expect(askings.length).toBeGreaterThan(1);
    expect(askings.filter((a) => a.whileSpeaking || a.whileUnanswered)).toEqual([]);
  });
});

describe("C3: a tap that stops the voice works at once while the microphone is opening", () => {
  const offered = { second_try: { finish: "Here is how it ends." }, practice_end: { line: "" } };
  it.each(["Time out", "Again", "Skip", "the button back to the member", "End"])("%s", async (name) => {
    await hisFirstTurn();
    let r = await answers();
    // Skip shows while a second try is offered, which the reply before this one brings.
    if (name === "Skip") {
      await r.say(part("sixth"));
      await r.end(offered);
      await pass(PART_MS);
      r = await answers();
    }
    spoken = [];
    // The centre button says Again while the coach speaks, and Time out while the member does.
    await r.say(name === "Again" ? part("first") : `<member>${part("first")}</member>`);
    await pass(PART_MS);
    await pass(40_000);
    answerAsking = held();
    await r.say(name === "Again" ? part("second") + part("third") : `<member>${part("second") + part("third")}</member>`);
    await r.end(name === "Skip" ? offered : {});
    expect(askings.at(-1)!.at).toBeGreaterThan(30_000);
    expect(words()).toEqual(["first"]);
    const asked = replies.length;
    const at = now;
    await tap(name === "End" ? "#end" : name === "the button back to the member" ? "#back-to-member" : "#centre");
    expect(now).toBe(at);
    if (name === "Time out" || name === "Skip") expect(replies.length).toBe(asked + 1);
    // Again says the last reply over, from its start.
    const stopped = name === "Again" ? ["first", "first"] : ["first"];
    release();
    await flush();
    if (name !== "Again") {
      await pass(3 * PART_MS);
      expect(words().filter((w) => w === "second" || w === "third")).toEqual([]);
    } else {
      expect(words().slice(0, 2)).toEqual(stopped);
    }
    if (name === "End") expect(open()).toBe(0);
  });
});

const times = () => askings.map((a) => a.at);
const ended = () => (page.document.querySelector("#live") as unknown as { hidden: boolean }).hidden;
const thenGood = (first: NonNullable<typeof answerAsking>) => (give: () => unknown) => { answerAsking = null; return first(give); };
// The coach has spoken, the microphone is muted, and the page waits for more of the reply.
async function inAWait(answer: NonNullable<typeof answerAsking>) {
  await hisFirstTurn();
  const r = await answers();
  await r.say(part("first"));
  await pass(PART_MS);
  answerAsking = answer;
  await pass(42_000);
  expect(askings).toHaveLength(2);
  return r;
}

describe("C4: an asking that fails is made once more half a second later", () => {
  it("asks again half a second after a failure in a wait", async () => {
    await inAWait(thenGood(fail));
    await pass(1000);
    expect(askings).toHaveLength(3);
    expect(times()[2] - times()[1]).toBe(500);
    expect(live()).toHaveLength(1);
  });

  it.each([["fails too", fail], ["brings a muted microphone", bringsMuted]])("asks no more before his turn when it %s", async (_, then) => {
    const r = await inAWait(then === fail ? fail : thenGood(bringsMuted));
    await pass(60_000);
    expect(askings).toHaveLength(then === fail ? 3 : 2);
    await r.say(part("second"));
    await pass(PART_MS);
    expect(askings).toHaveLength(then === fail ? 3 : 2);
    expect(words()).toEqual(["first", "second"]);
    expect(ended()).toBe(false);
    answerAsking = null;
    await r.end();
    await flush();
    hisTurnAgain();
    expect(askings).toHaveLength(then === fail ? 4 : 3);
  });

  it("drops the second asking when a part is already being spoken", async () => {
    const r = await inAWait(held(fail));
    await r.say(part("second"));
    await pass(3000);
    release();
    await pass(1000);
    expect(askings).toHaveLength(2);
  });

  it("asks a second time at his turn too", async () => {
    await hisFirstTurn();
    answerAsking = thenGood(fail);
    mute(tracks[0]);
    await pass(500);
    expect(askings).toHaveLength(3);
    expect(times()[2] - times()[1]).toBe(500);
    expect(live()).toHaveLength(1);
  });

  it("drops the second asking when his turn is over, and no failure ends the training", async () => {
    await hisFirstTurn();
    answerAsking = fail;
    mute(tracks[0]);
    await pass(100);
    await answers();
    await pass(1000);
    expect(askings).toHaveLength(2);
    expect(ended()).toBe(false);
    expect(state()).not.toBe("turn");
  });
});

describe("C5: a turn that begins while the microphone is opening", () => {
  async function turnWhileOpening(then: (give: () => unknown) => unknown) {
    const r = await beforeAPartThatNeedsTheMicrophone(held(then));
    await r.end();
    await pass(2000 + PART_MS);
    hisTurnAgain();
    expect(askings).toHaveLength(2);
    answerAsking = null;
    release();
    await flush();
  }

  it("waits for it and starts no second opening", async () => {
    await turnWhileOpening((give) => give());
    await pass(2000);
    expect(askings).toHaveLength(2);
    expect(live()).toHaveLength(1);
  });

  it.each([["fails", fail], ["brings a muted microphone", bringsMuted]])("asks for itself when that opening %s", async (_, then) => {
    await turnWhileOpening(then);
    await pass(1000);
    expect(askings.length).toBeGreaterThan(2);
    expect(live()).toHaveLength(1);
    hisTurnAgain();
  });

  it("asks afresh after the page has asked him to say his words again", async () => {
    await hisFirstTurn();
    answerAsking = bringsMuted;
    mute(tracks[0]);
    await flush();
    expect(askings).toHaveLength(2);
    answerAsking = null;
    socket().says({ type: "lost" });
    await flush();
    expect(words().at(-1)).toMatch(/hearing failed/);
    await pass(2 * PART_MS);
    hisTurnAgain();
    expect(askings).toHaveLength(3);
    expect(live()).toHaveLength(1);
  });
});

describe("C6: the sound path is told to carry on each time a new microphone is open", () => {
  it("runs again once the microphone opened during the coach's turn has come", async () => {
    await inAWait(held());
    expect(soundStopped).toBe(true);
    release();
    await flush();
    expect(live()).toHaveLength(1);
    expect(soundStopped).toBe(false);
  });
});

async function shown(visible: boolean) {
  hidden = !visible;
  page.document.dispatchEvent(new page.window.Event("visibilitychange"));
  await flush();
}
// Time goes by with the phone asleep, when none of the page's timers run.
const sleeps = (ms: number) => { now += ms; for (const t of timers.values()) t.at = Math.max(t.at, now); };
async function aWaitWithALiveMicrophone() {
  await hisFirstTurn();
  return answers();
}

describe("C7: never a box over the coach", () => {
  it("asks nothing when a muting is reported only once the page is shown again, a minute after it was hidden", async () => {
    const r = await aWaitWithALiveMicrophone();
    await shown(false);
    sleeps(60_000);
    await shown(true);
    mute(tracks[0]);
    await pass(70_000);
    expect(askings).toHaveLength(1);
    await r.end();
    await flush();
    hisTurnAgain();
    expect(askings).toHaveLength(2);
  });

  it("counts from the hiding, not from the report", async () => {
    await aWaitWithALiveMicrophone();
    await shown(false);
    await pass(30_000);
    await shown(true);
    mute(tracks[0]);
    await pass(19_000);
    expect(askings).toHaveLength(1);
    await pass(2000);
    expect(askings).toHaveLength(2);
    expect(askings[1].sinceMuting).toBeLessThan(25_000);
  });

  it("counts the time the phone sleeps", async () => {
    await aWaitWithALiveMicrophone();
    mute(tracks[0]);
    sleeps(60_000);
    await pass(10_000);
    expect(askings).toHaveLength(1);
  });

  it("asks nothing while the page is hidden", async () => {
    await aWaitWithALiveMicrophone();
    mute(tracks[0]);
    await shown(false);
    await pass(54_000);
    expect(askings).toHaveLength(1);
  });

  it("counts from the muting when the page was hidden only long before it", async () => {
    await aWaitWithALiveMicrophone();
    await shown(false);
    await shown(true);
    await pass(20_000);
    mute(tracks[0]);
    await pass(51_000);
    expect(askings).toHaveLength(2);
  });
});

describe("C2: an asking made for his turn that is still unanswered when the turn ends", () => {
  it("is waited out, and no other starts over it", async () => {
    await hisFirstTurn();
    answerAsking = held();
    mute(tracks[0]);
    await flush();
    await answers();
    await pass(54_000);
    expect(askings).toHaveLength(2);
    release();
    await flush();
    expect(live()).toHaveLength(1);
  });
});

describe("C7: a second asking is not made where no asking may be", () => {
  it("is dropped when the page is hidden in the half second", async () => {
    await hisFirstTurn();
    answerAsking = fail;
    mute(tracks[0]);
    await flush();
    await shown(false);
    await pass(1000);
    expect(askings).toHaveLength(2);
  });

  it("is dropped before his turn once 55 seconds have gone by since the muting", async () => {
    await inAWait(held(fail));
    await pass(10_000);
    release();
    await pass(1000);
    expect(askings).toHaveLength(2);
  });
});

describe("C1, C7: a muting after an unmuting is dated from itself", () => {
  it("opens the microphone 50 seconds after the new muting", async () => {
    await aWaitWithALiveMicrophone();
    mute(tracks[0]);
    tracks[0].muted = false;
    tracks[0].dispatchEvent(new Event("unmute"));
    sleeps(60_000);
    mute(tracks[0]);
    await pass(51_000);
    expect(askings).toHaveLength(2);
  });
});

describe("C1: a tap that stops the voice leaves the wait after it covered", () => {
  it("opens the microphone in the wait after a Time out", async () => {
    await hisFirstTurn();
    const r = await answers();
    await r.say(`<member>${part("first")}</member>`);
    await r.end();
    await pass(5000);
    await tap("#centre");
    expect(replies).toHaveLength(3);
    await pass(60_000);
    expect(askings).toHaveLength(2);
    expect(askings[1].sinceMuting).toBeLessThanOrEqual(55_000);
  });
});

describe("C1: asking goes on for as long as the turn needs", () => {
  it("goes on asking before Safari would over a long reply that never waits", async () => {
    await hisFirstTurn();
    const r = await answers();
    await r.say([...ORDINALS, ...ORDINALS, ...ORDINALS].map(part).join(""));
    await r.end();
    await pass(18 * PART_MS + 10_000);
    hisTurnAgain();
    expect(lateAskings()).toEqual([]);
    expect(askings.length).toBeGreaterThan(3);
  });
});

describe("C4: giving up lasts only until his turn is over", () => {
  it("opens again in the next turn of the coach's after the asking failed twice in one", async () => {
    const r = await inAWait(fail);
    await pass(1000);
    expect(askings).toHaveLength(3);
    answerAsking = null;
    await r.end();
    await flush();
    hisTurnAgain();
    expect(askings).toHaveLength(4);
    const next = await answers();
    await next.say(part("second"));
    await pass(PART_MS + 45_000);
    expect(askings).toHaveLength(5);
    expect(live()).toHaveLength(1);
  });
});

describe("C7: the edge of the minute, and a muting reported while hidden", () => {
  it("asks nothing 55 seconds after a muting", async () => {
    await aWaitWithALiveMicrophone();
    mute(tracks[0]);
    sleeps(55_000);
    await pass(3000);
    expect(askings).toHaveLength(1);
  });

  it("counts from the hiding when the muting is reported while the page is hidden", async () => {
    await aWaitWithALiveMicrophone();
    await shown(false);
    sleeps(30_000);
    mute(tracks[0]);
    sleeps(30_000);
    await shown(true);
    await pass(20_000);
    expect(askings).toHaveLength(1);
  });
});

describe("C4: the second asking, after End and at a late turn of his", () => {
  it("asks nothing after End, though the first asking failed just before it", async () => {
    await inAWait(held(fail));
    release();
    await flush();
    await tap("#end");
    await pass(2000);
    expect(askings).toHaveLength(2);
  });

  it("tries twice at his turn however old the muting is", async () => {
    await hisFirstTurn();
    await shown(false);
    mute(tracks[0]);
    sleeps(60_000);
    answerAsking = thenGood(fail);
    await shown(true);
    await pass(1000);
    expect(askings).toHaveLength(3);
    expect(live()).toHaveLength(1);
  });
});

describe("after End, a new training starts clean", () => {
  it("speaks at once when the last one ended with an asking unanswered", async () => {
    await inAWait(held());
    await tap("#end");
    spoken = [];
    await tap('[data-act="start"]');
    await replies.at(-1)!.say(part("third"));
    expect(words()).toEqual(["third"]);
    expect(askings).toHaveLength(2);
  });

  it("asks nothing before his turn when the last one ended some time after a muting", async () => {
    await hisFirstTurn();
    const r = await answers();
    await r.say(part("first"));
    await pass(40_000);
    await tap("#end");
    spoken = [];
    await tap('[data-act="start"]');
    await replies.at(-1)!.say(part("third"));
    await pass(PART_MS);
    expect(words()).toEqual(["third"]);
    expect(askings).toHaveLength(1);
  });
});

describe("C5: once in his turn, however long it lasts", () => {
  it("does not ask again from the clock while his turn goes on", async () => {
    await hisFirstTurn();
    mute(tracks[0]);
    await flush();
    mute(tracks[1]);
    await pass(60_000);
    expect(askings).toHaveLength(2);
  });
});

describe("C4: the first asking of a sitting", () => {
  // The coach's opening is said, and his first turn asks for the microphone.
  async function firstAsking(answer: NonNullable<typeof answerAsking>) {
    await begin();
    answerAsking = answer;
    await tap('[data-act="start"]');
    await replies[0].say("Here is Ahmed. <member>Peace be with you, friend.</member>");
    await replies[0].end();
    while (!askings.length && now < 60_000) await pass(100);
  }

  it("is made once more half a second after it fails, and the training goes on", async () => {
    await firstAsking(thenGood(fail));
    await pass(1000);
    expect(askings).toHaveLength(2);
    expect(askings[1].at - askings[0].at).toBe(500);
    hisTurnAgain();
    expect(live()).toHaveLength(1);
  });

  it("is not made again once he has tapped End", async () => {
    await firstAsking(fail);
    await tap("#end");
    await pass(2000);
    expect(askings).toHaveLength(1);
  });

  it("is not made again when he has refused it", async () => {
    await firstAsking(async () => { throw Object.assign(new Error("no"), { name: "NotAllowedError" }); });
    await pass(2000);
    expect(askings).toHaveLength(1);
  });
});
