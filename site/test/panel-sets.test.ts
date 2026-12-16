import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

// Blueprint 311, T2: the progress panel shows the rounds of each set of a set-counted tactic.

let page: OpenedPage;
afterEach(() => page?.close());

// The rounds of the Dec 14-15 session: Set 1 X O O, Set 2 O O X, Set 3 O X and one to come.
const FLAWS = [false, true, true, true, true, false, true, false];

const tactic = (id: string, status: string, extra: Record<string, unknown> = {}) =>
  ({ id, status, hits: 0, chances: 0, passes_in_row: 1, passes_needed: 2, sets_in_row: null, ...extra });
const flaws = (status: string, results: boolean[], sets: number) =>
  tactic("finding_the_flaws", status, { passes_in_row: 0, passes_needed: 3, sets_in_row: sets, results });

async function panelWith(tactics: unknown[], hard: string[] = []) {
  const fields = { v: 1, group: "islam", stage: "method", beginner: false, personas: [], milestones: {}, hard_tactics: hard, lessons: [], tactics };
  page = await openPage(
    (r) => r.path === "/api/cards" ? json({ groups: { islam: { saved_at: "2026-12-15T10:00:00Z", fields } } })
      : r.path === "/api/turn" ? json({ session_id: "s1", reply: "Welcome back." }) : json({}),
    { hash: "#path/islam", stored: { "invite-code": "invited" } },
  );
  page.click("[data-act='start']");
  await page.settle();
  page.click("#progress-toggle");
  await page.settle();
  return page.document.querySelector("#panel-body")! as OpenedPage["document"]["body"];
}
const rowOf = (panel: OpenedPage["document"]["body"], name: string) =>
  [...panel.querySelectorAll(".rows .row")].find((r) => r.querySelector("span")?.textContent === name)!;

const inSession = [tactic("gather", "cleared"), flaws("drilling", FLAWS, 2)];

describe("C8: the panel shows each set of Finding the flaws on a line of its own", () => {
  it("reads Set 3, round 3 of 3 and 2 of 3 sets passed", async () => {
    const row = rowOf(await panelWith(inSession), "Finding the flaws");
    expect(row.textContent).toContain("Set 3 · round 3 of 3");
    expect(row.textContent).toContain("2 of 3 sets passed");
  });

  it("shows three set lines, one above the other, as X O O, O O X and O X and a dot", async () => {
    const row = rowOf(await panelWith(inSession), "Finding the flaws");
    const lines = [...row.querySelectorAll(".setline")];
    expect(lines.length).toBe(3);
    const marks = lines.map((l) => [...l.querySelectorAll(".m")].map((m) => m.textContent));
    expect(marks).toEqual([["X", "O", "O"], ["O", "O", "X"], ["O", "X", "·"]]);
  });

  it("makes the O's green and the X's red", async () => {
    const row = rowOf(await panelWith(inSession), "Finding the flaws");
    const style = page.window.getComputedStyle.bind(page.window);
    for (const m of row.querySelectorAll(".m")) {
      const colour = style(m as never).color;
      if (m.textContent === "O") expect(colour).toMatch(/^(#17663a|rgb\(23, 102, 58\))$/i);
      if (m.textContent === "X") expect(colour).toMatch(/^(#b42318|rgb\(180, 35, 24\))$/i);
    }
    expect(row.querySelectorAll(".m.pass").length).toBe(5);
    expect(row.querySelectorAll(".m.fail").length).toBe(3);
  });
});

describe("C9: each mark and set can be read by a screen reader", () => {
  it("labels each mark passed, failed or to come, and each set a group named Set N", async () => {
    const row = rowOf(await panelWith(inSession), "Finding the flaws");
    const groups = [...row.querySelectorAll("[role='group']")];
    expect(groups.map((g) => g.getAttribute("aria-label"))).toEqual(["Set 1", "Set 2", "Set 3"]);
    const labels = [...groups[0].querySelectorAll(".m")].map((m) => m.getAttribute("aria-label"));
    expect(labels).toEqual(["failed", "passed", "passed"]);
    expect([...groups[2].querySelectorAll(".m")].map((m) => m.getAttribute("aria-label"))).toEqual(["passed", "failed", "to come"]);
  });
});

describe("C11: a tactic marked hard looks like the panel's other rows", () => {
  it("has no hard background and no hard text colour in the panel", async () => {
    const panel = await panelWith([tactic("gather", "cleared"), tactic("rescues", "hard")], ["rescues"]);
    const row = rowOf(panel, "The rescues");
    expect(row.textContent).toContain("Hard · 1 of 2");
    expect(row.classList.contains("hard")).toBe(false);
    expect(row.outerHTML).not.toContain("hard-ink");
    expect(row.outerHTML).not.toContain("hard-bg");
  });

  it("also holds for a set-counted tactic marked hard", async () => {
    const row = rowOf(await panelWith([flaws("hard", FLAWS, 2)], ["finding_the_flaws"]), "Finding the flaws");
    expect(row.classList.contains("hard")).toBe(false);
    expect(row.outerHTML).not.toContain("hard-ink");
  });
});

describe("C12: a cleared Finding the flaws shows no sets", () => {
  it("reads Cleared with no set lines or marks", async () => {
    const results = [true, true, false, true, true, false, true, true, false];
    const row = rowOf(await panelWith([flaws("cleared", results, 3)]), "Finding the flaws");
    expect(row.textContent).toContain("Cleared");
    expect(row.querySelectorAll(".setline, .m, [role='group']").length).toBe(0);
    expect(row.textContent).not.toContain("round");
  });
});

// Blueprint 322, T2: Experts and facts counts rounds in a row, so its row shows no sets.
describe("Blueprint 322, C6: the panel's Experts and facts row reads N of 2 in a row, or Cleared, with no sets", () => {
  const experts = (status: string, results: boolean[], inRow: number) =>
    tactic("experts_and_facts", status, { passes_in_row: inRow, passes_needed: 2, sets_in_row: null, results });

  it("reads 1 of 2 in a row with no set lines or marks", async () => {
    const row = rowOf(await panelWith([tactic("gather", "cleared"), experts("drilling", [true, false, true], 1)]), "Experts and facts");
    expect(row.textContent).toContain("1 of 2 in a row");
    expect(row.querySelectorAll(".setline, .m, [role='group']").length).toBe(0);
    expect(row.textContent).not.toContain("Set");
  });

  it("reads Cleared with no set lines or marks", async () => {
    const row = rowOf(await panelWith([experts("cleared", [false, true, true], 2)]), "Experts and facts");
    expect(row.textContent).toContain("Cleared");
    expect(row.textContent).not.toContain("in a row");
    expect(row.querySelectorAll(".setline, .m, [role='group']").length).toBe(0);
  });
});
