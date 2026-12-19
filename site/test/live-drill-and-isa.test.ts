// The line under the coach and how the voice says Isa, from the owner's local run of Dec 19.
import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage, type Site } from "./page-harness";

type Utterance = { text: string; onstart?: () => void; onend?: () => void };

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 3;
  static made: FakeSocket[] = [];
  readyState = FakeSocket.CONNECTING;
  binaryType = "";
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor() { FakeSocket.made.push(this); }
  open() { this.readyState = FakeSocket.OPEN; this.onopen?.(); }
  send(data: unknown) { this.sent.push(data); }
  close() { this.readyState = FakeSocket.CLOSED; }
  says(message: object) { this.onmessage?.({ data: JSON.stringify(message) }); }
  dropped() { this.readyState = FakeSocket.CLOSED; this.onclose?.(); }
}

let page: OpenedPage;
let ears: { onSpeechEnd(sound: Float32Array): void } | null = null;
afterEach(() => page?.close());

function streamed(events: object[]) {
  const text = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");
  return new Response(text, { headers: { "content-type": "text/event-stream" } });
}

// Opens training with the given site. The voice speaks each utterance only when the test says so,
// unless it is told to run on by itself.
async function training(site: Site, hearing: "whisper" | "flux", voice: "held" | "runs" = "runs", groups: object = {}) {
  FakeSocket.made = [];
  page = await openPage(
    (request) => {
      if (request.path === "/api/cards") return json({ groups });
      if (request.path === "/api/status") return json(hearing === "flux" ? { hearing: "flux" } : {});
      return site(request);
    },
    { hash: "#path/islam", stored: { "invite-code": "invited" } },
  );
  const w = page.window as unknown as Record<string, any>;
  w.TextDecoderStream = (globalThis as unknown as { TextDecoderStream: unknown }).TextDecoderStream;
  w.WebSocket = FakeSocket;
  w.AudioContext = class { audioWorklet = { addModule: async () => {} }; resume = async () => {}; close = async () => {}; };
  w.navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
  ears = null;
  w.vad.MicVAD.new = async (opts: typeof ears) => { ears = opts; return { start() {}, pause() {}, destroy() {} }; };
  const voiced: Utterance[] = [];
  const speak = w.speechSynthesis.speak;
  w.speechSynthesis = {
    ...w.speechSynthesis,
    speak(u: Utterance) {
      speak(u);
      if (!u.text.trim()) return;
      voiced.push(u);
      if (voice === "runs") setTimeout(() => { u.onstart?.(); u.onend?.(); }, 0);
    },
  };
  page.click('[data-act="start"]');
  await page.settle();
  return voiced;
}

const head = () => page.document.querySelector("#live-head")!.textContent;
const sub = () => page.document.querySelector("#live-sub")!.textContent;

describe("1: the line under the coach names the drill of this session's round", () => {
  // The owner's local run of Dec 19: the card still said crossing to Christ all through his full conversations.
  it("shows the round's drill when the card names an earlier one", async () => {
    const fields = {
      v: 1, group: "islam", stage: "turn_to_christ", lessons: [], hard_tactics: [], personas: [], milestones: {}, tactics: [],
      stopped_in: { kind: "drill", id: "bridge", progress: "part_way" },
    };
    const voiced = await training((r) => (r.path === "/api/turn" ? json({ session_id: "s1", reply: "Let's go on.", drill: "full_conversation" }) : json({})),
      "whisper", "held", { islam: { saved_at: "2026-12-19T10:00:00Z", fields } });
    expect(voiced.at(-1)!.text).toBe("Let's go on.");
    expect(head()).toBe("Coach is speaking");
    expect(sub()).toBe("Drill: full conversation");
  });
});

describe("2: the voice says Isa as a name", () => {
  it("hands the voice a spelling it reads as a word, not letter by letter", async () => {
    const voiced = await training((r) => (r.path === "/api/turn" ? json({ session_id: "s1", reply: "Your book calls Isa a Word from Allah. Isaiah says more." }) : json({})), "whisper", "held");
    expect(voiced[0].text).toBe("Your book calls Eesa a Word from Allah.");
    voiced[0].onend?.();
    await page.settle();
    expect(voiced.at(-1)!.text).toBe("Isaiah says more.");
  });
});
