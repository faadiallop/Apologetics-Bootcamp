import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage, type SiteRequest } from "./page-harness";

// Blueprint 349, T1 (#350): home on screens 1024 pixels wide or more.

let page: OpenedPage;
afterEach(() => page?.close());

const STATUS = { sittings_left: { today: 2, month: 30 }, sittings_a_day: 2, practice_topics: { islam: [{ id: "crucifixion", name: "Was Jesus crucified?" }] } };
const ISLAM_CARD = { islam: { fields: { stage: "know_them", next: "What they believe, from the start." }, saved_at: 1, last_turn_at: 1 } };
const DESK = 1280, PHONE = 390;

async function open(opts: { side?: string | null; status?: object; width?: number } = {}) {
  const stored: Record<string, string> = { "invite-code": "invited" };
  if (opts.side) stored["home-side"] = opts.side;
  page = await openPage(
    (r: SiteRequest) => {
      if (r.path === "/api/cards") return json({ groups: ISLAM_CARD });
      if (r.path === "/api/status") return json(opts.status ?? STATUS);
      return json({});
    },
    { hash: "#home", stored, width: opts.width ?? DESK },
  );
  return page;
}

type El = {
  textContent: string | null; hidden: boolean; parentElement: El | null; className: string;
  click(): void; getAttribute(name: string): string | null; querySelector(selector: string): El | null; querySelectorAll(selector: string): El[];
  compareDocumentPosition(other: El): number;
};
const q = (selector: string) => page.document.querySelector(selector) as unknown as El | null;
const all = (selector: string) => [...page.document.querySelectorAll(selector)] as unknown as El[];
const words = (el: El | null) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const style = (el: El | null) => page.window.getComputedStyle(el as never);
// Shown: on the page, with no hidden ancestor and none laid out as display: none.
const shown = (el: El | null) => {
  if (!el) return false;
  for (let e: El | null = el; e; e = e.parentElement) if (e.hidden || style(e).display === "none") return false;
  return true;
};
const sections = () => all('nav[aria-label="Sections"]').filter(shown);
const menu = () => q("#side");
const item = (name: string) => all("#side button").find((b) => words(b) === name)!;
const before = (a: El, b: El) => Boolean(a.compareDocumentPosition(b) & 4);
const filled = (color: string) => !["", "transparent", "none", "rgba(0, 0, 0, 0)"].includes(color);
const opens = () => {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + 1)).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};

describe("C1: a side menu down the left on a wide screen, the bottom bar on a phone", () => {
  it("at 1280 pixels shows a Sections navigation with Training and Practice down the left, and no bottom bar", async () => {
    await open({ side: "train" });
    expect(sections()).toHaveLength(1);
    const nav = sections()[0];
    expect(nav).toBe(menu());
    expect(all("#side button").map(words)).toEqual(["Training", "Practice"]);
    expect(style(q("#side .items")).flexDirection).toBe("column");
    expect(style(q("#choose")).display).toBe("flex");
    expect(before(nav, q("#choose .home")!)).toBe(true);
    expect(shown(q("#bar"))).toBe(false);
  });

  it("at 390 pixels shows the bottom bar and no side menu", async () => {
    await open({ side: "train", width: PHONE });
    expect(sections()).toHaveLength(1);
    expect(sections()[0]).toBe(q("#bar"));
    expect(shown(menu())).toBe(false);
  });
});

describe("C2: the side in use is marked three ways in the menu, and the other side is one press away", () => {
  it.each([["train", "Training", "Practice"], ["practice", "Practice", "Training"]])(
    "on the %s side, marks %s with aria-current, bold text and a filled pill, and %s with none of them",
    async (side, current, other) => {
      await open({ side });
      const on = item(current), off = item(other);
      expect(on.getAttribute("aria-current")).toBe("page");
      expect(Number(style(on).fontWeight)).toBeGreaterThanOrEqual(700);
      expect(filled(style(on).backgroundColor)).toBe(true);
      expect(style(on).borderRadius).toBe("999px");
      expect(off.getAttribute("aria-current")).toBeNull();
      expect(Number(style(off).fontWeight)).toBeLessThan(600);
      expect(filled(style(off).backgroundColor)).toBe(false);
    },
  );

  it("switches home to the other side and remembers it, as the bar does", async () => {
    await open({ side: "train" });
    item("Practice").click();
    await page.settle();
    expect(words(q("#choose-title"))).toBe("Choose a group to practice");
    expect(item("Practice").getAttribute("aria-current")).toBe("page");
    expect(item("Training").getAttribute("aria-current")).toBeNull();
    expect(page.window.localStorage.getItem("home-side")).toBe("practice");

    item("Training").click();
    await page.settle();
    expect(words(q("#choose-title"))).toBe("Choose a group to train");
    expect(page.window.localStorage.getItem("home-side")).toBe("train");
  });
});

describe("C3: the menu's foot shows the day's sittings", () => {
  const foot = () => q("#side .foot");
  const dots = () => all("#side .foot .dots i");
  const on = () => dots().filter((d) => d.className.split(" ").includes("on"));

  it("shows two dots, both filled, two of two sittings left and the month's count", async () => {
    await open({ side: "train" });
    expect(shown(foot())).toBe(true);
    expect(dots()).toHaveLength(2);
    expect(on()).toHaveLength(2);
    expect(words(foot())).toContain("2 of 2 sittings left");
    expect(words(foot())).toContain("30 left this month");
  });

  it("fills one dot for one sitting left", async () => {
    await open({ side: "practice", status: { ...STATUS, sittings_left: { today: 1, month: 29 } } });
    expect(dots()).toHaveLength(2);
    expect(on()).toHaveLength(1);
    expect(words(foot())).toContain("1 of 2 sittings left");
    expect(words(foot())).toContain("29 left this month");
  });

  it("with none left, says Sittings used and the local time they open", async () => {
    await open({ side: "train", status: { ...STATUS, sittings_left: { today: 0, month: 28 } } });
    expect(dots()).toHaveLength(2);
    expect(on()).toHaveLength(0);
    expect(words(foot())).toContain("Sittings used");
    expect(words(foot())).toContain(opens());
    expect(words(foot())).not.toContain("sittings left");
  });
});

describe("C11: the first-visit welcome on a wide screen", () => {
  const note = () => words(q("#welcome .choices")!.parentElement!.querySelector(".choices + p"));

  it("at 1280 pixels shows both cards in one row of equal size, names the menu on the left, and shows no menu until a card is chosen", async () => {
    await open({ side: null });
    expect(shown(q("#welcome"))).toBe(true);
    const cards = all("#welcome .choices > button");
    expect(cards).toHaveLength(2);
    expect(cards[0].className).toBe(cards[1].className);
    expect(style(q("#welcome .choices")).gridTemplateColumns).toBe("1fr 1fr");
    expect(style(q("#welcome .choices")).gridAutoRows).toBe("1fr");
    expect(note().endsWith("Switch any time from the menu on the left.")).toBe(true);
    expect(sections()).toHaveLength(0);

    cards[1].click();
    await page.settle();
    expect(shown(menu())).toBe(true);
    expect(item("Practice").getAttribute("aria-current")).toBe("page");
  });

  it("at 390 pixels still names the bar at the bottom", async () => {
    await open({ side: null, width: PHONE });
    expect(note().endsWith("Switch any time from the bar at the bottom.")).toBe(true);
  });
});
