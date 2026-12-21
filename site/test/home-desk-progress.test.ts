import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage, type SiteRequest } from "./page-harness";

// Blueprint 349, T2 (#351), D5: on a desktop, a group's path, milestones, tactic board and last round open in
// home's pane, beside the side menu and the group list; on a phone they stay full pages.

let page: OpenedPage;
afterEach(() => page?.close());

const DESK = 1280;
const PHONE = 390;
const tactic = (id: string, status: string, hits: number, chances: number) => ({ id, status, hits, chances, passes_in_row: status === "cleared" ? 2 : 0, passes_needed: 2 });
// Islam is drilling: the gathering cleared, the rescues hard, the steamroller drilling; one round coached, not a pass.
const ISLAM = {
  v: 1, group: "islam", stage: "method", beginner: true, next: "The rescues drill again.", started_at: "2026-11-02",
  lessons: [{ id: "argument", passes_in_row: 2, passes_needed: 2 }],
  tactics: [tactic("gather", "cleared", 5, 5), tactic("rescues", "hard", 1, 4), tactic("steamroller", "drilling", 3, 5)],
  hard_tactics: ["rescues"],
  personas: [{ level: 1, passed: true }, { level: 2, passed: false }, { level: 3, passed: false }], milestones: {},
  last_round: {
    date: "2026-12-15", drill: "rescues", round_in_drill: 2, counts: [{ id: "rescues", hits: 1, chances: 4 }],
    knowledge: 6, wisdom: 5, character: 7, overall: 6, passed: false, done_well: "You asked before you answered.", to_change: null,
  },
};
// Atheism has a card too, saved before Islam's, so Continue training resumes Islam and an Atheism address must
// choose Atheism's row itself.
const ATHEISM = { ...ISLAM, group: "atheism", next: null, tactics: [], hard_tactics: [], last_round: null };
const STATUS = { sittings_left: { today: 2, month: 30 }, sittings_a_day: 2, practice_topics: {} };

async function open(hash: string, width: number) {
  page = await openPage(
    (r: SiteRequest) => {
      if (r.path === "/api/cards") return json({ groups: { islam: { fields: ISLAM, saved_at: 5, last_turn_at: 5 }, atheism: { fields: ATHEISM, saved_at: 3, last_turn_at: 3 } } });
      if (r.path === "/api/status") return json(STATUS);
      return json({});
    },
    // He last used the Practice side, so the progress views must put the side menu on Training themselves.
    { hash, stored: { "invite-code": "invited", "home-side": "practice" }, width },
  );
}

type El = {
  textContent: string | null; hidden: boolean; parentElement: El | null; tagName: string; firstElementChild: El | null;
  click(): void; getAttribute(name: string): string | null; querySelector(selector: string): El | null; querySelectorAll(selector: string): El[];
};
const q = (selector: string) => page.document.querySelector(selector) as unknown as El | null;
const all = (selector: string, root?: El | null) => [...((root ?? page.document) as unknown as El).querySelectorAll(selector)] as unknown as El[];
const words = (el: El | null) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const shown = (el: El | null) => {
  if (!el) return false;
  for (let e: El | null = el; e; e = e.parentElement) if (e.hidden || page.window.getComputedStyle(e as never).display === "none") return false;
  return true;
};
const pane = () => q("#pane");
const paneHeading = () => words(pane()?.querySelector("h2") ?? null);
const sideOn = () => words(all("#side button").find((b) => b.getAttribute("aria-current") === "page") ?? null);
const chosenRows = () => all("#groups [data-group]").filter((r) => r.getAttribute("aria-current") === "true").map((r) => r.getAttribute("data-group"));
const firstInPane = () => {
  const first = pane()?.firstElementChild ?? null;
  return { tag: first?.tagName.toLowerCase(), text: words(first), href: first?.getAttribute("href") };
};
// The milestones' stones as the pane shows them, top first: each stone's name and the rest of its words.
const stones = () => all("#pane section.stone").map((s) => {
  const name = words(s.querySelector("h3"));
  return { name, rest: words(s).slice(name.length).trim() };
});
// Each member of Street ready: its name and its state, read from their own spans.
const members = () => all("#pane section.stone .member").map((m) => all("span", m).map(words).filter(Boolean).join(" — "));
const tacticNames = () => all("#pane li.tactic").map((li) => words(li.querySelector(".top span")));
const follow = async (el: El | null) => { el!.click(); await page.settle(); };
const filterButton = (name: string) => all("#pane [data-act=filter]").find((b) => words(b) === name) ?? null;

// Home, as it shows a progress view in its pane: the side menu on Training and the group's row chosen, alone.
function expectHomeWithPane(group = "islam") {
  expect(shown(q("#choose"))).toBe(true);
  expect(shown(q("#page"))).toBe(false);
  expect(shown(q("#side"))).toBe(true);
  expect(sideOn()).toBe("Training");
  expect(chosenRows()).toEqual([group]);
  expect(shown(pane())).toBe(true);
}

describe("C13: at desktop width a group's milestones open in home's pane, with a link to the path", () => {
  it("shows the milestones in the pane; Your path opens the path there; going back returns to the milestones", async () => {
    await open("#milestones/islam", DESK);
    expectHomeWithPane();
    expect(paneHeading()).toBe("From trainee to trainer");
    expect(firstInPane()).toEqual({ tag: "a", text: "Your path", href: "#path/islam" });
    // The milestones themselves, as the full page shows them for Islam: Street ready in progress with the first
    // member passed and the second up next, Capable and Master still ahead, and the day the trainee started.
    expect(stones().map((s) => s.name)).toEqual(["Master", "Capable", "Street ready", "Trainee"]);
    expect(stones()[2].rest).toMatch(/^In progress/);
    expect(members()).toEqual(["Member 1 · gentle — Passed", "Member 2 · firmer — Up next", "Member 3 · hardest — Locked"]);
    expect(stones()[3].rest).toMatch(/^Started (2 Nov|Nov 2)$/);

    await follow(pane()!.firstElementChild);
    expect(page.window.location.hash).toBe("#path/islam");
    expectHomeWithPane();
    expect(paneHeading()).toBe("Your path");

    page.window.history.back();
    await page.settle();
    expect(page.window.location.hash).toBe("#milestones/islam");
    expectHomeWithPane();
    expect(paneHeading()).toBe("From trainee to trainer");
  });
});

describe("C14: at desktop width the tactic board and the last round open in the pane the same way", () => {
  it("shows the tactic board in the pane, and its All, Hard and Cleared filter works there", async () => {
    await open("#tactics/islam", DESK);
    expectHomeWithPane();
    expect(paneHeading()).toBe("Tactic board");
    expect(firstInPane()).toEqual({ tag: "a", text: "Your path", href: "#path/islam" });
    // All shows every tactic, the untaught ones too; Hard only the rescues; Cleared only the gathering.
    const every = tacticNames();
    expect(every).toEqual(expect.arrayContaining(["Gather", "The rescues", "Steamroller"]));
    expect(every.length).toBeGreaterThan(3);

    await follow(filterButton("Hard"));
    expect(shown(pane())).toBe(true);
    expect(tacticNames()).toEqual(["The rescues"]);
    expect(filterButton("Hard")!.getAttribute("aria-pressed")).toBe("true");

    await follow(filterButton("Cleared"));
    expect(tacticNames()).toEqual(["Gather"]);

    await follow(filterButton("All"));
    expect(tacticNames()).toEqual(every);
  });

  it("shows the last round in the pane, starting with a link back to the path", async () => {
    await open("#round/islam", DESK);
    expectHomeWithPane();
    expect(paneHeading()).toBe("Not a pass yet");
    expect(firstInPane()).toEqual({ tag: "a", text: "Your path", href: "#path/islam" });
    // The round itself, as its full page shows it for Islam: the overall score, the passes in a row at the drill,
    // the three scores, the rescues' count, and what was done well.
    expect(words(pane()!.querySelector(".score"))).toBe("6");
    expect(words(pane()!.querySelector(".score")?.parentElement ?? null)).toMatch(/^6\s*out of 10$/);
    expect(words(pane())).toContain("Passes in a row: 0 of 2");
    expect(all("#pane .scores [role=img]").map((b) => b.getAttribute("aria-label"))).toEqual(["Knowledge: 6 out of 10", "Wisdom: 5 out of 10", "Character: 7 out of 10"]);
    expect(words(pane())).toContain("1 of 4 chances");
    const doneWell = all("#pane section").find((s) => words(s.querySelector("h3")) === "Done well") ?? null;
    expect(words(doneWell?.querySelector("p") ?? null)).toBe("You asked before you answered.");
  });

  it("chooses the row of the group the address names, not the group Continue training resumes", async () => {
    await open("#tactics/atheism", DESK);
    expectHomeWithPane("atheism");
    expect(paneHeading()).toBe("Tactic board");
    expect(firstInPane()).toEqual({ tag: "a", text: "Your path", href: "#path/atheism" });
  });
});

describe("C15: at phone width the progress addresses open full pages, with no pane", () => {
  for (const [hash, title] of [
    ["#path/islam", "Your path"],
    ["#milestones/islam", "From trainee to trainer"],
    ["#tactics/islam", "Tactic board"],
    ["#round/islam", "Not a pass yet"],
  ]) {
    it(`${hash} opens its full page`, async () => {
      await open(hash, PHONE);
      expect(shown(q("#page"))).toBe(true);
      expect(words(q("#page h1"))).toBe(title);
      expect(shown(q("#choose"))).toBe(false);
      expect(shown(pane())).toBe(false);
    });
  }
});
