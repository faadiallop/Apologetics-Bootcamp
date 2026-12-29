import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

// Blueprint #554, T2: the page's side of a held reply: it says that it can take one, and says when it has its first words.

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static made: FakeSocket[] = [];
  readyState = 0;
  sent: unknown[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor() { FakeSocket.made.push(this); }
  send(data: unknown) { this.sent.push(data); }
  close() { this.readyState = 3; this.closed = true; }
  says(message: object) { this.onmessage?.({ data: JSON.stringify(message) }); }
  said() { return this.sent.filter((d): d is string => typeof d === "string").map((d) => JSON.parse(d)); }
}

class FakeAudio {
  audioWorklet = { addModule: async () => {} };
  resume() { return Promise.resolve(); }
  close() { return Promise.resolve(); }
}

let page: OpenedPage;
afterEach(() => page?.close());

async function hisTurn() {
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
  const w = page.window as unknown as Record<string, unknown>;
  w.WebSocket = FakeSocket;
  w.AudioContext = FakeAudio;
  // The page's streams are a browser's own, which these stand in for.
  const own = globalThis as unknown as Record<string, unknown>;
  for (const name of ["ReadableStream", "Response", "TextEncoder", "TextDecoderStream"]) w[name] = own[name];
  // Each sentence is said at once, so that it is soon his turn again.
  w.speechSynthesis = { getVoices: () => [], cancel: () => {}, speak: (u: { text: string; onstart?: () => void; onend?: () => void }) => {
    page.spoken.push(u.text);
    setTimeout(() => { u.onstart?.(); u.onend?.(); }, 0);
  } };
  (page.window.navigator as unknown as { mediaDevices: { getUserMedia: () => Promise<never> } }).mediaDevices.getUserMedia = () => new Promise(() => {});
  page.click('[data-act="start"]');
  await page.settle();
  const socket = FakeSocket.made[0]!;
  socket.readyState = FakeSocket.OPEN;
  socket.onopen!();
  await taken(socket);
  return socket;
}
// What the socket sends once a listen has taken it.
const taken = async (socket: FakeSocket) => {
  for (let i = 0; i < 100 && !socket.said().some((m) => m.type === "asked"); i++) await new Promise((r) => setTimeout(r, 50));
  expect(socket.said().some((m) => m.type === "asked")).toBe(true);
};
const turns = () => page.requests.filter((r) => r.path === "/api/turn").map((r) => (r.body as { text: string }).text);

describe("C5: the page takes a held reply", () => {
  it("says that it can, says the reply from the connection that heard him, and says that it has it", async () => {
    const socket = await hisTurn();
    expect(socket.said()[0]).toMatchObject({ ahead: true, tz: expect.any(String) });
    const before = turns().length;
    socket.says({ type: "heard", text: "Hello, coach.", reply: true });
    await page.settle();
    expect(socket.closed).toBe(false);
    socket.says({ say: "Well said, and now ask him again. " });
    await page.settle();
    expect(socket.said().filter((m) => m.type === "took").length).toBe(1);
    socket.says({ end: { status: 200, session_id: "s1", reply: "Well said, and now ask him again." } });
    await page.settle();
    expect(page.spoken.join(" ")).toContain("Well said");
    expect(socket.closed).toBe(true);
    expect(turns().length).toBe(before);
  });

  it("asks as ever when the connection closes with none of the reply", async () => {
    const socket = await hisTurn();
    socket.says({ type: "heard", text: "Hello, coach.", reply: true });
    await page.settle();
    socket.onclose!();
    await page.settle();
    expect(turns().at(-1)).toBe("Hello, coach.");
  });
});
