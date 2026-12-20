import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage, type SiteRequest } from "./page-harness";

// Blueprint 349, T3 (#352): the conversation's side panel on a desktop.

type Utterance = { text: string; onstart?: () => void; onend?: () => void };

let page: OpenedPage;
afterEach(() => page?.close());

const SETUP = "You're at a market stall. Here's Yusuf. <member>Your Bible was changed.</member>";

// The site streams the reply, as it does live; the member's name is taken from the streamed setup.
function streamed(events: object[]) {
  return new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
}

async function open(hash: string, width: number) {
  page = await openPage(
    (r: SiteRequest) => {
      if (r.path === "/api/cards") return json({ groups: { islam: { fields: null, saved_at: 1, last_turn_at: 1 } } });
      if (r.path === "/api/status") return json({
        sittings_left: { today: 2, month: 30 }, sittings_a_day: 2,
        practice_topics: { islam: [{ id: "bible-changed", name: "Was the Bible changed?" }] },
      });
      if (r.path.startsWith("/api/session")) return json({ group: "islam" });
      if (r.path === "/api/turn") return streamed([{ say: SETUP }, { end: { status: 200, session_id: "s1", reply: SETUP } }]);
      return json({});
    },
    { hash, width, stored: { "invite-code": "invited" } },
  );
  // The voice says each piece through, so the member speaks after the setup that names him.
  const w = page.window as unknown as Record<string, any>;
  w.TextDecoderStream = (globalThis as unknown as { TextDecoderStream: unknown }).TextDecoderStream;
  const speak = w.speechSynthesis.speak;
  w.speechSynthesis = { ...w.speechSynthesis, speak(u: Utterance) { speak(u); if (u.text.trim()) setTimeout(() => { u.onstart?.(); u.onend?.(); }, 0); } };
}

async function startPractice(topic: string) {
  const b = page.document.createElement("button");
  b.id = "try-practice";
  b.dataset.act = "practice";
  b.dataset.group = "islam";
  b.dataset.topic = topic;
  page.document.body.appendChild(b);
  page.click("#try-practice");
  await page.settle();
}

const text = (selector: string) => page.document.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const shown = (selector: string) => {
  const el = page.document.querySelector(selector) as unknown as { hidden: boolean; parentElement: unknown } | null;
  if (!el) return false;
  for (let p = el as { hidden?: boolean; parentElement: unknown } | null; p; p = p.parentElement as typeof p) if (p.hidden) return false;
  return true;
};

describe("C16: the side panel at 1280 pixels wide", () => {
  it("shows This conversation, with the group, topic, member's name, the Time out line and that nothing counts, during a practice conversation", async () => {
    await open("#home", 1280);
    await startPractice("bible-changed");
    expect(shown("#conversation-panel")).toBe(true);
    const panel = text("#conversation-panel");
    expect(panel).toContain("This conversation");
    expect(panel).toContain("Islam");
    expect(panel).toContain("Was the Bible changed?");
    expect(panel).toContain("Yusuf");
    expect(panel).toMatch(/time out/i);
    expect(panel).toContain("Nothing here counts toward your training.");
    expect(shown("#panel")).toBe(false);
  });

  it("shows the progress panel instead during a training sitting", async () => {
    await open("#path/islam", 1280);
    page.click('[data-act="start"]');
    await page.settle();
    page.click("#progress-toggle");
    await page.settle();
    expect(shown("#panel")).toBe(true);
    expect(text("#panel-body")).toContain("Your progress");
    expect(shown("#conversation-panel")).toBe(false);
  });

  it("keeps the conversation panel off a phone", async () => {
    await open("#home", 390);
    await startPractice("bible-changed");
    expect(shown("#conversation-panel")).toBe(false);
  });
});
