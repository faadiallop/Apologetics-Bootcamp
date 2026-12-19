import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

// The owner's local run of Dec 19: on reaching the method for a new group, with no tactic yet taught, the
// progress panel showed the stage and the street ready line and nothing of the method itself.

let page: OpenedPage;
afterEach(() => page?.close());

const tactic = (id: string, status: string) => ({ id, status, hits: 0, chances: 0, passes_in_row: status === "cleared" ? 2 : 0, passes_needed: 2 });

async function rows(tactics: object[], stopped: string) {
  const fields = {
    v: 1, group: "icon-veneration", stage: "method", beginner: true, personas: [], milestones: {}, hard_tactics: [],
    lessons: [{ id: "argument", passes_in_row: 2, passes_needed: 2 }],
    stopped_in: { kind: "drill", id: stopped, progress: "not_started" }, tactics,
  };
  page = await openPage(
    (r) => r.path === "/api/cards" ? json({ groups: { "icon-veneration": { saved_at: "2026-12-19T10:00:00Z", fields } } })
      : r.path === "/api/turn" ? json({ session_id: "s1", reply: "Welcome back." }) : json({}),
    { hash: "#path/icon-veneration", stored: { "invite-code": "invited" } },
  );
  page.click("[data-act='start']");
  await page.settle();
  page.click("#progress-toggle");
  await page.settle();
  return [...page.document.querySelectorAll("#panel-body .rows .row")].map((r) => [...r.children].map((c) => c.textContent).join(" | "));
}

describe("the progress panel, in the method with no tactic in hand", () => {
  it("names the first tactic as next when none is taught yet", async () => {
    expect((await rows(["gather", "burden_of_proof"].map((id) => tactic(id, "not_taught")), "gather"))[0]).toBe("Gather | Up next");
  });

  it("names the first tactic not cleared as next, above the cleared ones", async () => {
    const shown = await rows([tactic("gather", "cleared"), tactic("burden_of_proof", "not_taught")], "burden_of_proof");
    expect(shown.slice(0, 2)).toEqual(["Burden of proof | Up next", "Gather | Cleared"]);
    // The same two counts the last stage's panel ends on.
    expect(shown.slice(-2)).toEqual(["Tactics | 1 of 9 cleared", "Street ready | 0 of 3 members passed"]);
  });
});
