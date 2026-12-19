import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

// In the Dec 19 local run, the round screen after a full conversation offered "Same drill again",
// though a full conversation is not a drill.

let page: OpenedPage;
afterEach(() => page?.close());

async function roundScreen(drill: string) {
  const fields = {
    v: 1, group: "islam", stage: "turn_to_christ", beginner: true, personas: [], milestones: {}, hard_tactics: [], lessons: [], tactics: [],
    stopped_in: { kind: "drill", id: "bridge", progress: "part_way" },
    last_round: {
      date: "2026-12-19", drill, round_in_drill: 3, counts: [],
      knowledge: 7, wisdom: 6, character: 8, overall: 7, passed: false, done_well: "You kept him to one point.", to_change: null,
    },
  };
  page = await openPage(
    (r) => (r.path === "/api/cards" ? json({ groups: { islam: { saved_at: "2026-12-19T10:00:00Z", fields } } }) : json({})),
    { hash: "#round/islam", stored: { "invite-code": "invited" } },
  );
}

const again = () => page.document.querySelector('.actions [data-act="again"]')!.textContent!.trim();

describe("the round screen's button for another round", () => {
  it("offers another conversation after a full conversation", async () => {
    await roundScreen("full_conversation");
    expect(again()).toBe("Another conversation");
  });

  it("still offers the same drill again after a drill", async () => {
    await roundScreen("bridge");
    expect(again()).toBe("Same drill again");
  });
});
