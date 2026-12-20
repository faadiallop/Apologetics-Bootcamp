import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage, type SiteRequest } from "./page-harness";

// Blueprint 349, T1 (#350), D2: on a desktop, home shows the group list beside a pane for the chosen group.

let page: OpenedPage;
afterEach(() => page?.close());

const DESK = 1280;
const TOPICS = {
  islam: [{ id: "crucifixion", name: "Was Jesus crucified?" }],
  atheism: [{ id: "evil", name: "Why is there evil?" }, { id: "morals", name: "Where do morals come from?" }],
};
const STATUS = { sittings_left: { today: 2, month: 30 }, sittings_a_day: 2, practice_topics: TOPICS };
const NO_SITTINGS = { ...STATUS, sittings_left: { today: 0, month: 28 } };
// Islam is at stage 2 with two tactics cleared and one member passed; Jehovah's Witnesses at stage 3, trained
// most lately; the other groups have no card.
const ISLAM = {
  stage: "know_them", next: "What they believe, from the start.", lessons: [{ id: "background", passes_in_row: 2, passes_needed: 2 }],
  tactics: [{ id: "gather", status: "cleared" }, { id: "burden_of_proof", status: "cleared" }],
  personas: [{ level: 1, passed: true }, { level: 2, passed: false }, { level: 3, passed: false }], milestones: {},
};
const JW = { stage: "method", next: "The rescues drill again.", lessons: [], tactics: [], personas: [], milestones: {} };
const CARDS = {
  islam: { fields: ISLAM, saved_at: 1, last_turn_at: 1 },
  "jehovahs-witnesses": { fields: JW, saved_at: 5, last_turn_at: 5 },
};

type Opened = { requests: SiteRequest[] };
async function open(opts: { side: string; cards?: object; status?: object; stored?: Record<string, string> }): Promise<Opened> {
  page = await openPage(
    (r: SiteRequest) => {
      if (r.path === "/api/cards") return json({ groups: opts.cards ?? CARDS });
      if (r.path === "/api/status") return json(opts.status ?? STATUS);
      if (r.path.startsWith("/api/session")) return json({ group: "islam" });
      if (r.path === "/api/turn") return json({ session_id: "s1", reply: "Hello." });
      return json({});
    },
    { hash: "#home", stored: { "invite-code": "invited", "home-side": opts.side, ...(opts.stored ?? {}) }, width: DESK },
  );
  return page;
}

type El = {
  textContent: string | null; hidden: boolean; parentElement: El | null; checked: boolean; tagName: string;
  click(): void; getAttribute(name: string): string | null; querySelector(selector: string): El | null; querySelectorAll(selector: string): El[];
  compareDocumentPosition(other: El): number;
};
const q = (selector: string) => page.document.querySelector(selector) as unknown as El | null;
const all = (selector: string, root?: El | null) => [...((root ?? page.document) as unknown as El).querySelectorAll(selector)] as unknown as El[];
const words = (el: El | null) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const style = (el: El | null) => page.window.getComputedStyle(el as never);
const shown = (el: El | null) => {
  if (!el) return false;
  for (let e: El | null = el; e; e = e.parentElement) if (e.hidden || style(e).display === "none") return false;
  return true;
};
const pane = () => q("#pane");
const heading = () => pane()?.querySelector("h2") ?? null;
const row = (name: string) => all("#groups [data-group]").find((r) => words(r).startsWith(name))!;
const choose = async (name: string) => { row(name).click(); await page.settle(); };
const choices = () => all('#pane input[type="radio"]').map((r) => ({ name: words(r.parentElement), checked: r.checked }));
const button = (name: string) => all("#pane button").find((b) => words(b).startsWith(name)) ?? null;
const opens = () => {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + 1)).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};

describe("C5: on Practice, choosing a group fills the pane with its name, its topics and Start practice", () => {
  it("shows the group's name, Any topic first and chosen, its topics, Start practice and the training note", async () => {
    await open({ side: "practice" });
    await choose("Atheism");
    expect(shown(pane())).toBe(true);
    expect(words(heading())).toBe("Atheism");
    expect(choices()).toEqual([
      { name: "Any topic (surprise me)", checked: true },
      { name: "Why is there evil?", checked: false },
      { name: "Where do morals come from?", checked: false },
    ]);
    expect(shown(button("Start practice"))).toBe(true);
    expect(words(pane())).toContain("Nothing here counts toward your training.");
  });

  it("Start practice starts a practice conversation with the group and the topic chosen", async () => {
    const { requests } = await open({ side: "practice" });
    await choose("Atheism");
    const morals = all('#pane input[type="radio"]').find((r) => words(r.parentElement) === "Where do morals come from?")!;
    morals.click();
    await page.settle();
    button("Start practice")!.click();
    await page.settle();
    const turn = requests.find((r) => r.path === "/api/turn");
    expect(turn?.body).toMatchObject({ group: "atheism", practice: { topic: "morals" } });
    expect(shown(q("#live"))).toBe(true);
  });
});

describe("C6: on Training, choosing a group fills the pane with its path", () => {
  it("shows the stage line, Milestones, the five stages with the current stage's rows, the next session, Continue training and the two counts", async () => {
    await open({ side: "train" });
    await choose("Islam");
    const text = words(pane());
    expect(shown(pane())).toBe(true);
    expect(text).toContain("Islam");
    expect(text).toContain("Stage 2 of 5 · Know them");
    const milestones = all("#pane a").find((a) => words(a) === "Milestones");
    expect(milestones?.getAttribute("href")).toBe("#milestones/islam");
    const stages = all("#pane ol.path > li");
    expect(stages.map((s) => words(s.querySelector(".title")))).toEqual(["Foundation", "Know them", "The method", "Their answers", "Turn to Christ"]);
    expect(words(stages[1])).toContain("Who they are (optional)");
    expect(words(stages[1])).toContain("What they believe");
    expect(stages.filter((s) => s.querySelector(".rows"))).toHaveLength(1);
    expect(text).toContain("Next session");
    expect(text).toContain("What they believe, from the start.");
    expect(words(q("#pane #start"))).toBe("Continue training");
    expect(text).toMatch(/Tactics\s*2 of 9 cleared/);
    expect(text).toMatch(/Street ready\s*1 of 3 members passed/);
  });

  it("Continue training starts training in that group", async () => {
    const { requests } = await open({ side: "train" });
    await choose("Islam");
    q("#pane #start")!.click();
    await page.settle();
    expect(shown(q("#live"))).toBe(true);
    expect(requests.some((r) => r.path === "/api/turn" && /Muslims/.test(JSON.stringify(r.body)))).toBe(true);
  });

  it("offers Start training, and no Milestones, for a group with no card", async () => {
    await open({ side: "train" });
    await choose("Atheism");
    expect(words(pane())).toContain("Not started");
    expect(words(q("#pane #start"))).toBe("Start training");
    expect(all("#pane a").some((a) => words(a) === "Milestones")).toBe(false);
    expect(all("#pane ol.path > li")).toHaveLength(5);
  });
});

describe("C7: on Training, each row with a card shows the five-part stage bar under its stage line", () => {
  it("shows the stage line and its bar for a group with a card, and Not started for one without", async () => {
    await open({ side: "train" });
    const islam = row("Islam");
    expect(words(islam)).toContain("Stage 2 of 5 · Know them");
    const bar = islam.querySelector(".stages")!;
    expect(bar).not.toBeNull();
    expect(all("i", bar)).toHaveLength(5);
    const line = all("*", islam).find((e) => words(e) === "Stage 2 of 5 · Know them")!;
    expect(Boolean(line.compareDocumentPosition(bar) & 4)).toBe(true);
    expect(words(row("Jehovah's Witnesses"))).toContain("Stage 3 of 5 · The method");

    const atheism = row("Atheism");
    expect(words(atheism)).toContain("Not started");
    expect(atheism.querySelector(".stages")).toBeNull();
  });
});

describe("C8: the chosen row is marked, and choosing a row moves focus to the pane's heading", () => {
  it.each([["train"], ["practice"]])("on %s", async (side) => {
    await open({ side });
    await choose("Judaism");
    expect(row("Judaism").getAttribute("aria-current")).toBe("true");
    expect(all("#groups [data-group]").filter((r) => r.getAttribute("aria-current") !== null)).toHaveLength(1);
    expect(page.document.activeElement as unknown).toBe(heading());
  });
});

describe("C9: which group each side opens on", () => {
  it("Training opens on the group Continue training would resume", async () => {
    await open({ side: "train" });
    expect(row("Jehovah's Witnesses").getAttribute("aria-current")).toBe("true");
    expect(words(pane())).toContain("Stage 3 of 5 · The method");
  });

  it("Training opens on the group of the session kept most lately, as Continue training does", async () => {
    await open({ side: "train", stored: { sessions: JSON.stringify({ islam: { id: "s9", at: Date.now() } }) } });
    expect(row("Islam").getAttribute("aria-current")).toBe("true");
  });

  it("Training opens on the first group when none can be resumed", async () => {
    await open({ side: "train", cards: {} });
    expect(row("Islam").getAttribute("aria-current")).toBe("true");
    expect(words(q("#pane #start"))).toBe("Start training");
  });

  it("Practice opens on the first group when none has been practiced here", async () => {
    await open({ side: "practice" });
    expect(row("Islam").getAttribute("aria-current")).toBe("true");
    expect(words(heading())).toBe("Islam");
  });

  it("Practice opens on the group last practiced on this device", async () => {
    await open({ side: "practice" });
    await choose("Atheism");
    button("Start practice")!.click();
    await page.settle();
    const kept: Record<string, string> = {};
    const store = page.window.localStorage;
    for (let i = 0; i < store.length; i++) { const k = store.key(i)!; kept[k] = store.getItem(k)!; }
    await page.close();

    await open({ side: "practice", stored: { ...kept, "home-side": "practice" } });
    expect(row("Atheism").getAttribute("aria-current")).toBe("true");
    expect(words(heading())).toBe("Atheism");
  });
});

describe("C10: with no sittings left, the pane's start button is locked with the time sittings open", () => {
  it("on Training", async () => {
    await open({ side: "train", status: NO_SITTINGS });
    await choose("Islam");
    const start = q("#pane #start")!;
    expect(start.getAttribute("aria-disabled")).toBe("true");
    expect(words(start)).toContain(opens());
  });

  it("on Practice", async () => {
    const { requests } = await open({ side: "practice", status: NO_SITTINGS });
    await choose("Atheism");
    const start = button("Start practice")!;
    expect(start.getAttribute("aria-disabled")).toBe("true");
    expect(words(start)).toContain(opens());
    start.click();
    await page.settle();
    expect(requests.some((r) => r.path === "/api/turn")).toBe(false);
  });
});
