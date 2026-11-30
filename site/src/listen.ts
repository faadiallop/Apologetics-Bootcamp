// Listening. The page streams the trainee's voice here, and the Worker passes it on to a speech
// model made for conversation (Deepgram Flux, on Workers AI), which says when he has finished
// speaking. His words go back to the page, which sends them as a turn. One socket is one answer.
//
// The page sends, in order: one text message, {"token", "session_id"}, then his voice as binary
// messages of raw 16-bit little-endian PCM at 16 kHz, mono. The Worker sends back JSON:
//   {"type": "speech"}                  he has begun to speak
//   {"type": "heard", "text"}           he has finished; the socket then closes
//   {"type": "refused", "reason", "error"}  not let listen (signed out, paused, a limit reached)
//   {"type": "quiet"}                   listened as long as one answer may take; the page waits for a tap
//   {"type": "lost"}                    the speech model failed

export const LISTEN_MODEL = "@cf/deepgram/flux";
export const SAMPLE_RATE = 16_000;
/**
 * How the speech model hears. At its default end-of-turn confidence (0.7) it closed a turn at a
 * one-second pause mid-sentence; 0.9, its highest, waits for him to finish. "Injil" was heard as
 * "angel" without the hint. The model takes one key term.
 */
export const HEARING = { eot_threshold: "0.9", keyterm: "Injil" };
/** The longest one answer may be listened to. Streamed audio is paid for by the minute, silence included. */
export const LONGEST_LISTEN_MS = 3 * 60_000;
/** How long the page has to say who it is. */
const HELLO_MS = 10_000;
/** Audio kept while the speech model connects: ten seconds of it. */
const MOST_HELD = SAMPLE_RATE * 2 * 10;

/** The part of a WebSocket the relay uses, so that it can be tested without one. */
export interface Socket {
  binaryType: "blob" | "arraybuffer";
  send(data: string | ArrayBuffer): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: "message", handler: (event: { data: unknown }) => void): void;
  addEventListener(type: "close" | "error", handler: () => void): void;
}

export interface Hello {
  token: string;
  session_id: string;
}

export type Opened = { upstream: Socket; spent(bytes: number): Promise<void> } | { refused: { reason: string; error: string } };

/**
 * Relay one answer from the page to the speech model. `open` checks who is asking and whether he may
 * spend, and connects to the model; `spent` is told how much audio was passed on, once, at the end.
 * Call it before the page's socket is accepted: it asks for audio as ArrayBuffers, since a Worker
 * otherwise receives it as Blobs, whose length is not counted.
 */
export function relay(client: Socket, open: (hello: Hello) => Promise<Opened>, wait: (ms: number, then: () => void) => () => void = timer): void {
  client.binaryType = "arraybuffer";
  let upstream: Socket | null = null;
  let spent: ((bytes: number) => Promise<void>) | null = null;
  let hello = false, over = false, bytes = 0;
  const held: ArrayBuffer[] = [];
  let heldBytes = 0;
  const say = (message: object) => { try { client.send(JSON.stringify(message)); } catch { /* the page has gone */ } };

  const end = () => {
    if (over) return;
    over = true;
    cancelHello();
    cancelLongest();
    try { upstream?.close(1000); } catch { /* already closed */ }
    try { client.close(1000); } catch { /* already closed */ }
    if (spent && bytes) void spent(bytes);
  };
  const cancelHello = wait(HELLO_MS, () => { if (!hello) end(); });
  const cancelLongest = wait(LONGEST_LISTEN_MS, () => { say({ type: "quiet" }); end(); });

  const pass = (audio: ArrayBuffer) => {
    if (!upstream) {
      if (heldBytes + audio.byteLength <= MOST_HELD) { held.push(audio); heldBytes += audio.byteLength; }
      return;
    }
    bytes += audio.byteLength;
    try { upstream.send(audio); } catch { say({ type: "lost" }); end(); }
  };

  client.addEventListener("message", (event) => {
    if (over) return;
    if (typeof event.data !== "string") return pass(event.data as ArrayBuffer);
    if (hello) return;
    hello = true;
    let given: Partial<Hello> = {};
    try { given = JSON.parse(event.data) as Partial<Hello>; } catch { /* treated as no token */ }
    open({ token: String(given.token ?? ""), session_id: String(given.session_id ?? "") }).then(
      (opened) => {
        if ("refused" in opened) { say({ type: "refused", ...opened.refused }); return end(); }
        spent = opened.spent;
        if (over) { try { opened.upstream.close(1000); } catch { /* closed */ } return; }
        upstream = opened.upstream;
        upstream.addEventListener("message", (e) => heardFromModel(e.data));
        upstream.addEventListener("close", () => { if (!over) { say({ type: "lost" }); end(); } });
        upstream.addEventListener("error", () => { if (!over) { say({ type: "lost" }); end(); } });
        held.splice(0).forEach(pass);
      },
      (error: unknown) => {
        console.error(JSON.stringify({ event: "listen failed", error: error instanceof Error ? error.message.slice(0, 300) : String(error) }));
        say({ type: "lost" });
        end();
      },
    );
  });
  client.addEventListener("close", end);
  client.addEventListener("error", end);

  function heardFromModel(data: unknown) {
    if (over || typeof data !== "string") return;
    let m: { event?: string; transcript?: string } = {};
    try { m = JSON.parse(data); } catch { return; }
    if (m.event === "StartOfTurn") say({ type: "speech" });
    // A turn the model closes with no words in it (a cough, a noise) is not an answer: listen on.
    if (m.event === "EndOfTurn" && (m.transcript ?? "").trim()) {
      say({ type: "heard", text: m.transcript!.trim() });
      end();
    }
  }
}

function timer(ms: number, then: () => void): () => void {
  const t = setTimeout(then, ms);
  return () => clearTimeout(t);
}
