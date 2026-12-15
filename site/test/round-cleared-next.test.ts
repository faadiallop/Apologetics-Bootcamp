import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

// In the Dec 15 local run, "Same drill again" on the round screen sent the coach back to the rescues
// after they were cleared, when he had already begun the steamroller lesson.

let page: OpenedPage;
afterEach(() => page?.close());

type Turn = { session_id: string | null; text: string; resume?: boolean; again?: boolean };

const tactic = (id: string, status: string) => ({ id, status, hits: 5, chances: 5, passes_in_row: status === "cleared" ? 2 : 1, passes_needed: 2 });
const fieldsAfter = (rescues: string) => ({
  v: 1, group: "islam", stage: "method", beginner: true, personas: [], milestones: {}, hard_tactics: [],
  lessons: [{ id: "argument", passes_in_row: 2, passes_needed: 2 }],
  stopped_in: rescues === "cleared" ? { kind: "lesson", id: "steamroller", progress: "check_pending" } : { kind: "drill", id: "rescues", progress: "part_way" },
  tactics: [tactic("gather", "cleared"), tactic("rescues", rescues), tactic("steamroller", rescues === "cleared" ? "drilling" : "not_taught")],
  last_round: {
    date: "2026-12-15", drill: "rescues", round_in_drill: 2, counts: [{ id: "rescues", hits: 4, chances: 5 }],
    knowledge: 8, wisdom: 8, character: 8, overall: 8, passed: true, done_well: "You took on no burden.", to_change: null,
  },
});

// Opens the round screen of the rescues, with the session of the day kept on the device, and returns
// what the page sends the site for the coach's next turn.
async function roundScreen(rescues: "cleared" | "drilling", kept = true) {
  const turns: Turn[] = [];
  page = await openPage(
    (r) => {
      if (r.path === "/api/cards") return json({ groups: { islam: { saved_at: "2026-12-15T10:00:00Z", fields: fieldsAfter(rescues) } } });
      if (r.path === "/api/turn") { turns.push(r.body as Turn); return json({ session_id: "s1", reply: "So if a man cuts in on you the first time, what do you say?" }); }
      return json({});
    },
    { hash: "#round/islam", stored: { "invite-code": "invited", ...(kept ? { sessions: JSON.stringify({ islam: { id: "s1", at: Date.now() } }) } : {}) } },
  );
  const w = page.window as unknown as Record<string, any>;
  w.TextDecoderStream = (globalThis as unknown as { TextDecoderStream: unknown }).TextDecoderStream;
  w.AudioContext = class { audioWorklet = { addModule: async () => {} }; resume = async () => {}; close = async () => {}; };
  w.navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
  return turns;
}

const buttons = () => [...page.document.querySelectorAll(".actions .btn")].map((b) => ({ label: b.textContent!.trim(), primary: b.classList.contains("primary"), act: b.getAttribute("data-act") }));

async function press(label: string) {
  const all = [...page.document.querySelectorAll(".actions .btn")] as unknown as { textContent: string; click(): void }[];
  const button = all.find((b) => b.textContent.trim() === label);
  if (!button) throw new Error(`no button labelled ${label}`);
  button.click();
  await page.settle();
}

describe("the round screen after a drill is cleared", () => {
  it("offers the way on as its main button, and the same drill again as a second choice", async () => {
    await roundScreen("cleared");
    expect(buttons().filter((b) => b.act)).toEqual([
      { label: "Same drill again", primary: false, act: "again" },
      { label: "Pick up where you left off", primary: true, act: "start" },
    ]);
  });

  it("takes the coach on from where the session stopped, not back to the cleared drill", async () => {
    const turns = await roundScreen("cleared");
    await press("Pick up where you left off");
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({ session_id: "s1", resume: true });
    expect(turns[0].again).toBeUndefined();
  });

  it("starts a session from his card when the day's session is no longer kept, still not asking for the same drill", async () => {
    const turns = await roundScreen("cleared", false);
    await press("Pick up where you left off");
    expect(turns).toHaveLength(1);
    expect(turns[0].session_id).toBeNull();
    expect(turns[0].again).toBeUndefined();
    expect(turns[0].text).toMatch(/I want to train to talk with Muslims/);
  });

  it("still runs the same drill again when he asks for it", async () => {
    const turns = await roundScreen("cleared");
    await press("Same drill again");
    expect(turns[0]).toMatchObject({ session_id: "s1", resume: true, again: true });
  });
});

describe("the round screen while the drill is not yet cleared", () => {
  it("keeps the same drill again as its main button, with no other way on", async () => {
    const turns = await roundScreen("drilling");
    expect(buttons().filter((b) => b.act)).toEqual([{ label: "Same drill again", primary: true, act: "again" }]);
    await press("Same drill again");
    expect(turns[0]).toMatchObject({ again: true });
  });
});
