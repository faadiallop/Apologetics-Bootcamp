import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

// #536: an iPhone's browser may mute a microphone the page holds open once its voice has spoken (WebKit 218815).

type Utterance = { text: string; onstart?: () => void; onend?: () => void };
class FakeTrack extends EventTarget {
  muted = false;
  stopped = false;
  onmute: (() => void) | null = null;
  constructor() { super(); this.addEventListener("mute", () => this.onmute?.()); }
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
let voice: Utterance[] = [];
let tracks: FakeTrack[] = [];
let asked = 0;
let nextAsking: ((give: () => unknown) => Promise<unknown>) | null = null;
let hidden = false;
afterEach(() => page?.close());

function microphone() {
  const track = new FakeTrack();
  tracks.push(track);
  return { getTracks: () => [track] };
}

async function hisTurn(first: typeof nextAsking = null) {
  FakeSocket.made = [];
  voice = []; tracks = []; asked = 0; nextAsking = first; hidden = false;
  page = await openPage(
    (r) => {
      if (r.path === "/api/cards") return json({ groups: {} });
      if (r.path === "/api/status") return json({ hearing: "flux", sittings_left: { today: 2, month: 30 }, sittings_a_day: 2 });
      if (r.path === "/api/turn") return json({ session_id: "s1", reply: "Here's Ahmed. <member>Peace be with you, friend.</member>" });
      return json({});
    },
    { hash: "#path/islam", stored: { "invite-code": "invited" } },
  );
  const w = page.window as unknown as Record<string, any>;
  w.WebSocket = FakeSocket;
  w.AudioContext = class {
    audioWorklet = { addModule: async () => {} };
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    async resume() {}
    async close() {}
  };
  w.AudioWorkletNode = class { port = {}; };
  w.URL.createObjectURL = () => "blob:capture";
  w.URL.revokeObjectURL = () => {};
  w.navigator.mediaDevices.getUserMedia = async () => { asked++; return nextAsking ? nextAsking(microphone) : microphone(); };
  Object.defineProperty(w.document, "hidden", { configurable: true, get: () => hidden });
  const speak = w.speechSynthesis.speak;
  w.speechSynthesis = { ...w.speechSynthesis, speak(u: Utterance) { speak(u); if (u.text.trim()) { voice.push(u); u.onstart?.(); } } };
  page.click('[data-act="start"]');
  await page.settle();
  await letHimFinishSpeaking();
  expect(state()).toBe("turn");
  expect(asked).toBe(1);
}

async function letHimFinishSpeaking() {
  while (voice.length) { voice.shift()!.onend?.(); await page.settle(); }
}
const state = () => page.document.querySelector("#live")!.getAttribute("data-state");
const socket = () => FakeSocket.made.at(-1)!;
async function mutes(track = tracks.at(-1)!) { track.muted = true; track.dispatchEvent(new Event("mute")); await page.settle(); }
async function answersAndListensAgain() {
  socket().says({ type: "heard", text: "How do you know" });
  await page.settle();
  await letHimFinishSpeaking();
  expect(state()).toBe("turn");
}
async function siteHearsOnlyQuiet() { socket().says({ type: "quiet" }); await page.settle(); }
async function unmute() { page.click("#mute"); await page.settle(); }
const open = () => tracks.filter((t) => !t.stopped).length;
const always = () => nextAsking = async (give) => { const stream = give(); tracks.at(-1)!.muted = true; return stream; };

describe("C2: a muted microphone is asked for again at most once in his turn until the voice speaks", () => {
  it("asks once though the new one is muted too and the listening restarts, and once more on Unmute", async () => {
    await hisTurn();
    always();
    await mutes();
    expect(asked).toBe(2);
    await mutes();
    expect(asked).toBe(2);
    await siteHearsOnlyQuiet();
    expect(asked).toBe(2);
    await unmute();
    expect(asked).toBe(3);
    await mutes();
    expect(asked).toBe(3);
    expect(open()).toBe(1);
  });

  // #548 (C5): each time the voice has spoken, his turn may ask afresh, so that he is heard after being asked to say it again.
  it("asks afresh when the page has said the site's hearing failed and it listens again in the same turn", async () => {
    await hisTurn();
    always();
    await mutes();
    for (let failure = 0; failure < 2; failure++) {
      socket().says({ type: "lost" });
      await page.settle();
      await letHimFinishSpeaking();
      expect(state()).toBe("turn");
    }
    expect(asked).toBe(4);
  });

  it("does not ask twice over while the first asking is still unanswered", async () => {
    await hisTurn();
    let release!: () => void;
    nextAsking = (give) => new Promise((r) => (release = () => r(give())));
    await mutes();
    page.click("#mute");
    await page.settle();
    await unmute();
    expect(asked).toBe(2);
    release();
    await page.settle();
    expect(open()).toBe(1);
  });

  it("asks once in each turn", async () => {
    await hisTurn();
    always();
    await mutes();
    await answersAndListensAgain();
    expect(asked).toBe(3);
  });

  it("keeps a microphone that is not muted open from turn to turn", async () => {
    await hisTurn();
    await answersAndListensAgain();
    await answersAndListensAgain();
    expect(asked).toBe(1);
    expect(open()).toBe(1);
  });
});

async function shown(visible: boolean) {
  hidden = !visible;
  page.document.dispatchEvent(new page.window.Event("visibilitychange"));
  await page.settle();
}
const ended = () => /You ended the training/.test(page.document.body.textContent ?? "");

describe("C3: asking again while hidden, failing, or cut off by End", () => {
  it("does not ask while the page is hidden, and looks again when it is shown", async () => {
    await hisTurn();
    await shown(false);
    await mutes();
    expect(asked).toBe(1);
    expect(open()).toBe(1);
    await shown(true);
    expect(asked).toBe(2);
    expect(tracks[0].stopped).toBe(true);
    expect(open()).toBe(1);
  });

  it("leaves the turn as it was and the training going when asking fails", async () => {
    await hisTurn();
    const spoken = page.spoken.length;
    nextAsking = async () => { throw Object.assign(new Error("in a call"), { name: "NotAllowedError" }); };
    await mutes();
    expect(asked).toBe(2);
    expect(state()).toBe("turn");
    expect(page.spoken).toHaveLength(spoken);
    await answersAndListensAgain();
    expect(asked).toBe(3);
    nextAsking = null;
    await answersAndListensAgain();
    expect(asked).toBe(4);
    expect(open()).toBe(1);
  });

  it("leaves no microphone open when End is tapped while it asks again", async () => {
    await hisTurn();
    let release!: () => void;
    nextAsking = (give) => new Promise((r) => (release = () => r(give())));
    await mutes();
    page.click("#end");
    await page.settle();
    expect(ended()).toBe(true);
    release();
    await page.settle();
    expect(tracks).toHaveLength(2);
    expect(open()).toBe(0);
  });

  it("leaves no microphone open when End is tapped while it first asks", async () => {
    let release!: () => void;
    await hisTurn((give) => new Promise((r) => (release = () => r(give()))));
    page.click("#end");
    await page.settle();
    release();
    await page.settle();
    expect(tracks).toHaveLength(1);
    expect(open()).toBe(0);
  });
});
