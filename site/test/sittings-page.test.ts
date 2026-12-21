import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage, type Site } from "./page-harness";

// Blueprint 344, T1: the page shows sittings, not dollars, and stops when a sitting closes.

type Utterance = { text: string; onstart?: () => void; onend?: () => void };

let page: OpenedPage;
let ears: unknown = null;
afterEach(() => page?.close());

const SECOND_SITTING = { today: 0, month: 28 };

async function home(status: object) {
  page = await openPage(
    (r) => {
      if (r.path === "/api/cards") return json({ groups: {} });
      if (r.path === "/api/status") return json(status);
      return json({});
    },
    { hash: "#home", stored: { "invite-code": "invited" } },
  );
  return page;
}

// Opens training with the given answers to its turns; the voice runs on by itself.
// Given words heard, the listening route answers with them.
async function training(turns: object[], heard?: string) {
  const answers = [...turns];
  page = await openPage(
    (r) => {
      if (r.path === "/api/cards") return json({ groups: {} });
      if (r.path === "/api/status") return json({ sittings_left: { today: 1, month: 29 }, sittings_a_day: 2 });
      if (r.path === "/api/turn") return json(answers.shift() ?? { session_id: "s1", reply: "More." });
      if (r.path === "/api/listen" && heard) return json({ text: heard, complete: true });
      return json({});
    },
    { hash: "#path/islam", stored: { "invite-code": "invited" } },
  );
  const w = page.window as unknown as Record<string, any>;
  ears = null;
  w.vad.MicVAD.new = async (opts: unknown) => { ears = opts; return { start() {}, pause() {}, destroy() {} }; };
  const speak = w.speechSynthesis.speak;
  w.speechSynthesis = { ...w.speechSynthesis, speak(u: Utterance) { speak(u); if (u.text.trim()) setTimeout(() => { u.onstart?.(); u.onend?.(); }, 0); } };
  page.click('[data-act="start"]');
  await page.settle();
  return page;
}

const text = (selector: string) => page.document.querySelector(selector)?.textContent ?? "";
const shown = (selector: string) => {
  const el = page.document.querySelector(selector) as unknown as { hidden: boolean } | null;
  return Boolean(el && !el.hidden);
};

describe("C3: home shows the sittings left in place of the allowance", () => {
  it("shows \"N of 2 sittings left today\" and no percentage", async () => {
    await home({ sittings_left: { today: 1, month: 29 }, sittings_a_day: 2, allowance: true, spent_usd: { you_today: 1, you_month: 1, site_today: 1, site_month: 1 }, limits_usd: { you_today: 2, you_month: 30, site_today: 4, site_month: 105 } });
    expect(shown("#allow")).toBe(true);
    expect(text("#allow")).toBe("1 of 2 sittings left today");
    expect(page.document.body.textContent).not.toMatch(/% left/);
  });

  it("shows the fewer left when the month has fewer than the day", async () => {
    await home({ sittings_left: { today: 2, month: 1 }, sittings_a_day: 2 });
    expect(text("#allow")).toBe("1 of 2 sittings left today");
  });

  it("shows no count to the owner, who has no sittings", async () => {
    await home({ owner: true, sittings_left: null, sittings_a_day: 2, allowance: false });
    expect(shown("#allow")).toBe(false);
  });
});

describe("C32: when a reply closes the sitting, the live screen stops", () => {
  it("stops listening, shows that the sitting is done with a button home, and sends nothing more", async () => {
    await training([{ session_id: "s1", reply: "That lesson is done. Next time we begin the next one.", sitting_closed: true }]);
    await page.settle();

    expect(text("#live")).toContain("This sitting is done");
    expect(shown("#sitting-done")).toBe(true);
    expect(ears).toBeNull();
    const sent = page.requests.filter((r) => r.path === "/api/turn" || r.path === "/api/listen");
    expect(sent).toHaveLength(1);

    page.click("#sitting-home");
    await page.settle();
    expect(page.document.querySelector("#live")!.hasAttribute("hidden")).toBe(true);
    expect(page.requests.filter((r) => r.path === "/api/turn")).toHaveLength(1);
  });

  it("marks only the turn sent from the tap as a new sitting", async () => {
    await training([{ session_id: "s1", reply: "Welcome." }]);
    const turns = page.requests.filter((r) => r.path === "/api/turn");
    expect((turns[0].body as { new_sitting?: boolean }).new_sitting).toBe(true);
  });

  it("C33: sends the turn after the tapped one with no new sitting mark", async () => {
    await training([{ session_id: "s1", reply: "Welcome." }, { session_id: "s1", reply: "Good." }], "I'm here.");
    (ears as { onSpeechEnd(sound: Float32Array): void }).onSpeechEnd(new Float32Array(16000));
    await page.settle();
    const turns = page.requests.filter((r) => r.path === "/api/turn");
    expect(turns.length).toBeGreaterThanOrEqual(2);
    expect((turns[1].body as { text?: string }).text).toBe("I'm here.");
    expect(turns[1].body).not.toHaveProperty("new_sitting");
  });
});

describe("C36: the live screen shows the day's last sitting, not a percentage", () => {
  it("shows \"Last sitting today\" during the day's second sitting", async () => {
    await training([{ session_id: "s1", reply: "Welcome back.", sittings_left: SECOND_SITTING }]);
    expect(shown("#low")).toBe(true);
    expect(text("#low")).toBe("Last sitting today");
  });

  it("shows nothing of the kind during the first", async () => {
    await training([{ session_id: "s1", reply: "Welcome.", sittings_left: { today: 1, month: 29 } }]);
    expect(shown("#low")).toBe(false);
  });
});
