import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage, type SiteRequest } from "./page-harness";

// Blueprint 344, T3 (#347): home's Training | Practice bottom bar.

type Turn = { group?: string; practice?: { topic?: string; member?: string }; new_sitting?: boolean; session_id?: string | null };

let page: OpenedPage;
afterEach(() => page?.close());

const TOPICS = {
  islam: [
    { id: "bible-changed", name: "Was the Bible changed?" },
    { id: "quran-confirms-gospel", name: "Does the Qur'an confirm the Gospel?" },
    { id: "crucifixion", name: "Was Jesus crucified?" },
  ],
  atheism: [{ id: "logic", name: "Logic and reason" }],
};
const STATUS = { sittings_left: { today: 2, month: 30 }, sittings_a_day: 2, practice_topics: TOPICS };
const ISLAM_CARD = { islam: { fields: { stage: "know_them", next: "What they believe, from the start." }, saved_at: 1, last_turn_at: 1 } };

async function open(opts: { side?: string | null; status?: object; turns?: object[]; hash?: string; width?: number; stored?: Record<string, string> } = {}) {
  const answers = [...(opts.turns ?? [])];
  const stored: Record<string, string> = { "invite-code": "invited", ...(opts.stored ?? {}) };
  if (opts.side) stored["home-side"] = opts.side;
  page = await openPage(
    (r: SiteRequest) => {
      if (r.path === "/api/cards") return json({ groups: ISLAM_CARD });
      if (r.path === "/api/status") return json(opts.status ?? STATUS);
      if (r.path.startsWith("/api/session")) return json({ group: "islam" });
      if (r.path === "/api/turn") return json(answers.shift() ?? { session_id: "s1", reply: "More." });
      return json({});
    },
    { hash: opts.hash ?? "#home", stored, width: opts.width },
  );
  return page;
}

type El = {
  textContent: string | null; hidden: boolean; parentElement: El | null; nextElementSibling: El | null; lastElementChild: El | null; id: string; className: string;
  click(): void; getAttribute(name: string): string | null; querySelector(selector: string): El | null; querySelectorAll(selector: string): El[];
  compareDocumentPosition(other: El): number;
};
const q = (selector: string) => page.document.querySelector(selector) as unknown as El | null;
const all = (selector: string) => [...page.document.querySelectorAll(selector)] as unknown as El[];
const text = (selector: string) => q(selector)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const shown = (selector: string) => {
  for (let el = q(selector); el; el = el.parentElement) if (el.hidden) return false;
  if (!q(selector)) return false;
  return true;
};
const style = (el: El | null) => page.window.getComputedStyle(el as never);
const barButton = (name: string) => all("#bar button").find((b) => b.textContent!.trim() === name)!;
const turns = () => page.requests.filter((r) => r.path === "/api/turn").map((r) => r.body as Turn);
const before = (a: El, b: El) => Boolean(a.compareDocumentPosition(b) & 4);

describe("C24: a bottom bar with Training and Practice on every home screen", () => {
  it("shows the bar's two buttons under the sittings line and the group list, on the Training side", async () => {
    await open({ side: "train" });
    expect(shown("#bar")).toBe(true);
    expect(all("#bar button").map((b) => b.textContent!.trim())).toEqual(["Training", "Practice"]);
    expect(text("#allow")).toBe("2 of 2 sittings left today");
    expect(all("#groups [data-group]").length).toBeGreaterThanOrEqual(5);
    expect(before(q("#allow")!, q("#groups")!)).toBe(true);
    expect(text("#choose-title")).toBe("Choose a group to train");
  });

  it("switches home to Practice, and back to Training, from the bar", async () => {
    await open({ side: "train" });
    barButton("Practice").click();
    await page.settle();
    expect(text("#choose-title")).toBe("Choose a group to practice");
    expect(shown("#bar")).toBe(true);
    expect(barButton("Practice").getAttribute("aria-current")).toBe("page");

    barButton("Training").click();
    await page.settle();
    expect(text("#choose-title")).toBe("Choose a group to train");
    expect(barButton("Training").getAttribute("aria-current")).toBe("page");
  });

  it("lists the same groups on both sides", async () => {
    await open({ side: "train" });
    const names = () => all("#groups > li").map((li) => li.querySelector(".name")?.textContent?.trim());
    const training = names();
    barButton("Practice").click();
    await page.settle();
    expect(names()).toEqual(training);
    expect(training).toEqual(["Islam", "Jehovah's Witnesses", "Judaism", "Atheism", "Icon veneration"]);
  });

  it("leads the Training side with the next-up card and Continue training", async () => {
    await open({ side: "train", stored: { sessions: JSON.stringify({ islam: { id: "t1", at: Date.now() } }) } });
    expect(text("#bottom")).toContain("Next up · Islam");
    expect(text('#bottom [data-act="continue"]')).toBe("Continue training");
    expect(before(q("#bottom")!, q("#groups")!)).toBe(true);
  });
});

describe("C26: a wide screen shows the same home, bar and lists, centered no wider than 640 pixels", () => {
  it("shows the phone's home at 1280 pixels wide, centered and no wider than 640", async () => {
    await open({ side: "train", width: 1280 });
    expect(page.window.matchMedia("(min-width: 1024px)").matches).toBe(true);
    const home = q("#choose .home")!;
    expect(style(home).maxWidth).toBe("640px");
    expect(style(home).marginLeft).toBe("auto");
    expect(style(home).marginRight).toBe("auto");
    expect(style(home).flexDirection).not.toBe("row");
    expect(style(q("#bar")).display).not.toBe("none");
    expect(style(q("#bar")).maxWidth).toBe("640px");
    expect(style(q("#bar")).marginLeft).toBe("auto");
    expect(all("#bar button").map((b) => b.textContent!.trim())).toEqual(["Training", "Practice"]);
    expect(style(q("#allow")).display).not.toBe("none");
    expect(style(q("#choose .home-head")).clipPath ?? "").toBe("");
    expect(style(q("#bottom")).display).not.toBe("none");
    expect(all("#groups > li")).toHaveLength(5);
    expect(q("#detail")).toBeNull();
  });

  it("opens a group's path as the phone does", async () => {
    await open({ side: "train", width: 1280 });
    page.click('#groups [data-group="islam"]');
    await page.settle();
    expect(page.window.location.hash).toBe("#path/islam");
    expect(shown("#page")).toBe(true);
    expect(text("#page h1")).toBe("Your path");
  });
});

describe("C25: on Practice, a group opens its topics and Start practice", () => {
  const openIslam = async () => {
    await open({ side: "practice" });
    page.click('#groups [data-group="islam"]');
    await page.settle();
  };
  const choices = () => all("#groups input[type=radio]").map((r) => ({
    label: r.parentElement!.textContent!.replace(/\s+/g, " ").trim(),
    checked: (r as unknown as { checked: boolean }).checked,
  }));

  it("tells a first-time user to tap a group to pick a topic and start", async () => {
    await open({ side: "practice" });
    expect(text("#choose .home")).toContain("Tap a group to pick a topic and start");
  });

  it("shows Any topic (surprise me), chosen, then the group's topics as radio choices, and Start practice", async () => {
    await openIslam();
    expect(choices()).toEqual([
      { label: "Any topic (surprise me)", checked: true },
      { label: "Was the Bible changed?", checked: false },
      { label: "Does the Qur'an confirm the Gospel?", checked: false },
      { label: "Was Jesus crucified?", checked: false },
    ]);
    const start = all("#groups button").filter((b) => b.textContent!.trim() === "Start practice");
    expect(start).toHaveLength(1);
    expect(q('#groups [data-group="islam"]')!.getAttribute("aria-expanded")).toBe("true");
  });

  it("starts a practice conversation on any topic, as a new sitting with no session", async () => {
    await openIslam();
    all("#groups button").find((b) => b.textContent!.trim() === "Start practice")!.click();
    await page.settle();
    expect(turns()).toHaveLength(1);
    expect(turns()[0]).toMatchObject({ group: "islam", practice: { topic: "any" }, new_sitting: true });
    expect(turns()[0].session_id ?? null).toBeNull();
    expect(shown("#live")).toBe(true);
  });

  it("starts a practice conversation on the topic chosen", async () => {
    await openIslam();
    const crucified = all("#groups input[type=radio]").find((r) => r.parentElement!.textContent!.includes("Was Jesus crucified?"))!;
    crucified.click();
    await page.settle();
    all("#groups button").find((b) => b.textContent!.trim() === "Start practice")!.click();
    await page.settle();
    expect(turns()[0]).toMatchObject({ group: "islam", practice: { topic: "crucifixion" }, new_sitting: true });
  });
});

describe("C27: a first visit opens on a welcome that asks once", () => {
  const NOTE = "You get two sittings a day to use any way you like: two stretches of training, two practice conversations, or one of each. Switch any time from the bar at the bottom.";
  const card = (name: string) => all("#welcome button").find((b) => b.querySelector("b")?.textContent === name)!;

  it("shows the heading Welcome, a line on the site, two equal choice cards and the sittings line, and no bar", async () => {
    await open({ side: null });
    expect(shown("#welcome")).toBe(true);
    expect(text("#welcome h1")).toBe("Welcome");
    expect(text("#welcome h1 + p")).toMatch(/talk about Christ with people who believe differently/);
    const cards = all("#welcome button");
    expect(cards.map((b) => b.querySelector("b")?.textContent)).toEqual(["Learn the method", "Just practice"]);
    expect(cards[0].className).toBe(cards[1].className);
    expect(cards.map((b) => b.querySelector("b + span")?.textContent?.trim())).toEqual([
      "Step-by-step lessons from the coach, then practice.",
      "Conversations with a member, then quick coaching.",
    ]);
    expect(cards[0].parentElement!.nextElementSibling!.textContent!.replace(/\s+/g, " ").trim()).toBe(NOTE);
    expect(shown("#bar")).toBe(false);
    expect(shown("#groups")).toBe(false);
  });

  it("opens home on Practice, with the bar, when Just practice is chosen", async () => {
    await open({ side: null });
    card("Just practice").click();
    await page.settle();
    expect(shown("#welcome")).toBe(false);
    expect(shown("#bar")).toBe(true);
    expect(text("#choose-title")).toBe("Choose a group to practice");
    expect(barButton("Practice").getAttribute("aria-current")).toBe("page");
  });

  it("opens home on Training, with the bar, when Learn the method is chosen", async () => {
    await open({ side: null });
    card("Learn the method").click();
    await page.settle();
    expect(shown("#welcome")).toBe(false);
    expect(shown("#bar")).toBe(true);
    expect(text("#choose-title")).toBe("Choose a group to train");
  });

  it("opens later visits on the side last used, with no welcome", async () => {
    await open({ side: null });
    card("Just practice").click();
    await page.settle();
    barButton("Training").click();
    await page.settle();
    const kept = Object.fromEntries(Object.keys(page.window.localStorage).map((k) => [k, page.window.localStorage.getItem(k)!]));
    await page.close();

    await open({ stored: kept });
    expect(shown("#welcome")).toBe(false);
    expect(shown("#bar")).toBe(true);
    expect(text("#choose-title")).toBe("Choose a group to train");
  });
});

describe("C28: the side in use is marked three ways in the bar", () => {
  it.each([["train", "Training", "Practice"], ["practice", "Practice", "Training"]])(
    "on the %s side, marks %s with aria-current, weight, color and a line under it, and not %s",
    async (side, current, other) => {
      await open({ side });
      const on = barButton(current), off = barButton(other);
      expect(on.getAttribute("aria-current")).toBe("page");
      expect(off.getAttribute("aria-current")).toBeNull();
      expect(Number(style(on).fontWeight)).toBeGreaterThan(Number(style(off).fontWeight));
      expect(style(on).color).not.toBe(style(off).color);
      const line = on.querySelector(".mark");
      expect(line).not.toBeNull();
      expect(style(line).display).not.toBe("none");
      expect(style(line).height).not.toBe("0px");
      expect(off.querySelector(".mark")).toBeNull();
    },
  );
});

describe("C29: with no sittings left, home says so and every start button locks with the time they open", () => {
  // Sittings are counted by the UTC day, so today's open again at the next UTC midnight, in his own time.
  const opens = () => {
    const n = new Date();
    return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + 1)).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  };
  const USED = { ...STATUS, sittings_left: { today: 0, month: 28 } };
  const kept = { sessions: JSON.stringify({ islam: { id: "t1", at: Date.now() } }) };

  it("says today's two sittings are used, with the local time they open", async () => {
    await open({ side: "train", status: USED, stored: kept });
    expect(shown("#why")).toBe(true);
    expect(text("#why-title")).toBe("Today's two sittings are used");
    expect(text("#why-text")).toContain(opens());
  });

  it("locks the training button with that time, and it starts nothing", async () => {
    await open({ side: "train", status: USED, stored: kept });
    const button = q("#bottom button")!;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.textContent!.trim()).toBe(`Continue training · opens at ${opens()}`);
    button.click();
    await page.settle();
    expect(turns()).toHaveLength(0);

    page.click('#groups [data-group="islam"]');
    await page.settle();
    expect(q("#start")!.getAttribute("aria-disabled")).toBe("true");
    expect(q("#start")!.textContent).toContain(`opens at ${opens()}`);
  });

  it("locks Start practice with that time, and it starts nothing", async () => {
    await open({ side: "practice", status: USED });
    expect(text("#why-title")).toBe("Today's two sittings are used");
    page.click('#groups [data-group="islam"]');
    await page.settle();
    const start = all("#groups .btn").find((b) => b.textContent!.includes("Start practice"))!;
    expect(start.getAttribute("aria-disabled")).toBe("true");
    expect(start.textContent!.trim()).toBe(`Start practice · opens at ${opens()}`);
    start.click();
    await page.settle();
    expect(turns()).toHaveLength(0);
  });
});

describe("C30: the coaching after a practice conversation ends with a link to the training", () => {
  const COACHED = {
    session_id: "practice-1",
    reply: "<member>Peace be with you.</member> Coach here. Your question worked well.",
    round: "ended: practice",
    in_round: false,
    sitting_closed: true,
    sittings_left: { today: 1, month: 29 },
    practice_end: { worked: "Which Injil do you mean?", try_saying: "Which Gospel did they have?", next: { topic: "crucifixion", topic_name: "Was Jesus crucified?", member: "Academic" } },
  };

  it("ends the coaching with See the training, which opens home on Training", async () => {
    await open({ side: "practice", turns: [COACHED] });
    page.click('#groups [data-group="islam"]');
    await page.settle();
    all("#groups button").find((b) => b.textContent!.trim() === "Start practice")!.click();
    await page.settle();
    expect(shown("#coaching")).toBe(true);

    const last = q("#coaching")!.lastElementChild!;
    expect(last.textContent!.trim()).toBe("See the training");
    last.click();
    await page.settle();
    expect(shown("#live")).toBe(false);
    expect(shown("#choose")).toBe(true);
    expect(text("#choose-title")).toBe("Choose a group to train");
    expect(barButton("Training").getAttribute("aria-current")).toBe("page");
    expect(page.window.localStorage.getItem("home-side")).toBe("train");
  });
});
