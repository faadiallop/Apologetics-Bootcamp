import type { HTMLElement } from "happy-dom";
import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage, type SiteRequest } from "./page-harness";

type Utterance = { text: string; onend?: () => void };
type Ears = { onSpeechEnd(sound: Float32Array): void };

const OPENING = "I want to train to talk with Muslims. I'm training by voice.";
const FIRST_REPLY = "Welcome to training.";
const SECOND_REPLY = "The second reply begins. It ends here.";
const TRAINEE = "Why is that so?";

let page: OpenedPage;
afterEach(() => page?.close());

function streamedReply() {
  let push!: (chunk: string) => void;
  let close!: () => void;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const bytes = new TextEncoder();
      push = (chunk) => controller.enqueue(bytes.encode(chunk));
      close = () => controller.close();
    },
  });
  const event = (data: object) => push(`data: ${JSON.stringify(data)}\n\n`);
  return {
    response: new Response(body, { headers: { "content-type": "text/event-stream" } }),
    say: (words: string) => event({ say: words }),
    end: (reply: string) => { event({ end: { status: 200, session_id: "s1", reply } }); close(); },
  };
}

const HEARD = () => json({ text: TRAINEE, complete: true });

async function openTraining(secondTurn: () => Response, listens: (() => Response)[] = []) {
  const turns: SiteRequest[] = [];
  page = await openPage(
    (request) => {
      if (request.path === "/api/cards") return json({ groups: {} });
      if (request.path === "/api/status") return json({});
      if (request.path === "/api/listen") return (listens.shift() ?? HEARD)();
      turns.push(request);
      return turns.length === 1 ? json({ session_id: "s1", reply: FIRST_REPLY }) : secondTurn();
    },
    { hash: "#path/islam", stored: { "invite-code": "invited" } },
  );
  const window = page.window as unknown as {
    speechSynthesis: { speak(u: Utterance): void };
    vad: { MicVAD: { new: (opts: Ears) => Promise<object> } };
    TextDecoderStream: unknown;
  };
  window.TextDecoderStream = (globalThis as unknown as { TextDecoderStream: unknown }).TextDecoderStream;
  let ears: Ears | null = null;
  window.vad.MicVAD.new = async (opts) => { ears = opts; return { start() {}, pause() {}, destroy() {} }; };

  const voiced: Utterance[] = [];
  let voiceRuns = true;
  const speak = window.speechSynthesis.speak;
  window.speechSynthesis.speak = (u) => {
    speak(u);
    voiced.push(u);
    if (voiceRuns) setTimeout(() => u.onend?.(), 0);
  };
  const centre = () => page.document.getElementById("centre") as HTMLElement;

  return {
    turns,
    centre,
    holdVoice: () => (voiceRuns = false),
    releaseVoice: () => { voiceRuns = true; voiced.at(-1)?.onend?.(); },
    speaks: async () => { ears!.onSpeechEnd(new Float32Array(16000)); await page.settle(); },
    turnTexts: () => turns.map((t) => (t.body as { text: unknown }).text),
  };
}

describe("pressing Again", () => {
  it("C1: while the coach is speaking, says his last reply again once it is whole, and asks the site nothing for it", async () => {
    const second = streamedReply();
    const t = await openTraining(() => second.response);
    page.click('[data-act="start"]');
    await page.settle();
    await t.speaks();
    expect(t.turnTexts()).toEqual([OPENING, TRAINEE]);

    t.holdVoice();
    second.say("The second reply begins. ");
    await page.settle();
    expect(t.centre().textContent).toBe("Again");
    expect(t.centre().getAttribute("aria-disabled")).toBe("false");

    const requestsBefore = page.requests.length;
    const spokenBefore = page.spoken.length;
    page.click("#centre");
    await page.settle();
    expect(page.spoken.slice(spokenBefore)).toEqual([]);

    t.releaseVoice();
    second.say("It ends here.");
    second.end(SECOND_REPLY);
    await page.settle();

    expect(page.spoken.slice(spokenBefore)).toEqual(["The second reply begins.", "It ends here."]);
    expect(page.requests).toHaveLength(requestsBefore);
  });

  it("while the coach says that the hearing failed, says his last reply again then, and not after the next one", async () => {
    const t = await openTraining(() => json({ session_id: "s1", reply: SECOND_REPLY }), [() => json({ reason: "unheard" }, 502)]);
    page.click('[data-act="start"]');
    await page.settle();
    t.holdVoice();
    await t.speaks();
    expect(page.spoken.at(-1)).toBe("The site's hearing failed, so I missed that.");
    expect(t.centre().textContent).toBe("Again");

    const spokenBefore = page.spoken.length;
    page.click("#centre");
    await page.settle();
    expect(page.spoken.slice(spokenBefore)).toEqual([FIRST_REPLY]);
    t.releaseVoice();
    await page.settle();
    await t.speaks();
    expect(page.spoken.slice(spokenBefore)).toEqual([FIRST_REPLY, "The second reply begins.", "It ends here."]);
  });

  it("while the coach says that the hearing failed, lets him call a time out over what is said again", async () => {
    const member = () => json({ session_id: "s1", reply: "<member>Peace be with you.</member>" });
    const t = await openTraining(member, [HEARD, () => json({ reason: "unheard" }, 502)]);
    page.click('[data-act="start"]');
    await page.settle();
    await t.speaks();
    t.holdVoice();
    await t.speaks();
    page.click("#centre");
    await page.settle();
    expect(page.spoken.at(-1)).toBe("Peace be with you.");
    expect(t.centre().textContent).toBe("Time out");
    page.click("#centre");
    await page.settle();
    expect(t.turnTexts()).toEqual([OPENING, TRAINEE, "Time out."]);
  });

  it("C2: after the coach has finished, says his last reply again and asks the site nothing for it", async () => {
    const t = await openTraining(() => json({ session_id: "s1", reply: SECOND_REPLY }));
    t.holdVoice();
    page.click('[data-act="start"]');
    await page.settle();
    t.centre().focus();
    t.releaseVoice();
    await page.settle();
    expect(t.centre().hidden).toBe(false);

    const requestsBefore = page.requests.length;
    const spokenBefore = page.spoken.length;
    page.click("#centre");
    await page.settle();

    expect(page.spoken.slice(spokenBefore)).toEqual([FIRST_REPLY]);
    expect(page.requests).toHaveLength(requestsBefore);
    await t.speaks();
    expect(t.turnTexts()).toEqual([OPENING, TRAINEE]);
  });

  it("C2: with the microphone off after the coach has finished, says his last reply again and asks the site nothing for it", async () => {
    const t = await openTraining(() => json({ session_id: "s1", reply: SECOND_REPLY }));
    t.holdVoice();
    page.click('[data-act="start"]');
    await page.settle();
    t.centre().focus();
    t.releaseVoice();
    await page.settle();
    page.click("#mute");
    await page.settle();
    expect(page.document.getElementById("live")?.getAttribute("data-state")).toBe("muted-no-round");

    const requestsBefore = page.requests.length;
    const spokenBefore = page.spoken.length;
    page.click("#centre");
    await page.settle();

    expect(page.spoken.slice(spokenBefore)).toEqual([FIRST_REPLY]);
    expect(page.requests).toHaveLength(requestsBefore);
    page.click("#mute");
    await page.settle();
    await t.speaks();
    expect(t.turnTexts()).toEqual([OPENING, TRAINEE]);
  });
});
