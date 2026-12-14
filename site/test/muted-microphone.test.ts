import { afterEach, describe, expect, it } from "vitest";
import { held, json, openPage, type OpenedPage } from "./page-harness";

let page: OpenedPage;
afterEach(() => page?.close());

const MEMBER_SPEAKS = { session_id: "s1", reply: "Here's Ahmed. <member>Peace be with you, friend.</member>" };

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  readyState = FakeSocket.CONNECTING;
  binaryType = "";
  onopen: unknown = null;
  onmessage: unknown = null;
  onclose: unknown = null;
  send() {}
  close() { this.readyState = 3; }
}

async function trainingInARound(hearing: "whisper" | "flux", speech: "instant" | "member held" = "instant") {
  const turns: ReturnType<typeof held>[] = [];
  page = await openPage(
    (request) => {
      if (request.path === "/api/cards") return json({ groups: {} });
      if (request.path === "/api/status") return json(hearing === "flux" ? { hearing: "flux" } : {});
      if (request.path === "/api/turn") {
        const turn = held();
        turns.push(turn);
        return turn.response;
      }
      return json({});
    },
    { hash: "#path/islam", stored: { "invite-code": "invited" } },
  );
  const window = page.window as unknown as Record<string, any>;
  const voice = window.speechSynthesis;
  window.speechSynthesis = {
    ...voice,
    speak(u: { text: string; onstart?: () => void; onend?: () => void }) {
      voice.speak(u);
      setTimeout(() => { u.onstart?.(); if (speech === "instant" || !u.text.includes("Peace be with you")) u.onend?.(); }, 0);
    },
  };
  window.WebSocket = FakeSocket;
  window.AudioContext = class { audioWorklet = { addModule: async () => {} }; resume = async () => {}; close = async () => {}; };
  window.navigator.mediaDevices.getUserMedia = () => new Promise(() => {});

  page.click('[data-act="start"]');
  await page.settle();
  turns[0].answer(json(MEMBER_SPEAKS));
  await page.settle();
  return turns;
}

const state = () => page.document.querySelector("#live")!.getAttribute("data-state");
const turnTexts = () => page.requests.filter((r) => r.path === "/api/turn").map((r) => (r.body as { text: string }).text);

describe.each(["whisper", "flux"] as const)("the trainee's turn with the microphone muted (%s hearing)", (hearing) => {
  it("C1: pressing Time out while muted answers for him with \"Time out.\" as his turn", async () => {
    const turns = await trainingInARound(hearing);
    expect(state()).toBe("turn");

    page.click("#mute");
    await page.settle();
    expect(state()).toBe("muted");
    page.click("#centre");
    await page.settle();

    expect(turns).toHaveLength(2);
    expect(turnTexts().at(-1)).toBe("Time out.");
  });

  it("C1: unmuting resumes the listen, and Time out then ends that listen with \"Time out.\"", async () => {
    const turns = await trainingInARound(hearing);

    page.click("#mute");
    await page.settle();
    expect(state()).toBe("muted");
    page.click("#mute");
    await page.settle();
    expect(state()).toBe("turn");

    page.click("#centre");
    await page.settle();
    expect(turns).toHaveLength(2);
    expect(turnTexts().at(-1)).toBe("Time out.");
  });

  it("C1: while the coach is thinking, Time out sends nothing and unmuting starts no listen", async () => {
    const turns = await trainingInARound(hearing);
    page.click("#mute");
    await page.settle();
    page.click("#centre");
    await page.settle();
    expect(turns).toHaveLength(2);
    expect(state()).toBe("thinking");

    const requestsBefore = page.requests.length;
    page.click("#centre");
    page.click("#mute");
    await page.settle();
    page.click("#centre");
    await page.settle();

    expect(page.requests).toHaveLength(requestsBefore);
    expect(state()).toBe("thinking");
  });
});

describe.each(["whisper", "flux"] as const)("Time out while the member is speaking (%s hearing)", (hearing) => {
  it("C1: pressing Time out while the member speaks cuts him off and sends \"Time out.\" as the trainee's turn", async () => {
    const turns = await trainingInARound(hearing, "member held");
    expect(state()).toBe("member");
    expect(page.document.querySelector("#centre")!.textContent).toBe("Time out");

    page.click("#centre");
    await page.settle();

    expect(turns).toHaveLength(2);
    expect(turnTexts().at(-1)).toBe("Time out.");
  });
});
