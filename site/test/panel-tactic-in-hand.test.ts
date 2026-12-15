import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

// The progress panel lists the method's tactics as the path screen does: the one in hand, then the cleared ones.
// A second hard tactic, one being drilled but not in hand, and those not yet taught are left to "All 9 tactics".

let page: OpenedPage;
afterEach(() => page?.close());

const tactic = (id: string, status: string) => ({ id, status, hits: 0, chances: 0, passes_in_row: status === "cleared" ? 2 : 1, passes_needed: 2 });

describe("the progress panel shows only the tactic in hand, then the cleared ones", () => {
  it("leaves any other unfinished tactic off the list", async () => {
    const fields = {
      v: 1, group: "islam", stage: "method", beginner: false, personas: [], milestones: {}, hard_tactics: ["burden_of_proof", "steamroller"],
      lessons: [{ id: "argument", passes_in_row: 2, passes_needed: 2 }],
      stopped_in: { kind: "drill", id: "burden_of_proof", progress: "part_way" },
      tactics: [tactic("gather", "cleared"), tactic("burden_of_proof", "hard"), tactic("rescues", "drilling"), tactic("steamroller", "hard"), tactic("staying_on_topic", "cleared")],
    };
    page = await openPage(
      (r) => r.path === "/api/cards" ? json({ groups: { islam: { saved_at: "2026-12-15T10:00:00Z", fields } } })
        : r.path === "/api/turn" ? json({ session_id: "s1", reply: "Welcome back." }) : json({}),
      { hash: "#path/islam", stored: { "invite-code": "invited" } },
    );
    page.click("[data-act='start']");
    await page.settle();
    page.click("#progress-toggle");
    await page.settle();
    const names = [...page.document.querySelectorAll("#panel-body .rows .row span:first-child")].map((s) => s.textContent);
    expect(names.slice(0, 3)).toEqual(["Burden of proof", "Staying on topic", "Gather"]);
    expect(names).not.toContain("The rescues");
    expect(names).not.toContain("Steamroller");
  });
});
