// The line under the speaker and the order of the progress panel, from the owner's local run of Dec 15.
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

const state = () => page.document.querySelector("#live")!.getAttribute("data-state");
const head = () => page.document.querySelector("#live-head")!.textContent;
const sub = () => page.document.querySelector("#live-sub")!.textContent;

describe("1: the line under a speaking member sets the scene", () => {
  // Streams the coach's setup and lets the voice speak until the member has the floor.
  async function setUp(before: string) {
    const voiced = await training(
      (r) => (r.path === "/api/turn"
        ? streamed([{ say: `${before} <member>If the Qur'an were from Satan, why would it send you to the Bible?</member>` }, { end: { status: 200, session_id: "s1", reply: "" } }])
        : json({})),
      "whisper",
      "held",
    );
    for (let i = 0; i < 10 && state() !== "member"; i++) { voiced.at(-1)!.onend?.(); await page.settle(); }
    expect(head()).toBe("Idris is speaking");
  }

  it("shows the sentence that names him, not the coach's opening praise", async () => {
    await setUp("Yes, that's the park-it move: you honor the hurt, and you ask to go back. Now let's practice. You're talking with Idris, a fast, confident street apologist, at a bus stop. Idris will raise side issues. Here's Idris.");
    expect(sub()).toBe("You're talking with Idris, a fast, confident street apologist, at a bus stop");
  });

  it("says plainly who he is when no sentence names him", async () => {
    await setUp("Same drill, a new scene. Here's Idris.");
    expect(sub()).toBe("Idris is the member in this round");
  });
});

describe("2: the progress panel lists the drill in hand first", () => {
  it("puts the tactic being drilled at the top and the cleared ones below it, latest first, so Gather sits at the bottom", async () => {
    const tactic = (id: string, status: string) => ({ id, status, hits: 0, chances: 0, passes_in_row: status === "cleared" ? 2 : 1, passes_needed: 2 });
    const fields = {
      v: 1, group: "islam", stage: "method", lessons: [], hard_tactics: [], personas: [], milestones: {},
      stopped_in: { kind: "drill", id: "rescues", progress: "part_way" },
      tactics: [tactic("gather", "cleared"), tactic("burden_of_proof", "cleared"), tactic("rescues", "drilling"), tactic("staying_on_topic", "cleared")],
    };
    await training((r) => (r.path === "/api/turn" ? json({ session_id: "s1", reply: "Welcome back." }) : json({})), "whisper", "held",
      { islam: { saved_at: "2026-12-15T10:00:00Z", fields } });
    page.click("#progress-toggle");
    await page.settle();
    const names = [...page.document.querySelectorAll("#panel-body .rows .row span:first-child")].map((s) => s.textContent);
    expect(names.slice(0, 4)).toEqual(["The rescues", "Staying on topic", "Burden of proof", "Gather"]);
  });
});

describe("3: the line under the coach names the drill of this session's round", () => {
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

describe("4: the voice says Isa as a name", () => {
  it("hands the voice a spelling it reads as a word, not letter by letter", async () => {
    const voiced = await training((r) => (r.path === "/api/turn" ? json({ session_id: "s1", reply: "Your book calls Isa a Word from Allah. Isaiah says more." }) : json({})), "whisper", "held");
    expect(voiced[0].text).toBe("Your book calls Eesa a Word from Allah.");
    voiced[0].onend?.();
    await page.settle();
    expect(voiced.at(-1)!.text).toBe("Isaiah says more.");
  });
});
