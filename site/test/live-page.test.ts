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

describe("1: who speaks is set before the screen shows the voice", () => {
  it("shows the member speaking as soon as his words are handed to the voice, before the browser says they began", async () => {
    const voiced = await training(
      (r) => (r.path === "/api/turn"
        ? streamed([{ say: "You're at a mosque open day. Here's Ahmed. <member>Peace be with you, friend.</member>" }, { end: { status: 200, session_id: "s1", reply: "" } }])
        : json({})),
      "whisper",
      "held",
    );
    expect(voiced.map((u) => u.text)).toEqual(["You're at a mosque open day."]);
    voiced[0].onend?.();
    await page.settle();
    expect(voiced.map((u) => u.text).at(-1)).toBe("Here's Ahmed.");

    voiced[1].onend?.();
    await page.settle();

    expect(voiced.at(-1)!.text).toBe("Peace be with you, friend.");
    expect(state()).toBe("member");
    expect(head()).toBe("Ahmed is speaking");
  });

  it("shows the member from the first word when his words open the reply", async () => {
    const voiced = await training(
      (r) => (r.path === "/api/turn" ? json({ session_id: "s1", reply: "<member>Peace be with you, friend.</member>" }) : json({})),
      "whisper",
      "held",
    );
    expect(voiced).toHaveLength(1);
    expect(state()).toBe("member");
  });
});

describe("3: after a minute with no speech, one tap resumes listening", () => {
  it("shows Unmute once listening pauses for quiet, and a single tap listens again", async () => {
    await training((r) => (r.path === "/api/turn" ? json({ session_id: "s1", reply: "Here's Ahmed. <member>Peace be with you.</member>" }) : json({})), "flux");
    expect(state()).toBe("turn");
    const socket = FakeSocket.made.at(-1)!;

    socket.says({ type: "quiet" });
    await page.settle();
    expect(state()).toBe("muted");
    expect(page.document.querySelector("#mute-cap")!.textContent).toBe("Unmute");

    page.click("#mute");
    await page.settle();
    expect(state()).toBe("turn");
  });
});

describe("4: the first hearing of a new session carries its id", () => {
  it("opens the hearing socket with the new session's id while the coach still speaks", async () => {
    const voiced = await training(
      (r) => (r.path === "/api/turn"
        ? streamed([{ say: "Welcome to the training. " }, { say: "Shall we begin?" }, { end: { status: 200, session_id: "new-session", reply: "Welcome to the training. Shall we begin?" } }])
        : json({})),
      "flux",
      "held",
    );
    expect(voiced.map((u) => u.text)).toEqual(["Welcome to the training."]);

    voiced[0].onend?.();
    await page.settle();
    expect(voiced.at(-1)!.text).toBe("Shall we begin?");
    const socket = FakeSocket.made.at(-1)!;
    socket.open();

    const hello = JSON.parse(socket.sent[0] as string) as { session_id: string };
    expect(hello.session_id).toBe("new-session");
  });
});

describe("5: when the site cannot be reached, the page does not blame its hearing", () => {
  const reply = (r: { path: string }) => (r.path === "/api/turn" ? json({ session_id: "s1", reply: "Welcome to the training." }) : json({}));
  const offline = /couldn't reach the site/i;

  it("streamed hearing: a socket that never opens is the site out of reach", async () => {
    const voiced = await training(reply, "flux");
    FakeSocket.made.at(-1)!.dropped();
    await page.settle();
    const said = voiced.map((u) => u.text).slice(1).join(" ");
    expect(said).toMatch(offline);
    expect(said).not.toMatch(/hearing/i);
  });

  it("streamed hearing: a socket the site opened and then lost is still the hearing failing", async () => {
    const voiced = await training(reply, "flux");
    const socket = FakeSocket.made.at(-1)!;
    socket.open();
    socket.says({ type: "lost" });
    await page.settle();
    expect(voiced.map((u) => u.text).slice(1).join(" ")).toMatch(/hearing failed/i);
  });

  it("Whisper hearing: a request that never reaches the site is the site out of reach", async () => {
    const voiced = await training((r) => {
      if (r.path === "/api/listen") throw new TypeError("Failed to fetch");
      return reply(r);
    }, "whisper");
    ears!.onSpeechEnd(new Float32Array(16000));
    await page.settle();
    const said = voiced.map((u) => u.text).slice(1).join(" ");
    expect(said).toMatch(offline);
    expect(said).not.toMatch(/hearing/i);
  });
});

describe("6: the line under a speaking member sets the scene", () => {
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

describe("7: the progress panel lists the drill in hand last", () => {
  it("puts cleared tactics above the one being drilled, whatever their order in the syllabus", async () => {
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
    expect(names.slice(0, 4)).toEqual(["Gather", "Burden of proof", "Staying on topic", "The rescues"]);
  });
});
