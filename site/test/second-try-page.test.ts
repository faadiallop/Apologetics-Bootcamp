import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage, type SiteRequest } from "./page-harness";

// Blueprint #511, T9: the second try on the live screen (C25, C27, C31), in the page harness.

type Utterance = { text: string; onend?: () => void };
type Ears = { onSpeechEnd(sound: Float32Array): void };
type Turn = { session_id?: string | null; text?: string; skip?: boolean };

const MOMENT = "Jesus got tired and fell asleep in the boat, so how can he be God?";
const LINE = "Ask him what he means by tired.";
const TRIED = "He took on a human body, so he could be tired.";
const NEXT = { topic: "jesus-god", topic_name: "Is Jesus God, the Son of God?", member: "Academic" };
const FINISH = `Coach here. A good way to say it is, "${LINE}" For your next practice, try "${NEXT.topic_name}" with an academic.`;
const OFFERED = {
  session_id: "practice-1",
  reply: `<member>Peace be with you.</member> Coach here. One claim he made was, "${MOMENT}" He took on a human body. Now try that moment once more. Here it is again. <member>${MOMENT}</member>`,
  round: "ended: practice",
  in_round: false,
  sitting_closed: false,
  sittings_left: { today: 1, month: 29 },
  practice_end: { worked: "What would count as an answer for you?", try_saying: LINE, next: NEXT },
  second_try: { finish: FINISH },
};
const FINISHED = {
  session_id: "practice-1",
  reply: `You said, "${TRIED}" Here is a line to compare with yours, "${LINE}" For your next practice, try "${NEXT.topic_name}" with an academic.`,
  in_round: false,
  sitting_closed: true,
  sittings_left: { today: 1, month: 29 },
  practice_end: { worked: "What would count as an answer for you?", try_saying: LINE, next: NEXT },
};

let page: OpenedPage;
let ears: Ears | null;
afterEach(() => page?.close());

async function open(turns: (object | Response)[], listen: () => Response = () => json({ text: TRIED, complete: true })) {
  const answers = [...turns];
  page = await openPage(
    (r: SiteRequest) => {
      if (r.path === "/api/cards") return json({ groups: { islam: { fields: null, saved_at: 1, last_turn_at: 1 } } });
      if (r.path === "/api/status") return json({ sittings_left: { today: 2, month: 30 }, sittings_a_day: 2 });
      if (r.path.startsWith("/api/session")) return json({ group: "islam" });
      if (r.path === "/api/listen") return listen();
      if (r.path === "/api/turn") {
        const next = answers.shift() ?? json({ session_id: "practice-1", reply: "More." });
        return next instanceof Response ? next : json(next);
      }
      return json({});
    },
    { hash: "#home", stored: { "invite-code": "invited" } },
  );
  const w = page.window as unknown as { speechSynthesis: { speak(u: Utterance): void }; vad: { MicVAD: { new: (o: Ears) => Promise<object> } } };
  ears = null;
  w.vad.MicVAD.new = async (opts) => { ears = opts; return { start() {}, pause() {}, destroy() {} }; };
  const speak = w.speechSynthesis.speak;
  w.speechSynthesis.speak = (u) => { speak(u); setTimeout(() => u.onend?.(), 0); };
}

async function startPractice() {
  const b = page.document.createElement("button");
  b.id = "try-practice";
  b.dataset.act = "practice";
  b.dataset.group = "islam";
  b.dataset.topic = "any";
  page.document.body.appendChild(b);
  page.click("#try-practice");
  await page.settle();
}
const speaks = async () => { ears!.onSpeechEnd(new Float32Array(16000)); await page.settle(); };
const turns = () => page.requests.filter((r) => r.path === "/api/turn").map((r) => r.body as Turn);
const text = (selector: string) => page.document.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const shown = (el: unknown) => {
  for (let p = el as { hidden?: boolean; style?: { visibility?: string }; parentElement: unknown } | null; p; p = p.parentElement as typeof p) if (p.hidden || p.style?.visibility === "hidden") return false;
  return Boolean(el);
};
const skipButtons = () => [...page.document.querySelectorAll("button")].filter((b) => b.textContent!.trim() === "Skip" && shown(b));

describe("C25: after the answer the member says the line again and the hearing opens", () => {
  it("speaks the invitation, then the member's line, and then listens: what the trainee says next is a turn that carries it", async () => {
    await open([OFFERED, FINISHED]);
    await startPractice();
    const said = page.spoken.join(" ");
    expect(said).toMatch(/once more/i);
    expect(said.lastIndexOf(MOMENT)).toBeGreaterThan(said.search(/once more/i));
    expect(shown(page.document.querySelector("#coaching"))).toBe(false);
    expect(turns()).toHaveLength(1);

    await speaks();
    expect(turns()).toHaveLength(2);
    expect(turns()[1]).toMatchObject({ session_id: "practice-1", text: TRIED });
    expect(turns()[1].skip).toBeUndefined();
    expect(shown(page.document.querySelector("#coaching"))).toBe(true);
    expect(text("#coaching-try")).toContain(LINE);
    expect(page.spoken.join(" ")).toContain("You said");
  });

  it("shows the coaching at once, as before, when no second try is offered", async () => {
    await open([{ ...OFFERED, second_try: undefined, sitting_closed: true }]);
    await startPractice();
    expect(shown(page.document.querySelector("#coaching"))).toBe(true);
  });
});

describe("C27: while the try is open, the live screen shows a Skip button, and pressing it ends the try", () => {
  it("shows no Skip button before the try is offered or after it is over", async () => {
    await open([{ session_id: "practice-1", reply: "You're at a stall. Here's Yusuf. <member>Your Bible was changed.</member>" }, OFFERED, FINISHED]);
    await startPractice();
    expect(skipButtons()).toHaveLength(0);
    await speaks();
    expect(turns()[1].text).toBe(TRIED);
    expect(skipButtons()).toHaveLength(1);
    await speaks();
    expect(shown(page.document.querySelector("#coaching"))).toBe(true);
    expect(skipButtons()).toHaveLength(0);
  });

  it("shows one button labelled Skip that a keyboard and a screen reader reach", async () => {
    await open([OFFERED]);
    await startPractice();
    const buttons = skipButtons();
    expect(buttons).toHaveLength(1);
    const button = buttons[0];
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("tabindex")).not.toBe("-1");
    expect(button.getAttribute("aria-disabled")).not.toBe("true");
    expect(button.hasAttribute("disabled")).toBe(false);
    for (let p: unknown = button; p; p = (p as { parentElement: unknown }).parentElement) expect((p as { getAttribute?(n: string): string | null }).getAttribute?.("aria-hidden")).not.toBe("true");
  });

  it("ends the try when pressed: it asks the site to skip, takes no words of the trainee, and finishes with the line and the next practice", async () => {
    await open([OFFERED, { ...FINISHED, reply: FINISH }]);
    await startPractice();
    skipButtons()[0].click();
    await page.settle();
    expect(turns()).toHaveLength(2);
    expect(turns()[1]).toMatchObject({ session_id: "practice-1", skip: true });
    expect(turns()[1].text ?? "").toBe("");
    expect(shown(page.document.querySelector("#coaching"))).toBe(true);
    expect(text("#coaching-try")).toContain(LINE);
    expect(text("#coaching-next")).toContain(NEXT.topic_name);
    expect(page.spoken.join(" ")).toContain("A good way to say it is");
    expect(skipButtons()).toHaveLength(0);
  });
});

describe("C31: when the site refuses a second try already offered, the coaching finishes with the line to compare, and no error is spoken", () => {
  const refusals: [string, () => Promise<void>][] = [
    ["money", () => open([OFFERED, json({ error: "You've used today's training allowance. Come back tomorrow; your card is saved.", reason: "user-day" }, 429)])],
    ["the site's money", () => open([OFFERED, json({ error: "The site has used today's budget. Training opens again tomorrow.", reason: "site-day" }, 429)])],
    ["a pause", () => open([OFFERED, json({ error: "Training is paused for now.", reason: "paused" }, 503)])],
    ["too many turns in a minute", () => open([OFFERED, json({ error: "You're going faster than the site allows. Wait a minute and try again.", reason: "rate" }, 429)])],
    ["hearing", () => open([OFFERED], () => json({ error: "The site has used today's free hearing.", reason: "hearing-day" }, 429))],
    ["a hearing that failed", () => open([OFFERED], () => json({ error: "The coach couldn't hear you just then.", reason: "unheard" }, 502))],
  ];
  for (const [what, setUp] of refusals)
    it(`finishes with the line and the next practice when it refuses for ${what}`, async () => {
      await setUp();
      await startPractice();
      await speaks();
      expect(shown(page.document.querySelector("#coaching"))).toBe(true);
      expect(text("#coaching-try")).toContain(LINE);
      expect(text("#coaching-next")).toContain(NEXT.topic_name);
      const said = page.spoken.join(" ");
      expect(said).toContain(LINE);
      expect(said).not.toMatch(/allowance|budget|paused|faster|hearing|couldn't|missed|sorry|error|try again/i);
    });

  it("finishes the same way when the skip is refused", async () => {
    await open([OFFERED, json({ error: "Training is paused for now.", reason: "paused" }, 503)]);
    await startPractice();
    skipButtons()[0].click();
    await page.settle();
    expect(shown(page.document.querySelector("#coaching"))).toBe(true);
    expect(text("#coaching-try")).toContain(LINE);
    expect(page.spoken.join(" ")).not.toMatch(/paused/i);
  });
});
