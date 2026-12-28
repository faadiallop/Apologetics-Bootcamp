export const STREAM_MODEL = "@cf/deepgram/flux";
export const STREAM_RATE = 16_000;
export const END_OF_TURN_CONFIDENCE = 0.9;
export const END_OF_TURN_TIMEOUT_MS = 2000;
export const KEY_TERMS: readonly string[] = [
  "Injil", "Tawrat", "Zabur", "Qur'an", "surah", "hadith", "Tawhid", "shirk", "Isa", "Allah", "Muhammad",
  "tafsir", "Ibn Kathir", "Ibn Abbas", "Bukhari", "muhaymin",
  "wudu", "deen", "Shaytan", "Maryam", "People of the Book", "Codex Sinaiticus",
  "Jehovah's Witnesses", "Watchtower", "New World Translation", "Kingdom Hall", "Michael the archangel",
  "Tanakh", "Torah", "Mashiach", "Yeshua", "Isaiah 53", "Septuagint", "Ezekiel", "forbidden chapter",
  "icon", "veneration", "Theotokos", "Nicaea", "iconoclast",
  "John 1:1", "Colossians 1:16", "Deuteronomy 18:18",
];
export const LONGEST_STREAM_MS = 3 * 60_000;
const HELLO_MS = 10_000;
// How long he may go on speaking past the limit before the stream is cut.
const FINISH_MS = 30_000;
// Flux ends a turn once it is given END_OF_TURN_TIMEOUT_MS of silence. Its own ForceEndTurn message would leave out
// sound not yet written down, and Cloudflare's pages do not say it is passed on (both read Dec 23, 2026).
const FINISH_SILENCE_MS = END_OF_TURN_TIMEOUT_MS + 400;
const WORDS_SETTLED_MS = 2000;
// A short answer has waited several seconds after a slow connection to the model (timed Dec 1, 2026).
const CATCH_UP_MS = 5000;
const FRAME_MS = 80;
const MOST_HELD = STREAM_RATE * 2 * 10;
// Workers AI error 4006: the account's free neurons for the day are spent.
export const usedUpToday = (said: string) => /\b4006\b|daily free allocation/.test(said);
export const HEARING_DAY = { reason: "hearing-day", error: "The site has used today's free hearing." };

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

export interface Ending {
  bytes: number;
  decidedMs: number | null;
  /** Of an answer the model ended by itself: what an earlier start of the coach would have saved and wasted. */
  sooner?: Sooner;
}

export type Opened =
  | { upstream: Socket; spent(ending: Ending): Promise<void> }
  | { refused: { reason: string; error: string } };

// How much sooner the coach could be started than he is, and how often a start would be wasted because the trainee went
// on (blueprint #553, D6). The coach is asked once the hearing is sure that the trainee has finished. Each answer that
// the hearing ends is followed at lower levels of sureness, from the model's own messages. It is followed in this file,
// which a browser round loads in plain Node (rounds/listening.mjs), where an import without its ending is not found.

export const LEVELS = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8] as const;
/** Each start is a reply asked for, so a long answer with many pauses is given no more than these. */
const MOST_STARTS = 3;
/** For each level in turn: the milliseconds a start would have saved, and the starts that would have been wasted. */
export type Sooner = [savedMs: number, wasted: number][];

export interface Message {
  transcript?: unknown;
  end_of_turn_confidence?: unknown;
  audio_window_end?: unknown;
}

// Words are the same where their letters, accents and digits are: capitals, marks and spaces make no new words.
const same = (words: string) => words.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** Follows one answer. `hear` takes each of the model's messages; `ended` is asked once, after the one that ends the
 *  answer, and gives null where there is nothing to keep. */
export function follow() {
  let words = "", sureSaid = false, at: number | null = null;
  const levels = LEVELS.map((level) => ({ level, starts: 0, wasted: 0, standing: null as number | null }));
  return {
    hear(m: Message): void {
      at = typeof m.audio_window_end === "number" ? m.audio_window_end : null;
      const sure = typeof m.end_of_turn_confidence === "number" ? m.end_of_turn_confidence : null;
      if (sure !== null) sureSaid = true;
      if (typeof m.transcript === "string" && same(m.transcript) !== words) {
        words = same(m.transcript);
        for (const l of levels) if (l.standing !== null) { l.wasted++; l.standing = null; }
      }
      if (!words || sure === null || at === null) return;
      for (const l of levels)
        if (sure >= l.level && l.standing === null && l.starts < MOST_STARTS) { l.starts++; l.standing = at; }
    },
    ended(): Sooner | null {
      const end = at;
      if (!sureSaid || end === null) return null;
      return levels.map((l) => [l.standing === null ? 0 : Math.round((end - l.standing) * 1000), l.wasted]);
    },
  };
}

export function relay(client: Socket, open: (hello: Hello) => Promise<Opened>, wait: (ms: number, then: () => void) => () => void = timer): void {
  // A Worker receives audio as Blobs, whose length is not counted, unless the socket asks for ArrayBuffers.
  client.binaryType = "arraybuffer";
  let upstream: Socket | null = null;
  let spent: ((ending: Ending) => Promise<void>) | null = null;
  let hello = false, over = false, bytes = 0;
  let decidedMs: number | null = null;
  let inTurn = false, atLimit = false, asked = false, finishing = false, catchingUp = true;
  let words = "";
  let sooner: Sooner | null = null;
  const followed = follow();
  const held: ArrayBuffer[] = [];
  let heldBytes = 0;
  const say = (message: object) => { try { client.send(JSON.stringify(message)); } catch {} };

  const end = () => {
    if (over) return;
    over = true;
    cancelHello();
    cancelLongest();
    cancelFinish();
    cancelSettle();
    cancelCatchUp();
    try { upstream?.close(1000); } catch {}
    try { client.close(1000); } catch {}
    if (spent && bytes) void spent({ bytes, decidedMs, ...(sooner && { sooner }) });
  };
  const cancelHello = wait(HELLO_MS, () => { if (!hello) end(); });
  let cancelFinish = () => {};
  const stopAtLimit = () => {
    if (!inTurn) { say({ type: "quiet" }); return end(); }
    atLimit = true;
    cancelFinish = wait(FINISH_MS, () => { say({ type: "quiet" }); end(); });
  };
  let cancelLongest = wait(LONGEST_STREAM_MS, stopAtLimit);

  let cancelSettle = () => {}, cancelCatchUp = () => {};
  const sendWords = () => { say(words ? { type: "heard", text: words, ...(decidedMs !== null && { ended_ms_ago: decidedMs }) } : { type: "quiet" }); end(); };
  const settle = () => { cancelSettle(); cancelSettle = wait(!words && catchingUp ? CATCH_UP_MS : WORDS_SETTLED_MS, sendWords); };
  const finishTurn = () => {
    cancelLongest();
    cancelFinish();
    for (let ms = 0; ms < FINISH_SILENCE_MS && !over; ms += FRAME_MS) pass(new ArrayBuffer((STREAM_RATE * 2 * FRAME_MS) / 1000));
    if (!over) settle();
  };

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
    if (hello) {
      let said: { type?: string } = {};
      try { said = JSON.parse(event.data); } catch {}
      // The page says when it first asks him to speak: the limit is counted from then.
      if (said.type === "asked" && !asked && !atLimit) { asked = true; cancelLongest(); cancelLongest = wait(LONGEST_STREAM_MS, stopAtLimit); }
      if (said.type === "finish" && !finishing) { finishing = true; if (upstream) finishTurn(); }
      return;
    }
    hello = true;
    let given: Partial<Hello> = {};
    try { given = JSON.parse(event.data) as Partial<Hello>; } catch {}
    open({ token: String(given.token ?? ""), session_id: String(given.session_id ?? "") }).then(
      (opened) => {
        if ("refused" in opened) { say({ type: "refused", ...opened.refused }); return end(); }
        spent = opened.spent;
        if (over) { try { opened.upstream.close(1000); } catch {} return; }
        upstream = opened.upstream;
        upstream.addEventListener("message", (e) => heardFromModel(e.data));
        upstream.addEventListener("close", () => { if (!over) { say({ type: "lost" }); end(); } });
        upstream.addEventListener("error", () => { if (!over) { say({ type: "lost" }); end(); } });
        cancelCatchUp = wait(CATCH_UP_MS, () => { catchingUp = false; });
        held.splice(0).forEach(pass);
        if (finishing) finishTurn();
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
    let m: { event?: string; transcript?: string; audio_window_end?: number; end_of_turn_confidence?: number; words?: { end?: number }[] } = {};
    try { m = JSON.parse(data); } catch { return; }
    followed.hear(m);
    if (m.event === "StartOfTurn") inTurn = true;
    if (m.event === "EndOfTurn") inTurn = false;
    if (m.event === "EndOfTurn" && atLimit && !(m.transcript ?? "").trim()) { say({ type: "quiet" }); return end(); }
    if (m.event === "StartOfTurn") say({ type: "speech" });
    if (typeof m.transcript === "string" && m.transcript.trim() !== words) {
      words = m.transcript.trim();
      if (finishing) settle();
    }
    if (m.event === "EndOfTurn" && words) {
      const lastWord = m.words?.length ? m.words[m.words.length - 1].end : undefined;
      if (!finishing && typeof lastWord === "number" && typeof m.audio_window_end === "number")
        decidedMs = Math.max(0, Math.round((m.audio_window_end - lastWord) * 1000));
      // One he ended with Mute is not one the model ended by itself.
      if (!finishing) sooner = followed.ended();
      sendWords();
    }
  }
}

function timer(ms: number, then: () => void): () => void {
  const t = setTimeout(then, ms);
  return () => clearTimeout(t);
}
