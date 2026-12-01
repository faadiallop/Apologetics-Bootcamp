// Streamed hearing, the other way the site can hear the trainee (HEARING = "flux" in wrangler.jsonc).
// The page streams his voice here as he speaks, and the Worker passes it on to a speech model made for
// conversation (Deepgram Flux, on Workers AI), which writes his words down as he says them and says when
// he has finished. So when he stops, his words are already written: there is no piece left to hear, and
// no separate guess at whether he has finished. One socket is one answer. Brought back from #97, which
// was set aside for cost when Whisper (listen.ts) came in; kept beside it here so the two can be timed.
//
// The page sends, in order: one text message, {"token", "session_id"}, as soon as the socket opens,
// which may be before the coach has finished speaking; then, once the coach listens, his voice as binary
// messages of raw 16-bit little-endian PCM at 16 kHz, mono. The Worker sends back JSON:
//   {"type": "speech"}                      he has begun to speak
//   {"type": "heard", "text"}               he has finished; the socket then closes
//   {"type": "refused", "reason", "error"}  not let listen (signed out, paused, a limit reached)
//   {"type": "quiet"}                       listened as long as one answer may take; the page waits for a tap
//   {"type": "lost"}                        the speech model failed

export const STREAM_MODEL = "@cf/deepgram/flux";
export const STREAM_RATE = 16_000;
/**
 * How the speech model hears (https://developers.cloudflare.com/workers-ai/models/flux/, read Dec 1,
 * 2026). At its default end-of-turn confidence (0.7) it closed a turn at a one-second pause
 * mid-sentence in the owner's test of #97; 0.9, its highest, waits for him to finish. When it is never
 * that sure, it ends the turn this long after his last word: 2 seconds, the longest the Whisper path
 * waits, not the model's own 5. "Injil" was heard as "angel" without the hint; the model takes key terms.
 */
export const STREAM_HEARING = { eot_threshold: "0.9", eot_timeout_ms: "2000", keyterm: "Injil" };
/** The longest one answer may be listened to. Streamed audio is paid for by the minute, silence included. */
export const LONGEST_STREAM_MS = 3 * 60_000;
/** How long the page has to say who it is. */
const HELLO_MS = 10_000;
/** Audio kept while the speech model connects: ten seconds of it. */
const MOST_HELD = STREAM_RATE * 2 * 10;
/**
 * The page may open its socket while the coach is still speaking, so that the model is connected when
 * the trainee begins. Until his voice comes, the model hears nothing, and about 5 seconds after the
 * last audio Workers AI sends the model a "KeepAlive" that Flux does not know, and Flux closes (tried Dec 1, 2026: three of three closed 4.8 to 5.0 s after the last audio).
 * So while no voice has come yet, the relay sends 80 ms of silence after every 3 quiet seconds. It is
 * counted, as all audio is: under 3% of the wait, a few thousandths of a cent.
 */
const KEEP_MS = 3_000;
/** How long an opened socket waits for his voice, kept alive, before it is let go. */
const WAITS_MS = 30_000;
const SILENCE = STREAM_RATE * 2 * 0.08;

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

/** What the relay was told when it reported a heard answer, for the turn's log. Never his words. */
export interface Ending {
  bytes: number;
  /** Milliseconds from the model's last word to its end-of-turn verdict, by the model's own clock. */
  decidedMs: number | null;
}

export type Opened =
  | { upstream: Socket; spent(ending: Ending): Promise<void> }
  | { refused: { reason: string; error: string } };

/**
 * Relay one answer from the page to the speech model. `open` checks who is asking and whether he may
 * spend, and connects to the model; `spent` is told how much audio was passed on, once, at the end.
 * Call it before the page's socket is accepted: it asks for audio as ArrayBuffers, since a Worker
 * otherwise receives it as Blobs, whose length is not counted.
 */
export function relay(client: Socket, open: (hello: Hello) => Promise<Opened>, wait: (ms: number, then: () => void) => () => void = timer): void {
  client.binaryType = "arraybuffer";
  let upstream: Socket | null = null;
  let spent: ((ending: Ending) => Promise<void>) | null = null;
  let hello = false, over = false, voiced = false, bytes = 0;
  let decidedMs: number | null = null;
  const held: ArrayBuffer[] = [];
  let heldBytes = 0;
  const say = (message: object) => { try { client.send(JSON.stringify(message)); } catch { /* the page has gone */ } };

  const end = () => {
    if (over) return;
    over = true;
    cancelHello();
    cancelLongest();
    cancelKeep();
    cancelWaits();
    try { upstream?.close(1000); } catch { /* already closed */ }
    try { client.close(1000); } catch { /* already closed */ }
    if (spent && bytes) void spent({ bytes, decidedMs });
  };
  const cancelHello = wait(HELLO_MS, () => { if (!hello) end(); });
  const cancelLongest = wait(LONGEST_STREAM_MS, () => { say({ type: "quiet" }); end(); });
  let cancelKeep = () => {};
  let cancelWaits = () => {};
  // Before his voice comes, a quiet model is kept connected (see KEEP_MS); once it comes, the page
  // sends audio without a break, and nothing more is needed.
  const keep = () => {
    cancelKeep();
    if (!voiced) cancelKeep = wait(KEEP_MS, () => { if (!over && !voiced) pass(new ArrayBuffer(SILENCE)); });
  };

  const pass = (audio: ArrayBuffer) => {
    if (!upstream) {
      if (heldBytes + audio.byteLength <= MOST_HELD) { held.push(audio); heldBytes += audio.byteLength; }
      return;
    }
    bytes += audio.byteLength;
    try { upstream.send(audio); } catch { say({ type: "lost" }); end(); }
    keep();
  };

  client.addEventListener("message", (event) => {
    if (over) return;
    if (typeof event.data !== "string") {
      if (!voiced) { voiced = true; cancelKeep(); cancelWaits(); }
      return pass(event.data as ArrayBuffer);
    }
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
        if (!voiced) {
          keep();
          cancelWaits = wait(WAITS_MS, () => { if (!voiced) end(); });
        }
      },
      (error: unknown) => {
        console.error(JSON.stringify({ event: "stream failed", error: error instanceof Error ? error.message.slice(0, 300) : String(error) }));
        say({ type: "lost" });
        end();
      },
    );
  });
  client.addEventListener("close", end);
  client.addEventListener("error", end);

  function heardFromModel(data: unknown) {
    if (over || typeof data !== "string") return;
    let m: { event?: string; transcript?: string; audio_window_end?: number; words?: { end?: number }[] } = {};
    try { m = JSON.parse(data); } catch { return; }
    if (m.event === "StartOfTurn") say({ type: "speech" });
    // A turn the model closes with no words in it (a cough, a noise) is not an answer: listen on.
    if (m.event === "EndOfTurn" && (m.transcript ?? "").trim()) {
      const lastWord = m.words?.length ? m.words[m.words.length - 1].end : undefined;
      if (typeof lastWord === "number" && typeof m.audio_window_end === "number")
        decidedMs = Math.max(0, Math.round((m.audio_window_end - lastWord) * 1000));
      say({ type: "heard", text: m.transcript!.trim() });
      end();
    }
  }
}

function timer(ms: number, then: () => void): () => void {
  const t = setTimeout(then, ms);
  return () => clearTimeout(t);
}
