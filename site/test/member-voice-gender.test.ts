import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage, type SiteRequest } from "./page-harness";
import { SETUPS } from "./member-setups";

// Blueprint #537, T5: a woman in a practice conversation speaks in a woman's voice, and a man in a man's.

const VERSION = "0.10.1/92741c5";
const ON_DEVICE = { "voice-trial": "1", "voice-kept": VERSION, "voice-tried": VERSION };
const WOMAN = "Hadley", MAN = "Miles", COACH = "Preston";
const LINE = "Excuse me.";

type Ears = { onSpeechEnd(sound: Float32Array): void };

let pages: OpenedPage[] = [];
afterEach(async () => { for (const p of pages.splice(0)) await p.close(); });

/** A practice conversation, or with `training` a training session, in the new voice, with a stand-in that notes who
 *  says each sentence. `stored` is what the browser holds from before. */
async function practice(turns: (string | Response)[], { training = false, stored = {} as Record<string, string> } = {}) {
  const made: { text: string; voice: string }[] = [];
  const answers = [...turns];
  const program = { PhononTTS: { load: async () => ({
    sampleRate: 24000, dispose() {},
    synth: async () => new Float32Array(48000),
    async *stream(text: string, { voice }: { voice: string }) {
      made.push({ text, voice });
      yield new Float32Array(240);
    },
  }) } };
  let ears: Ears | null = null;
  const page = await openPage(
    (r: SiteRequest) => {
      if (r.path.startsWith("https://huggingface.co/")) return new Response("voice bytes");
      if (r.path === "/api/cards") return json({ groups: {} });
      if (r.path === "/api/status") return json({ allowance: true, sittings_left: { today: 2, month: 30 }, sittings_a_day: 2 });
      if (r.path.startsWith("/api/session")) return json({ group: "islam" });
      if (r.path === "/api/listen") return json({ text: "Why is that?", complete: true });
      if (r.path === "/api/turn") {
        const next = answers.shift() ?? "More.";
        return next instanceof Response ? next : json({ session_id: "practice-1", reply: next });
      }
      return json({});
    },
    {
      hash: training ? "#path/islam" : "#home",
      stored: { "invite-code": "invited", "home-side": "train", ...ON_DEVICE, ...stored },
      prepare: (window) => {
        const w = window as unknown as Record<string, any>;
        Object.defineProperty(window.navigator, "gpu", { value: { requestAdapter: async () => ({}) }, configurable: true });
        w.caches = { open: async () => ({ match: async () => ({}), put: async () => {} }), delete: async () => {} };
        w.importVoice = async () => program;
        const began = performance.now();
        w.AudioContext = class {
          state = "running";
          destination = {};
          audioWorklet = { addModule: async () => {} };
          get currentTime() { return (performance.now() - began) / 1000; }
          async resume() {}
          async close() {}
          createBuffer(_: number, length: number, rate: number) { const data = new Float32Array(length); return { duration: length / rate, getChannelData: () => data }; }
          createBufferSource() { return { connect() {}, disconnect() {}, start() {}, stop() {} }; }
        };
        w.TextDecoderStream = (globalThis as unknown as { TextDecoderStream: unknown }).TextDecoderStream;
        w.vad.MicVAD.new = async (opts: Ears) => { ears = opts; return { start() {}, pause() {}, destroy() {} }; };
      },
    },
  );
  pages.push(page);
  const wait = async () => { await new Promise((r) => setTimeout(r, 200)); await page.settle(); };
  /** His tap on Start or Continue. */
  const start = async () => { page.click('[data-act="start"]'); await wait(); };
  if (training) await start();
  else {
    const b = page.document.createElement("button");
    b.id = "try-practice";
    Object.assign(b.dataset, { act: "practice", group: "islam", topic: "any" });
    page.document.body.appendChild(b);
    page.click("#try-practice");
    await wait();
  }
  return {
    start,
    end: async () => { page.click("#end"); await wait(); },
    /** What a page loaded afresh would find in the browser. */
    stored: () => {
      const s = page.window.localStorage;
      return Object.fromEntries(Array.from({ length: s.length }, (_, i) => [s.key(i)!, s.getItem(s.key(i)!)!]));
    },
    resumed: () => page.requests.some((r) => r.path === "/api/turn" && (r.body as { resume?: boolean }).resume === true),
    /** The trainee says something, and the next reply is heard. */
    answer: async () => { ears!.onSpeechEnd(new Float32Array(16000)); await wait(); },
    voiceOf: (sentence: string) => made.filter((m) => m.text === sentence).map((m) => m.voice),
  };
}

const withLine = (setup: string, line = LINE) => `${setup}\n\n<member>${line}</member>`;

/** A reply streamed in pieces, a moment apart, so that the voice has said what came before the next arrives. */
function streamed(pieces: string[]) {
  const events = [...pieces.map((say) => ({ say })), { end: { status: 200, session_id: "practice-1", reply: pieces.join("") } }];
  const body = new ReadableStream({
    async start(out) {
      for (const e of events) {
        out.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(e)}\n\n`));
        await new Promise((r) => setTimeout(r, 30));
      }
      out.close();
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

describe("C28: the setup's first word for a man or a woman, from where its scene opens, gives the member's voice", () => {
  const womans = SETUPS.filter((s) => s.includes("Here's Amina."));
  const mens = SETUPS.filter((s) => !womans.includes(s));

  it("has the setups of the kept runs, one of them a woman's", () => {
    expect(SETUPS.length).toBeGreaterThanOrEqual(25);
    expect(womans).toHaveLength(1);
  });

  it.each(mens)("is a man's: %s", async (setup) => {
    const t = await practice([withLine(setup)]);
    expect(t.voiceOf(LINE)).toEqual([MAN]);
  });

  it("is a woman's for the woman's setup", async () => {
    const t = await practice([withLine(womans[0])]);
    expect(t.voiceOf(LINE)).toEqual([WOMAN]);
  });

  it("is hers too when coaching that says \"he\" comes before the setup", async () => {
    const t = await practice([withLine(`Yes, that's it. He said it was changed, and you asked him how he knows. ${womans[0]}`)]);
    expect(t.voiceOf(LINE)).toEqual([WOMAN]);
  });

  it("is set before the member's first word, when the setup and the line arrive apart", async () => {
    const t = await practice([streamed([`${womans[0]} `, `<member>${LINE}</member>`])]);
    expect(t.voiceOf(LINE)).toEqual([WOMAN]);
  });

  it.each([
    ["she", "You're at a bus stop, and she waits there."],
    ["her", "You’re at a bus stop, and her bag is beside you."],
    ["women", "You are at a stall where two women stand."],
    ["woman's", "You're at a woman's stall."],
  ])("reads \"%s\" as a woman", async (_, scene) => {
    const t = await practice([withLine(`${scene} Here's Amina.`)]);
    expect(t.voiceOf(LINE)).toEqual([WOMAN]);
  });

  it.each([
    ["no sentence that starts with You're", "A woman is waiting, and she sees you. Here's Amina."],
    ["no word for a man or a woman", "You're at a bus stop. Here's Amina."],
  ])("is a man's with %s", async (_, setup) => {
    const t = await practice([withLine(setup)]);
    expect(t.voiceOf(LINE)).toEqual([MAN]);
  });

  it("holds until the next setup, and the coach keeps his own", async () => {
    const t = await practice([
      withLine(womans[0]),
      "He would say so. <member>Who told you that?</member>",
      withLine("Next round. You're at a bus stop, and a man waits there. Here's Yusuf.", "Good morning."),
    ]);
    await t.answer();
    expect(t.voiceOf("He would say so.")).toEqual([COACH]);
    expect(t.voiceOf("Who told you that?")).toEqual([WOMAN]);
    await t.answer();
    expect(t.voiceOf("Good morning.")).toEqual([MAN]);
  });
});

describe("C28: a conversation picked up keeps the member's voice until the next setup", () => {
  const woman = "You're at a bus stop, and a woman waits there. Here's Amina.";
  const AGAIN = "Who told you that?";
  const more = `<member>${AGAIN}</member>`;
  const ways = [
    ["sent whole", (reply: string): string | Response => reply],
    ["streamed", (reply: string): string | Response => streamed([reply])],
  ] as const;

  it.each(ways)("by Continue after End, the setup %s", async (_, send) => {
    const t = await practice([send(withLine(woman)), more], { training: true });
    await t.end();
    await t.start();
    expect(t.resumed()).toBe(true);
    expect(t.voiceOf(AGAIN)).toEqual([WOMAN]);
  });

  it.each(ways)("on a page loaded afresh, the setup %s", async (_, send) => {
    const first = await practice([send(withLine(woman))], { training: true });
    const t = await practice([more], { training: true, stored: first.stored() });
    expect(t.resumed()).toBe(true);
    expect(t.voiceOf(AGAIN)).toEqual([WOMAN]);
  });

  it("until the next setup, which is kept in its place", async () => {
    const first = await practice([withLine(woman)], { training: true });
    const second = await practice([withLine("Next round. You're at a stall, and a man waits there. Here's Yusuf.")], { training: true, stored: first.stored() });
    const t = await practice([more], { training: true, stored: second.stored() });
    expect(t.voiceOf(AGAIN)).toEqual([MAN]);
  });
});
