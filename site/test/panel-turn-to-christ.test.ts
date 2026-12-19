import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

// The owner's local run of Dec 19: in the last stage the panel showed only the cleared tactics, and one
// line for street ready at the bottom. He chose the version that leads with street ready.

let page: OpenedPage;
afterEach(() => page?.close());

const tactic = (id: string) => ({ id, status: "cleared", hits: 2, chances: 2, passes_in_row: 2, passes_needed: 2 });
const card = (bridge: object, personas: boolean[], more: object = {}) => ({
  v: 1, group: "islam", stage: "turn_to_christ", beginner: true, lessons: [], hard_tactics: [], milestones: {},
  stopped_in: { kind: "drill", id: "bridge", progress: "part_way" },
  tactics: ["gather", "burden_of_proof", "rescues"].map(tactic),
  personas: personas.map((passed, i) => ({ level: i + 1, passed })),
  bridge, ...more,
});

async function panel(fields: object) {
  page = await openPage(
    (r) => {
      if (r.path === "/api/cards") return json({ groups: { islam: { saved_at: "2026-12-19T10:00:00Z", fields } } });
      if (r.path === "/api/turn") return json({ session_id: "s1", reply: "Welcome back." });
      return json({});
    },
    { hash: "#path/islam", stored: { "invite-code": "invited" } },
  );
  const w = page.window as unknown as Record<string, any>;
  w.TextDecoderStream = (globalThis as unknown as { TextDecoderStream: unknown }).TextDecoderStream;
  w.AudioContext = class { audioWorklet = { addModule: async () => {} }; resume = async () => {}; close = async () => {}; };
  w.navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
  page.click('[data-act="start"]');
  await page.settle();
  page.click("#progress-toggle");
  await page.settle();
  const body = page.document.querySelector("#panel-body")!;
  // The words of a row or a member: its name, then what is said of it.
  const text = (el: { children: ArrayLike<{ textContent: string | null }> }) => [...(el.children as unknown as { textContent: string | null }[])].map((c) => c.textContent!.trim()).filter(Boolean).join(" ");
  return {
    rows: [...body.querySelectorAll(".row")].map(text),
    members: [...body.querySelectorAll(".street .member")].map(text),
    // What comes first under the heading: the street ready card, or the stage line.
    streetLeads: body.querySelector(".street") !== null && body.querySelector(".street")!.compareDocumentPosition(body.querySelector(".stages")!) === 4,
    chip: body.querySelector(".street .chip")?.textContent ?? null,
  };
}

describe("the progress panel in the last stage", () => {
  it("leads with street ready and its three members once he is on full conversations", async () => {
    const p = await panel(card({ gospel_in_row: 2, crossing_hits_last5: 4, full_passes: 1 }, [true, false, false]));
    expect(p.streetLeads).toBe(true);
    expect(p.chip).toBe("1 of 3 members");
    expect(p.members).toEqual(["Member 1 · gentle Passed", "Member 2 · firmer Now", "Member 3 · hardest Locked"]);
    expect(p.rows).toEqual(["Telling the gospel Done", "Crossing to Christ Done", "Full conversations Now", "Tactics 3 of 9 cleared"]);
  });

  it("shows the step in hand with its count, and keeps street ready as a line below, before full conversations", async () => {
    const p = await panel(card({ gospel_in_row: 2, crossing_hits_last5: 3, full_passes: 0 }, [false, false, false]));
    expect(p.members).toEqual([]);
    expect(p.rows).toEqual(["Telling the gospel Done", "Crossing to Christ 3 of your last 5 · 4 needed", "Full conversations Locked", "Tactics 3 of 9 cleared", "Street ready 0 of 3 members passed"]);
  });

  it("counts his gospel tellings while he is on the first step", async () => {
    const p = await panel(card({ gospel_in_row: 1, crossing_hits_last5: 0, full_passes: 0 }, [false, false, false]));
    expect(p.rows.slice(0, 3)).toEqual(["Telling the gospel 1 of 2 in a row", "Crossing to Christ Locked", "Full conversations Locked"]);
  });

  it("says street ready is reached once it is", async () => {
    const p = await panel(card({ gospel_in_row: 2, crossing_hits_last5: 4, full_passes: 3 }, [true, true, true], { milestones: { street_ready: "2026-12-19" } }));
    expect(p.chip).toMatch(/^Reached /);
    expect(p.rows[2]).toBe("Full conversations Done");
  });
});
