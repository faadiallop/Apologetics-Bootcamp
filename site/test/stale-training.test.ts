import { afterEach, describe, expect, it } from "vitest";
import { held, json, openPage, type OpenedPage } from "./page-harness";

let page: OpenedPage;
afterEach(() => page?.close());

type Held = ReturnType<typeof held>;

async function open(groups: () => object = () => ({})) {
  const turns: Held[] = [];
  page = await openPage(
    (request) => {
      if (request.path === "/api/cards") return json({ groups: groups() });
      if (request.path === "/api/status") return json({});
      const turn = held();
      turns.push(turn);
      return turn.response;
    },
    { hash: "#path/islam", stored: { "invite-code": "invited", "home-side": "train" } },
  );
  const window = page.window as unknown as { TextDecoderStream: unknown };
  window.TextDecoderStream = (globalThis as unknown as { TextDecoderStream: unknown }).TextDecoderStream;
  return turns;
}
const tap = async (selector: string) => { page.click(selector); await page.settle(); };
const START = '[data-act="start"]';
type Speech = { speak(u: { onend?: () => void }): void; cancel(): void };
const speech = () => (page.window as unknown as { speechSynthesis: Speech }).speechSynthesis;

function streams(turn: Held) {
  let sent!: ReadableStreamDefaultController<Uint8Array>;
  turn.answer(new Response(new ReadableStream<Uint8Array>({ start: (c) => { sent = c; } }), { headers: { "content-type": "text/event-stream" } }));
  return async (event: object) => { sent.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`)); await page.settle(); };
}

describe("a training that is no longer the current one", () => {
  it("C1: stops once a second training begins: no further request to the site, no change on the screen", async () => {
    const turns: ReturnType<typeof held>[] = [];
    page = await openPage(
      (request) => {
        if (request.path === "/api/cards") return json({ groups: {} });
        if (request.path === "/api/status") return json({});
        const turn = held();
        turns.push(turn);
        return turn.response;
      },
      { hash: "#path/islam", stored: { "invite-code": "invited" } },
    );

    page.click('[data-act="start"]');
    await page.settle();
    expect(turns).toHaveLength(1);
    page.click('[data-act="start"]');
    await page.settle();
    expect(turns).toHaveLength(2);

    const requestsBefore = page.requests.length;
    const screenBefore = page.document.body.innerHTML;
    turns[0].answer(json({ session_id: "first", reply: "Words from the first training." }));
    await page.settle();

    expect(page.requests).toHaveLength(requestsBefore);
    expect(page.document.body.innerHTML).toBe(screenBefore);
  });

  it("says nothing of a reply that begins to come once he has ended it", async () => {
    const turns = await open();
    await tap(START);
    await tap("#end");
    const spoken = [...page.spoken];
    const send = streams(turns[0]);
    await send({ say: "Words from the ended training. " });
    await send({ end: { status: 200, session_id: "first", reply: "Words from the ended training." } });
    expect(page.spoken).toEqual(spoken);
  });

  it("leaves the next one's words and screen alone when its reply begins to come over them", async () => {
    const turns = await open();
    await tap(START);
    await tap("#end");
    await tap(START);
    await streams(turns[1])({ say: "Words from the second training. More of them. " });
    const live = () => page.document.getElementById("live")!.innerHTML;
    const [spoken, screen] = [[...page.spoken], live()];
    expect(spoken).toContain("Words from the second training.");
    let cutOff = 0;
    speech().cancel = () => { cutOff++; };
    await streams(turns[0])({ say: "Words from the first training. " });
    expect(page.spoken).toEqual(spoken);
    expect(live()).toBe(screen);
    expect(cutOff).toBe(0);
  });

  it("does not give the next one its member's name", async () => {
    const turns = await open();
    speech().speak = (u) => { setTimeout(() => u.onend?.(), 0); };
    await tap(START);
    await tap("#end");
    await tap(START);
    await streams(turns[0])({ say: "Here's Idris. <member>Peace. " });
    await streams(turns[1])({ say: "Here's Bilal. <member>Peace. " });
    expect(page.document.getElementById("live-head")!.textContent).toBe("Bilal is speaking");
  });

  it("shows none of its coaching over the next one", async () => {
    const turns = await open();
    await tap(START);
    const send = streams(turns[0]);
    await send({ say: "Go in peace. " });
    await tap("#end");
    await tap(START);
    await send({ end: { status: 200, session_id: "first", reply: "Go in peace.", practice_end: { worked: "You asked.", try_saying: "Which Injil?", next: null } } });
    expect((page.document.querySelector("#live .stage-area") as unknown as { hidden: boolean }).hidden).toBe(false);
    expect(page.document.getElementById("live")!.textContent).not.toContain("Which Injil?");
  });

  it("is kept as its own group's conversation when its reply comes after another group's training has ended too", async () => {
    const turns = await open();
    await tap(START);
    await tap("#end");
    page.window.location.hash = "#path/atheism";
    await page.settle();
    await tap(`${START}[data-group="atheism"]`);
    await tap("#end");
    await streams(turns[0])({ end: { status: 200, session_id: "first", reply: "Well done." } });
    const kept = JSON.parse(page.window.localStorage.getItem("sessions") ?? "{}");
    expect(kept.islam?.id).toBe("first");
    expect(kept.atheism).toBeUndefined();
  });

  it("shows the progress its late reply saved", async () => {
    let saved = false;
    const turns = await open(() => (saved ? { islam: { saved_at: 1, last_turn_at: 1, fields: { stage: "method" } } } : {}));
    await tap(START);
    await tap("#end");
    const progress = () => page.document.querySelector('#groups [data-group="islam"] .stages')?.getAttribute("aria-label");
    expect(progress()).toBeUndefined();
    saved = true;
    turns[0].answer(json({ session_id: "first", reply: "Well done.", card_saved: true }));
    await page.settle();
    expect(progress()).toBe("Stage 3 of 5");
  });
});
