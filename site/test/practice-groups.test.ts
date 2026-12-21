import { afterEach, describe, expect, it } from "vitest";
import { GROUP_IDS } from "../src/card";
import { json, openPage, type OpenedPage, type SiteRequest } from "./page-harness";

// The practice page that can grow (version A of the practice page mock-ups): on a phone each group opens a page
// of its own, with Start practice always on screen naming the group and topic; on a desktop the pane stays in
// view beside the list. Also the fault behind the uneven rows: on a desktop the plain .group rule, set after
// the desktop row rule, turned every row into a centred column. happy-dom does not lay out, but it computes the
// cascade, so these observe the styles the layout rests on; the screen checks (rounds/screens.mjs) measure it.

type Turn = { group?: string; practice?: { topic?: string } };

let page: OpenedPage;
afterEach(() => page?.close());

const TOPICS = {
  islam: [
    { id: "bible-changed", name: "Was the Bible changed?" },
    { id: "crucifixion", name: "Was Jesus crucified?" },
  ],
  atheism: [{ id: "evil", name: "Why is there evil?" }],
};
const STATUS = { sittings_left: { today: 2, month: 30 }, sittings_a_day: 2, practice_topics: TOPICS };

async function open(opts: { side: string; width?: number; hash?: string }) {
  page = await openPage(
    (r: SiteRequest) => {
      if (r.path === "/api/cards") return json({ groups: {} });
      if (r.path === "/api/status") return json(STATUS);
      if (r.path.startsWith("/api/session")) return json({ group: "islam" });
      if (r.path === "/api/turn") return json({ session_id: "s1", reply: "Hello." });
      return json({});
    },
    { hash: opts.hash ?? "#home", stored: { "invite-code": "invited", "home-side": opts.side }, width: opts.width },
  );
  return page;
}

type El = {
  textContent: string | null; hidden: boolean; parentElement: El | null; checked: boolean; tagName: string;
  click(): void; getAttribute(name: string): string | null; querySelector(selector: string): El | null;
};
const q = (selector: string) => page.document.querySelector(selector) as unknown as El | null;
const all = (selector: string) => [...page.document.querySelectorAll(selector)] as unknown as El[];
const words = (el: El | null) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const style = (el: El | null) => page.window.getComputedStyle(el as never);
const shown = (el: El | null) => {
  if (!el) return false;
  for (let e: El | null = el; e; e = e.parentElement) if (e.hidden || style(e).display === "none") return false;
  return true;
};
const rows = () => all("#groups [data-group]");
const row = (g: string) => q(`#groups [data-group="${g}"]`)!;
const turns = () => page.requests.filter((r) => r.path === "/api/turn").map((r) => r.body as Turn);
const go = async (hash: string) => { page.window.location.hash = hash; await page.settle(); };

describe("C1: on a desktop, every group row is one row: the name and its line on the left, the chevron on the right", () => {
  it.each([["train"], ["practice"]])("on %s", async (side) => {
    await open({ side, width: 1280 });
    expect(rows().length).toBeGreaterThan(0);
    for (const r of rows()) {
      expect(style(r).flexDirection).toBe("row");
      expect(style(r).alignItems).toBe("center");
      expect(r.querySelector(".text .name")).not.toBeNull();
    }
  });
});

describe("C2: on Practice, the groups are one list, each row its name and topic count", () => {
  it.each([[390], [1280]])("at %i wide", async (width) => {
    await open({ side: "practice", width });
    expect(q("#groups")!.getAttribute("class")).toContain("group-list");
    const line = (g: string) => [words(row(g).querySelector(".name")), words(row(g).querySelector(".sub"))];
    expect(line("islam")).toEqual(["Islam", "2 topics"]);
    expect(line("atheism")).toEqual(["Atheism", "1 topic"]);
  });

  it("shows no Find a group box while there are fewer than eight groups", async () => {
    await open({ side: "practice", width: 390 });
    expect(rows()).toHaveLength(GROUP_IDS.length);
    expect(GROUP_IDS.length).toBeLessThan(8);
    expect(shown(q("#find"))).toBe(false);
  });
});

describe("C3: on a phone, a group opens its own page", () => {
  it("opens the group's page, with its name as the heading, focused, its topics, Any topic chosen, and Start practice", async () => {
    await open({ side: "practice", width: 390 });
    row("islam").click();
    await page.settle();
    expect(page.window.location.hash).toBe("#practice/islam");
    expect(shown(q("#page"))).toBe(true);
    expect(shown(q("#choose"))).toBe(false);
    const h1 = q("#page h1")!;
    expect(words(h1)).toBe("Islam");
    expect(page.document.activeElement as unknown).toBe(h1);
    expect(all('#page input[name="topic"]').map((r) => ({ name: words(r.parentElement), checked: r.checked }))).toEqual([
      { name: "Any topic (surprise me)", checked: true },
      { name: "Was the Bible changed?", checked: false },
      { name: "Was Jesus crucified?", checked: false },
    ]);
    expect(shown(q("#page #start-practice"))).toBe(true);
    expect(words(q("#page"))).toContain("Nothing here counts toward your training.");
  });

  it("keeps Start practice in a bar held at the foot of the screen, naming the group and the topic chosen", async () => {
    await open({ side: "practice", width: 390, hash: "#practice/islam" });
    const bar = q("#page .action-bar")!;
    expect(style(bar).position).toBe("sticky");
    expect(bar.querySelector("#start-practice")).not.toBeNull();
    expect(words(bar.querySelector(".what"))).toBe("Islam · Any topic");
    all('#page input[name="topic"]').find((r) => words(r.parentElement) === "Was Jesus crucified?")!.click();
    await page.settle();
    expect(words(q("#page .action-bar .what"))).toBe("Islam · Was Jesus crucified?");
  });

  it("starts a practice conversation with the group and the topic chosen", async () => {
    await open({ side: "practice", width: 390, hash: "#practice/islam" });
    all('#page input[name="topic"]').find((r) => words(r.parentElement) === "Was Jesus crucified?")!.click();
    await page.settle();
    q("#start-practice")!.click();
    await page.settle();
    expect(turns()[0]).toMatchObject({ group: "islam", practice: { topic: "crucifixion" } });
    expect(shown(q("#live"))).toBe(true);
  });

  it("goes back to the list with focus on the group it came from", async () => {
    await open({ side: "practice", width: 390 });
    row("atheism").click();
    await page.settle();
    expect(words(q("#page .back"))).toBe("Home");
    q("#page .back")!.click();
    await page.settle();
    expect(shown(q("#choose"))).toBe(true);
    expect(page.document.activeElement as unknown).toBe(row("atheism"));
  });
});

describe("C4: on a desktop, the pane stays in view beside the list, its topics scrolling inside it", () => {
  it("holds the pane in place, with the topics in a scrolling part and Start practice at its foot, naming the choice", async () => {
    await open({ side: "practice", width: 1280 });
    const pane = q("#pane")!;
    expect(style(pane).position).toBe("sticky");
    expect(style(pane.querySelector(".pane-scroll")).overflowY).toBe("auto");
    expect(pane.querySelector(".pane-scroll input[name=\"topic\"]")).not.toBeNull();
    expect(pane.querySelector(".action-bar #start-practice")).not.toBeNull();
    expect(words(pane.querySelector(".action-bar .what"))).toBe("Islam · Any topic");
  });

  it("opens a group's address in the pane, on the Practice side, not as a page of its own", async () => {
    await open({ side: "train", width: 1280, hash: "#practice/atheism" });
    expect(shown(q("#choose"))).toBe(true);
    expect(shown(q("#page"))).toBe(false);
    expect(words(q("#pane h2"))).toBe("Atheism");
    expect(row("atheism").getAttribute("aria-current")).toBe("true");
  });
});
