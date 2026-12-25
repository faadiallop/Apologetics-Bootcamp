import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

// Faa, Dec 23, 2026: "I can just press the mute button after I speak, and the agent starts to speak. ...
// Sometimes when the agent speaks, I want to just turn on the mute button and for it to continue speaking."

type Utterance = { text: string; onstart?: () => void; onend?: () => void };
type Ears = { onSpeechStart(): void; onSpeechEnd(sound: Float32Array): void; submitUserSpeechOnPause?: boolean };

// The page's waits run this many times faster than on the site.
const FASTER = 20;
const QUIET_ROOM = 0.004, VOICE = 0.3;

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 3;
  static made: FakeSocket[] = [];
  static reachable = true;
  readyState = FakeSocket.CONNECTING;
  binaryType = "";
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor() { FakeSocket.made.push(this); if (FakeSocket.reachable) setTimeout(() => this.open(), 0); }
  open() { this.readyState = FakeSocket.OPEN; this.onopen?.(); }
  send(data: unknown) { this.sent.push(data); }
  close() { this.readyState = FakeSocket.CLOSED; }
  says(message: object) { this.onmessage?.({ data: JSON.stringify(message) }); }
  kinds() { return this.sent.map((d) => (typeof d === "string" ? (JSON.parse(d) as { type?: string }).type ?? "hello" : "sound")); }
}

let page: OpenedPage;
let voice: Utterance[] = [];
let cut = 0;
let minuteOfQuiet: (() => void) | null = null;
let capture: { port: { onmessage?: (e: { data: { pcm: ArrayBuffer; loud: number } }) => void } } | null = null;
let ears: Ears | null = null, inSpeech = false;
let heardPieces: { text: string; complete: boolean }[] = [];
afterEach(() => { FakeSocket.reachable = true; return page?.close(); });

const MEMBER_SPEAKS = "Here's Ahmed. <member>Peace be with you, friend.</member>";

async function converse(kind: "training" | "practice", hearing: "flux" | "whisper") {
  FakeSocket.made = [];
  voice = []; cut = 0; capture = null; ears = null; inSpeech = false; heardPieces = [];
  page = await openPage(
    (r) => {
      if (r.path === "/api/cards") return json({ groups: {} });
      if (r.path === "/api/status") return json({ hearing, sittings_left: { today: 2, month: 30 }, sittings_a_day: 2 });
      if (r.path === "/api/turn") return json({ session_id: "s1", reply: MEMBER_SPEAKS });
      if (r.path === "/api/listen") return json(heardPieces.shift() ?? { text: "", complete: false });
      return json({});
    },
    { hash: "#path/islam", stored: { "invite-code": "invited" } },
  );
  const w = page.window as unknown as Record<string, any>;
  const wait = w.setTimeout.bind(w);
  const clear = w.clearTimeout.bind(w);
  const MINUTE = -1;
  w.setTimeout = (then: () => void, ms = 0, ...rest: unknown[]) => {
    if (ms === 60_000) { minuteOfQuiet = then; return MINUTE; }
    return wait(then, ms / FASTER, ...rest);
  };
  w.clearTimeout = (id: unknown) => { if (id === MINUTE) minuteOfQuiet = null; else clear(id); };
  w.WebSocket = FakeSocket;
  w.AudioContext = class {
    audioWorklet = { addModule: async () => {} };
    createMediaStreamSource() { return { connect() {} }; }
    async resume() {}
    async close() {}
  };
  w.AudioWorkletNode = class { port = {}; constructor() { capture = this; } };
  w.URL.createObjectURL = () => "blob:capture";
  w.URL.revokeObjectURL = () => {};
  w.navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [] });
  w.vad.MicVAD.new = async (options: Ears) => {
    ears = options;
    return {
      async start() {},
      // As vad-web 0.0.31 does: a pause hands over a half-said piece only when it is asked to.
      async pause() { if (inSpeech && options.submitUserSpeechOnPause) options.onSpeechEnd(new Float32Array(1600)); inSpeech = false; },
      destroy() {},
    };
  };
  const speak = w.speechSynthesis.speak;
  w.speechSynthesis = {
    ...w.speechSynthesis,
    speak(u: Utterance) { speak(u); if (u.text.trim()) { voice.push(u); u.onstart?.(); } },
    cancel() { if (voice.length) cut++; },
  };
  if (kind === "training") page.click('[data-act="start"]');
  else {
    const start = page.document.createElement("button");
    Object.assign(start.dataset, { act: "practice", group: "islam" });
    start.id = "try-practice";
    page.document.body.appendChild(start);
    page.click("#try-practice");
  }
  await page.settle();
}

async function letHimFinishSpeaking() {
  while (voice.length) { voice.shift()!.onend?.(); await page.settle(); }
}
async function until(what: string, holds: () => boolean) {
  for (let i = 0; i < 200; i++) {
    if (holds()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error(`never happened: ${what} (the screen says ${state()})`);
}
const sound = (loud: number) => capture!.port.onmessage!({ data: { pcm: new ArrayBuffer(2560), loud } });
const state = () => page.document.querySelector("#live")!.getAttribute("data-state");
const head = () => page.document.querySelector("#live-head")!.textContent;
const sub = () => page.document.querySelector("#live-sub")!.textContent;
const button = () => page.document.querySelector("#mute")!.getAttribute("aria-label");
const turns = () => page.requests.filter((r) => r.path === "/api/turn").map((r) => (r.body as { text: string }).text);
const socket = () => FakeSocket.made.at(-1)!;
const mute = () => page.click("#mute");
// Leaving the page, or locking the phone, and coming back.
function look(away: boolean) {
  Object.defineProperty(page.document, "hidden", { configurable: true, get: () => away });
  page.document.dispatchEvent(new page.window.Event("visibilitychange"));
}

async function hisTurn(kind: "training" | "practice", hearing: "flux" | "whisper" = "flux") {
  await converse(kind, hearing);
  await letHimFinishSpeaking();
  expect(state()).toBe("turn");
  expect(turns()).toHaveLength(1);
}

describe.each(["training", "practice"] as const)("Mute after he speaks ends his turn (streamed hearing, %s)", (kind) => {
  it("mid-sentence: what he said is sent, the member answers, and the microphone stays off until he unmutes", async () => {
    await hisTurn(kind);
    sound(VOICE);
    socket().says({ type: "speech" });
    sound(VOICE);

    mute();
    expect(state()).toBe("sending");
    expect(head()).toBe("Sending what you said…");
    expect(sub()).not.toMatch(/Unmute/);
    expect(button()).toBe("Unmute");
    await until("the page says he has finished", () => socket().kinds().includes("finish"));

    socket().says({ type: "heard", text: "How do you know it was" });
    await until("the member answers", () => voice.length > 0);
    expect(turns().at(-1)).toBe("How do you know it was");
    expect(button()).toBe("Unmute");

    const sockets = FakeSocket.made.length;
    await letHimFinishSpeaking();
    expect(state()).toBe("muted");
    expect(FakeSocket.made).toHaveLength(sockets);

    mute();
    await page.settle();
    expect(state()).toBe("turn");
    expect(FakeSocket.made).toHaveLength(sockets + 1);
  });

  it("right after the last word: sound still on its way from the microphone is sent before the finish, and none after", async () => {
    await hisTurn(kind);
    sound(VOICE);
    const before = socket().kinds().filter((k) => k === "sound").length;

    mute();
    sound(VOICE);
    await until("the page says he has finished", () => socket().kinds().includes("finish"));
    sound(VOICE);

    const kinds = socket().kinds();
    expect(kinds.filter((k) => k === "sound")).toHaveLength(before + 1);
    expect(kinds.at(-1)).toBe("finish");
    socket().says({ type: "heard", text: "Yes" });
    await until("the turn is sent", () => turns().length === 2);
    expect(turns().at(-1)).toBe("Yes");
  });

  it("after a look away: what he said before he left the page is sent, though the hearing has not yet said that he spoke", async () => {
    await hisTurn(kind);
    sound(VOICE);
    look(true);
    look(false);

    mute();
    expect(state()).toBe("sending");
    await until("the page says he has finished", () => socket().kinds().includes("finish"));
    socket().says({ type: "heard", text: "Jesus is Lord" });
    await until("the turn is sent", () => turns().length === 2);
    expect(turns().at(-1)).toBe("Jesus is Lord");
  });
});

describe("Mute on his turn when there is nothing to send (streamed hearing)", () => {
  it("with nothing said, it is a plain mute, and unmuting listens", async () => {
    await hisTurn("training");
    sound(QUIET_ROOM);

    mute();
    await page.settle();
    expect(state()).toBe("muted");
    expect(sub()).toBe("Tap Unmute to answer");
    expect(socket().kinds()).not.toContain("finish");
    expect(turns()).toHaveLength(1);

    mute();
    await page.settle();
    expect(state()).toBe("turn");
  });

  it("with only a noise heard, it becomes a plain mute once the hearing finds no words, and sends nothing", async () => {
    await hisTurn("training");
    sound(VOICE);
    mute();
    await until("the page says he has finished", () => socket().kinds().includes("finish"));

    socket().says({ type: "quiet" });
    await page.settle();
    expect(state()).toBe("muted");
    expect(turns()).toHaveLength(1);

    mute();
    await page.settle();
    expect(state()).toBe("turn");
  });
});

describe("while his words are being sent (streamed hearing)", () => {
  async function sending() {
    await hisTurn("training");
    sound(VOICE);
    socket().says({ type: "speech" });
    mute();
    await until("the page says he has finished", () => socket().kinds().includes("finish"));
  }

  it("unmuting keeps the words, and the microphone is on at his next turn", async () => {
    await sending();
    mute();
    expect(button()).toBe("Mute");
    expect(state()).toBe("sending");

    socket().says({ type: "heard", text: "How do you know?" });
    await until("the member answers", () => voice.length > 0);
    expect(turns()).toEqual([turns()[0], "How do you know?"]);
    await letHimFinishSpeaking();
    expect(state()).toBe("turn");
  });

  it("unmuting listens again when no words were found", async () => {
    await sending();
    mute();
    socket().says({ type: "quiet" });
    await page.settle();
    expect(state()).toBe("turn");
    expect(button()).toBe("Mute");
    expect(turns()).toHaveLength(1);
  });

  it("Time out sends \"Time out.\" once, in place of the words", async () => {
    await sending();
    const listening = socket();
    page.click("#centre");
    listening.says({ type: "heard", text: "How do you know?" });
    await until("the turn is sent", () => turns().length > 1);
    await page.settle();
    expect(turns().slice(1)).toEqual(["Time out."]);
  });

  it("End sends nothing", async () => {
    await sending();
    const listening = socket();
    page.click("#end");
    listening.says({ type: "heard", text: "How do you know?" });
    await page.settle();
    expect(turns()).toHaveLength(1);
  });

  it("the minute of quiet that turns the microphone off does not drop them", async () => {
    await hisTurn("training");
    expect(minuteOfQuiet).not.toBeNull();
    sound(VOICE);
    mute();
    minuteOfQuiet?.();
    await page.settle();
    expect(state()).toBe("sending");
  });

  it("on a connection still opening, the finish is kept however much he said", async () => {
    FakeSocket.reachable = false;
    await hisTurn("training");
    for (let i = 0; i < 200; i++) sound(VOICE);
    mute();
    await new Promise((r) => setTimeout(r, 100));
    socket().open();
    expect(socket().kinds().at(-1)).toBe("finish");
  });

  it("with no answer from the hearing, he is asked to say it again rather than left waiting", async () => {
    await sending();
    await until("he is asked again", () => voice.some((u) => /so I missed that/.test(u.text)));
    await letHimFinishSpeaking();
    expect(state()).toBe("muted");
    expect(turns()).toHaveLength(1);
  });
});

describe.each([["training", "flux"], ["practice", "flux"], ["training", "whisper"]] as const)("Mute while they speak (%s, %s hearing)", (kind, hearing) => {
  it("lets them speak on to the end, and the microphone stays off until he unmutes", async () => {
    await converse(kind, hearing);
    expect(voice.map((u) => u.text)).toEqual(["Here's Ahmed."]);
    const cutBefore = cut;

    mute();
    voice.shift()!.onend?.();
    await page.settle();
    expect(voice.map((u) => u.text)).toEqual(["Peace be with you, friend."]);
    expect(state()).toBe("member");
    expect(button()).toBe("Unmute");
    expect(cut).toBe(cutBefore);

    await letHimFinishSpeaking();
    expect(state()).toBe("muted");
    expect(turns()).toHaveLength(1);
    expect(FakeSocket.made).toHaveLength(0);

    mute();
    await page.settle();
    expect(state()).toBe("turn");
  });
});

describe("Mute on his turn with the hearing by pieces (Whisper)", () => {
  it("mid-sentence: the half-said piece is heard and sent with the one before it", async () => {
    await hisTurn("training", "whisper");
    heardPieces = [{ text: "How do you know", complete: false }, { text: "it was changed", complete: false }];
    ears!.onSpeechStart();
    ears!.onSpeechEnd(new Float32Array(1600));
    await page.settle();
    ears!.onSpeechStart();
    inSpeech = true;

    mute();
    expect(state()).toBe("sending");
    await until("the turn is sent", () => turns().length === 2);
    expect(turns().at(-1)).toBe("How do you know it was changed");
    await letHimFinishSpeaking();
    expect(state()).toBe("muted");
  });

  it("with nothing said, it is a plain mute", async () => {
    await hisTurn("training", "whisper");
    mute();
    await page.settle();
    expect(state()).toBe("muted");
    expect(turns()).toHaveLength(1);
  });

  it("with only a noise heard, it becomes a plain mute and sends nothing", async () => {
    await hisTurn("training", "whisper");
    ears!.onSpeechStart();
    inSpeech = true;
    mute();
    await until("the microphone reads as off", () => state() === "muted");
    expect(turns()).toHaveLength(1);
  });
});
