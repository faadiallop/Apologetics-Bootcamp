import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

let page: OpenedPage;
afterEach(() => page?.close());

const tactic = (id: string, status: string) => ({ id, status, hits: 0, chances: 0, passes_in_row: status === "cleared" ? 2 : 1, passes_needed: 2 });

describe("the path screen lists the tactic in hand first, as the progress panel does", () => {
  it("puts the tactic being drilled at the top and the cleared ones last, latest first, leaving tactics not yet taught to the full list", async () => {
    const fields = {
      v: 1, group: "islam", stage: "method", beginner: false, personas: [], milestones: {}, hard_tactics: [],
      lessons: [{ id: "argument", passes_in_row: 2, passes_needed: 2 }],
      stopped_in: { kind: "drill", id: "rescues", progress: "part_way" },
      tactics: [tactic("gather", "cleared"), tactic("burden_of_proof", "cleared"), tactic("rescues", "drilling"), tactic("staying_on_topic", "cleared"), tactic("steamroller", "not_taught")],
    };
    page = await openPage(
      (r) => (r.path === "/api/cards" ? json({ groups: { islam: { saved_at: "2026-12-15T10:00:00Z", fields } } }) : json({})),
      { hash: "#path/islam", stored: { "invite-code": "invited" } },
    );
    const names = [...page.document.querySelectorAll(".rows .row > span:first-child")].map((s) => s.textContent);
    expect(names).toEqual(["The rescues", "Staying on topic", "Burden of proof", "Gather"]);
  });

  it("shows only the tactic in hand, leaving any other unfinished one to the full list", async () => {
    const fields = {
      v: 1, group: "islam", stage: "method", beginner: false, personas: [], milestones: {}, hard_tactics: ["burden_of_proof", "steamroller"],
      lessons: [{ id: "argument", passes_in_row: 2, passes_needed: 2 }],
      stopped_in: { kind: "drill", id: "burden_of_proof", progress: "part_way" },
      tactics: [tactic("gather", "cleared"), tactic("burden_of_proof", "hard"), tactic("rescues", "drilling"), tactic("steamroller", "hard")],
    };
    page = await openPage(
      (r) => (r.path === "/api/cards" ? json({ groups: { islam: { saved_at: "2026-12-15T10:00:00Z", fields } } }) : json({})),
      { hash: "#path/islam", stored: { "invite-code": "invited" } },
    );
    const names = [...page.document.querySelectorAll(".rows .row > span:first-child")].map((s) => s.textContent);
    expect(names).toEqual(["Burden of proof", "Gather"]);
  });
});
