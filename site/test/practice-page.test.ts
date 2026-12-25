import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage, type SiteRequest } from "./page-harness";

// Blueprint 344, T2: a practice conversation on the page.

type Utterance = { text: string; onstart?: () => void; onend?: () => void };
type Turn = { practice?: { topic?: string; member?: string }; new_sitting?: boolean; session_id?: string | null; resume?: boolean };

let page: OpenedPage;
let voice: Utterance[] = [];
afterEach(() => page?.close());

const NEXT = { topic: "crucifixion", topic_name: "Was Jesus crucified?", member: "Academic" };
const COACHED = {
  session_id: "practice-1",
  reply: "<member>I must go to prayer. Peace be with you.</member> Coach here. Your question, which Injil he meant, worked well.",
  round: "ended: practice",
  in_round: false,
  sitting_closed: true,
  sittings_left: { today: 1, month: 29 },
  practice_end: { worked: "Which Injil do you mean?", try_saying: "Which Gospel did the Christians of Muhammad's day have?", next: NEXT },
};

const streamed = () => new Response(
  [{ say: COACHED.reply }, { end: { status: 200, ...COACHED } }].map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""),
  { headers: { "content-type": "text/event-stream" } },
);

async function open(turns: object[], stored: Record<string, string> = {}) {
  const answers = [...turns];
  const answer = (turn: object) => (turn instanceof Response ? turn : json(turn));
  page = await openPage(
    (r: SiteRequest) => {
      if (r.path === "/api/cards") return json({ groups: { islam: { fields: null, saved_at: 1, last_turn_at: 1 } } });
      if (r.path === "/api/status") return json({ sittings_left: { today: 2, month: 30 }, sittings_a_day: 2 });
      if (r.path.startsWith("/api/session")) return json({ group: "islam" });
      if (r.path === "/api/turn") return answer(answers.shift() ?? { session_id: "s1", reply: "More." });
      return json({});
    },
    { hash: "#home", stored: { "invite-code": "invited", ...stored } },
  );
  const w = page.window as unknown as Record<string, any>;
  w.TextDecoderStream = (globalThis as unknown as { TextDecoderStream: unknown }).TextDecoderStream;
  voice = [];
  const speak = w.speechSynthesis.speak;
  w.speechSynthesis = { ...w.speechSynthesis, speak(u: Utterance) { speak(u); if (u.text.trim()) { voice.push(u); setTimeout(() => u.onstart?.(), 0); } } };
  return page;
}

// Until #347 builds home's practice picker, a start is a button carrying the practice it starts.
async function startPractice(practice: { group: string; topic?: string; member?: string }) {
  const b = page.document.createElement("button");
  b.id = "try-practice";
  b.dataset.act = "practice";
  for (const [k, v] of Object.entries(practice)) if (v) b.dataset[k] = v;
  page.document.body.appendChild(b);
  page.click("#try-practice");
  await page.settle();
}

// The voice says each piece until it is let go.
async function letVoiceFinish() {
  for (let i = 0; i < 50 && voice.length; i++) {
    voice.shift()!.onend?.();
    await page.settle();
  }
}

const text = (selector: string) => page.document.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const shown = (selector: string) => {
  const el = page.document.querySelector(selector) as unknown as { hidden: boolean; closest(s: string): unknown } | null;
  if (!el || el.hidden) return false;
  for (let p = el as unknown as { hidden?: boolean; parentElement: unknown } | null; p; p = p.parentElement as typeof p) if (p.hidden) return false;
  return true;
};
const turns = () => page.requests.filter((r) => r.path === "/api/turn").map((r) => r.body as Turn);

describe("starting a practice conversation from the page", () => {
  it("sends its group, topic and kind of member as a new sitting, with no session", async () => {
    await open([{ session_id: "practice-1", reply: "You're at a market stall. Here's Yusuf. <member>Your Bible was changed.</member>" }]);
    await startPractice({ group: "islam", topic: "bible-changed", member: "Layperson" });
    expect(turns()[0]).toMatchObject({ group: "islam", practice: { topic: "bible-changed", member: "Layperson" }, new_sitting: true });
    expect(turns()[0].session_id ?? null).toBeNull();
    expect(text("#live-eyebrow")).not.toMatch(/lesson/i);
  });
});

describe("C23: the coaching screen after a practice conversation", () => {
  it("shows that the coach is speaking, with Stop, while the coaching is said", async () => {
    await open([COACHED]);
    await startPractice({ group: "islam", topic: "any" });
    expect(shown("#coaching")).toBe(true);
    expect(text("#coaching-status")).toContain("Coach is speaking");
    expect(text("#coaching-voice")).toBe("Stop");
  });

  it("shows three items only: what worked, what to try saying, and the next practice with one primary Start", async () => {
    await open([COACHED]);
    await startPractice({ group: "islam", topic: "any" });
    await letVoiceFinish();
    const items = [...page.document.querySelectorAll("#coaching .coaching-item")].map((el) => el.textContent!.replace(/\s+/g, " ").trim());
    expect(items).toHaveLength(3);
    expect(items[0]).toMatch(/^What worked/);
    expect(items[0]).toContain("Which Injil do you mean?");
    expect(items[1]).toMatch(/^Try saying/);
    expect(items[1]).toContain("Which Gospel did the Christians of Muhammad's day have?");
    expect(items[2]).toMatch(/^Next practice/);
    expect(items[2]).toContain("Was Jesus crucified?");
    expect(items[2]).toContain("Academic");
    const primary = [...page.document.querySelectorAll("#coaching .btn.primary")];
    expect(primary).toHaveLength(1);
    expect(primary[0].textContent).toContain("Start this practice");
    expect(shown("#sitting-done")).toBe(false);
  });

  // The coaching gives no better words when they met his claim, and no line that worked when they only said goodbye.
  it("shows no item for words the coaching did not give", async () => {
    await open([{ ...COACHED, practice_end: { ...COACHED.practice_end, try_saying: "" } }]);
    await startPractice({ group: "islam", topic: "paul" });
    expect(shown("#coaching-worked")).toBe(true);
    expect(shown("#coaching-try")).toBe(false);
  });

  it("stops the voice with Stop, and says the coaching again with Replay", async () => {
    await open([COACHED]);
    await startPractice({ group: "islam", topic: "any" });
    page.click("#coaching-voice");
    await page.settle();
    expect(text("#coaching-status")).toContain("Coaching finished");
    expect(text("#coaching-voice")).toBe("Replay");

    const before = page.spoken.length;
    page.click("#coaching-voice");
    await page.settle();
    const again = page.spoken.slice(before).join(" ");
    expect(again).toContain("Coach here.");
    expect(again).not.toContain("I must go to prayer");
    expect(text("#coaching-status")).toContain("Coach is speaking");
    await letVoiceFinish();
    expect(text("#coaching-status")).toContain("Coaching finished");
  });

  it("starts the next practice with one tap, as a new sitting", async () => {
    await open([COACHED, { session_id: "practice-2", reply: "You're at a lecture hall. Here's Dr Rahman." }]);
    await startPractice({ group: "islam", topic: "any" });
    await letVoiceFinish();
    expect(turns()).toHaveLength(1);
    page.click("#coaching .btn.primary");
    await page.settle();
    expect(turns()).toHaveLength(2);
    expect(turns()[1]).toMatchObject({ group: "islam", practice: { topic: "crucifixion", member: "Academic" }, new_sitting: true });
    expect(turns()[1].session_id ?? null).toBeNull();
  });

  it("locks Start this practice when no sittings are left", async () => {
    await open([{ ...COACHED, sittings_left: { today: 0, month: 28 } }]);
    await startPractice({ group: "islam", topic: "any" });
    await letVoiceFinish();
    const start = page.document.querySelector("#coaching .btn.primary")!;
    expect(start.getAttribute("aria-disabled")).toBe("true");
    expect(start.textContent).toMatch(/opens at/i);
    page.click("#coaching .btn.primary");
    await page.settle();
    expect(turns()).toHaveLength(1);
  });
});

describe("C39: practice is kept apart from the training on the page", () => {
  it("keeps the training session, and Continue resumes it after a practice conversation", async () => {
    const kept = JSON.stringify({ islam: { id: "training-1", at: Date.now() } });
    await open([COACHED, { session_id: "training-1", reply: "Welcome back." }], { sessions: kept });
    await startPractice({ group: "islam", topic: "any" });
    await letVoiceFinish();
    expect(page.window.localStorage.getItem("sessions")).toBe(kept);

    page.click("#coaching-home");
    await page.settle();
    page.click('[data-act="continue"]');
    await page.settle();
    expect(turns()[1]).toMatchObject({ session_id: "training-1", resume: true });
    expect(turns()[1].practice).toBeUndefined();
  });

  // The site streams a reply, which is still being said when the coaching screen comes up.
  it.each(["#coaching-home", "#coaching-training"])("keeps the training session when %s is tapped while the coaching is still being said", async (way) => {
    const kept = JSON.stringify({ islam: { id: "training-1", at: Date.now() } });
    await open([streamed(), { session_id: "training-1", reply: "Welcome back." }], { sessions: kept });
    await startPractice({ group: "islam", topic: "any" });
    expect(text("#coaching-status")).toContain("Coach is speaking");
    page.click(way);
    await page.settle();
    expect(page.window.localStorage.getItem("sessions")).toBe(kept);

    page.click('[data-act="continue"]');
    await page.settle();
    expect(turns()[1]).toMatchObject({ session_id: "training-1", resume: true });
  });

  it("keeps no training for a group that has none when Home is tapped while the coaching is still being said", async () => {
    await open([streamed()]);
    await startPractice({ group: "islam", topic: "any" });
    expect(text("#coaching-status")).toContain("Coach is speaking");
    page.click("#coaching-home");
    await page.settle();
    expect(page.window.localStorage.getItem("sessions")).toBeNull();
  });
});
