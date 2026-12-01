// Streamed hearing, the other way the site can hear the trainee (HEARING = "flux" in wrangler.jsonc).
// The page streams his voice here as he speaks, and the Worker passes it on to a speech model made for
// conversation (Deepgram Flux, on Workers AI), which writes his words down as he says them and says when
// he has finished. So when he stops, his words are already written: there is no piece left to hear, and
// no separate guess at whether he has finished. One socket is one answer. Brought back from #97, which
// was set aside for cost when Whisper (listen.ts) came in; kept beside it here so the two can be timed.
//
// The page sends, in order: one text message, {"token", "session_id"}, then his voice as binary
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

/** How the model heard one answer, by its own clock, for the turn's log. Never his words. */
export interface Timing {
  /** Milliseconds from his last word to the model's end-of-turn verdict. */
  decidedMs: number | null;
  /** The longest quiet between two of his words, in milliseconds: the pause he came back from. */
  pauseMs: number | null;
  /** What ended his turn, as the model says: "timeout" when STREAM_HEARING's eot_timeout_ms did. */
  endedBy: string | null;
  /** How many words he said. */
  words: number;
}

/** What the relay was told when it reported a heard answer: how much audio, and how it was heard. */
export interface Ending extends Timing {
  bytes: number;
}

interface TurnInfo {
  event?: string;
  transcript?: string;
  audio_window_end?: number;
  trigger?: unknown;
  words?: { start?: number; end?: number }[];
}

/**
 * Read how the model heard an answer from its EndOfTurn message. Kept so that the time it waits for
 * him (eot_timeout_ms) can be set from how long trainees actually pause mid-answer and come back.
 */
export function timingOf(m: TurnInfo): Timing {
  const words = m.words ?? [];
  const ms = (seconds: number) => Math.max(0, Math.round(seconds * 1000));
  const lastWord = words.length ? words[words.length - 1].end : undefined;
  let pauseMs: number | null = null;
  for (let i = 1; i < words.length; i++) {
    const [before, after] = [words[i - 1].end, words[i].start];
    if (typeof before === "number" && typeof after === "number") pauseMs = Math.max(pauseMs ?? 0, ms(after - before));
  }
  return {
    decidedMs: typeof lastWord === "number" && typeof m.audio_window_end === "number" ? ms(m.audio_window_end - lastWord) : null,
    pauseMs,
    endedBy: typeof m.trigger === "string" && /^[a-z_]{1,24}$/.test(m.trigger) ? m.trigger : null,
    words: words.length,
  };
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
  let hello = false, over = false, bytes = 0;
  let timing: Timing = { decidedMs: null, pauseMs: null, endedBy: null, words: 0 };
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
    if (spent && bytes) void spent({ bytes, ...timing });
  };
  const cancelHello = wait(HELLO_MS, () => { if (!hello) end(); });
  const cancelLongest = wait(LONGEST_STREAM_MS, () => { say({ type: "quiet" }); end(); });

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
    let m: TurnInfo = {};
    try { m = JSON.parse(data); } catch { return; }
    if (m.event === "StartOfTurn") say({ type: "speech" });
    // A turn the model closes with no words in it (a cough, a noise) is not an answer: listen on.
    if (m.event === "EndOfTurn" && (m.transcript ?? "").trim()) {
      timing = timingOf(m);
      say({ type: "heard", text: m.transcript!.trim() });
      end();
    }
  }
}

function timer(ms: number, then: () => void): () => void {
  const t = setTimeout(then, ms);
  return () => clearTimeout(t);
}
