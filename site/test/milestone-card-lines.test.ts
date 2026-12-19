import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

// The owner's local run of Dec 19, once street ready: on the group's page the Capable line's two counts ran
// over its name, and a milestone reached was plain words, not the mark its own page gives it.

let page: OpenedPage;
afterEach(() => page?.close());

async function card() {
  const fields = {
    v: 1, group: "islam", stage: "turn_to_christ", lessons: [], hard_tactics: [], tactics: [],
    stopped_in: { kind: "drill", id: "bridge", progress: "part_way" },
    personas: [1, 2, 3].map((level) => ({ level, passed: true })),
    milestones: { street_ready: "2026-12-19", capable: null, master: null },
    bridge: { gospel_in_row: 2, crossing_hits_last5: 4, full_passes: 3 },
  };
  page = await openPage(
    (r) => (r.path === "/api/cards" ? json({ groups: { islam: { saved_at: "2026-12-19T10:00:00Z", fields } } }) : json({})),
    { hash: "#home", stored: { "invite-code": "invited" } },
  );
  await page.settle();
  // The card is on the wide screen's page for a group.
  page.window.happyDOM.setViewport({ width: 1280, height: 900 });
  page.window.location.hash = "#path/islam";
  await page.settle();
  const section = [...page.document.querySelectorAll("section")].find((s) => s.querySelector("h3")?.textContent === "Milestones")!;
  return Object.fromEntries([...section.querySelectorAll(".row")].map((r) => [r.children[0]!.textContent!, r.children[1]!]));
}

describe("the milestones card on a group's page", () => {
  it("marks a milestone reached as its own page does", async () => {
    const rows = await card();
    const chip = rows["Street ready"]!.querySelector(".chip");
    expect(chip?.textContent).toBe("Reached Dec 19");
    expect(chip?.querySelector("svg")).not.toBeNull();
  });

  it("gives Capable's two counts a line each, beside a name that keeps its width", async () => {
    const rows = await card();
    expect(rows["Capable"]!.innerHTML).toBe("0 of 9 tactics<br>0 of 3 real talks");
    expect(rows["Capable"]!.previousElementSibling!.getAttribute("style")).toContain("flex:none");
  });
});
