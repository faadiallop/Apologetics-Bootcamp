import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

// #536: an iPhone's browser may mute a microphone the page holds open once its voice has spoken (WebKit 218815).

type Utterance = { text: string; onstart?: () => void; onend?: () => void };
type Track = { muted: boolean; stopped: boolean; onmute: (() => void) | null; stop(): void };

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
let tracks: Track[] = [];
let asked = 0;
// What the next asking does, in place of handing over a microphone at once.
let answer: ((give: () => unknown) => Promise<unknown>) | null = null;
let hidden = false;
afterEach(() => page?.close());

function microphone() {
  const track: Track = { muted: false, stopped: false, onmute: null, stop() { this.stopped = true; } };
  tracks.push(track);
  return { getTracks: () => [track] };
}

async function hisTurn(first: typeof answer = null) {
  FakeSocket.made = [];
  voice = []; tracks = []; asked = 0; answer = first; hidden = false;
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
  w.navigator.mediaDevices.getUserMedia = async () => { asked++; return answer ? answer(microphone) : microphone(); };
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
async function mutes(track = tracks.at(-1)!) { track.muted = true; track.onmute?.(); await page.settle(); }
// He says something, the site hears it, and the member answers: his next turn begins.
async function answersAndListensAgain() {
  socket().says({ type: "heard", text: "How do you know" });
  await page.settle();
  await letHimFinishSpeaking();
  expect(state()).toBe("turn");
}
// The listening restarts within his turn: the site heard only quiet, the page muted itself, and he unmutes.
async function quiet() { socket().says({ type: "quiet" }); await page.settle(); }
async function unmute() { page.click("#mute"); await page.settle(); }
const open = () => tracks.filter((t) => !t.stopped).length;
const always = () => answer = async (give) => { const stream = give(); tracks.at(-1)!.muted = true; return stream; };

describe("C2: a muted microphone is asked for again at most once in his turn", () => {
  it("asks once though the new one is muted too and the listening restarts, and once more on Unmute", async () => {
    await hisTurn();
    always();
    await mutes();
    expect(asked).toBe(2);
    await mutes();
    expect(asked).toBe(2);
    await quiet(); // the page mutes itself
    expect(asked).toBe(2);
    await unmute();
    expect(asked).toBe(3);
    await mutes();
    expect(asked).toBe(3);
    expect(open()).toBe(1);
  });

  it("does not ask again when the site's hearing fails and it listens again in the same turn", async () => {
    await hisTurn();
    always();
    await mutes();
    for (let failure = 0; failure < 2; failure++) {
      socket().says({ type: "lost" });
      await page.settle();
      await letHimFinishSpeaking();
      expect(state()).toBe("turn");
    }
    expect(asked).toBe(2);
  });

  it("does not ask twice over while the first asking is still unanswered", async () => {
    await hisTurn();
    let release!: () => void;
    answer = (give) => new Promise((r) => (release = () => r(give())));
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
    answer = async () => { throw Object.assign(new Error("in a call"), { name: "NotAllowedError" }); };
    await mutes();
    expect(asked).toBe(2);
    expect(state()).toBe("turn");
    expect(page.spoken).toHaveLength(spoken);
    // His next turn still comes, asks once more, and does not end the training either.
    await answersAndListensAgain();
    expect(asked).toBe(3);
    answer = null;
    await answersAndListensAgain();
    expect(asked).toBe(4);
    expect(open()).toBe(1);
  });

  it("leaves no microphone open when End is tapped while it asks again", async () => {
    await hisTurn();
    let release!: () => void;
    answer = (give) => new Promise((r) => (release = () => r(give())));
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
