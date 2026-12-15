import { afterEach, describe, expect, it } from "vitest";
import { held, json, openPage, type OpenedPage } from "./page-harness";

const DAY_MS = 86_400_000;

let page: OpenedPage;
afterEach(() => page?.close());

async function resumes(status: Record<string, unknown>, savedDaysAgo: number): Promise<boolean> {
  page = await openPage(
    (request) => {
      if (request.path === "/api/cards") return json({ groups: {} });
      if (request.path === "/api/status") return json(status);
      if (request.path.startsWith("/api/session")) return json({});
      return held().response;
    },
    {
      hash: "#path/islam",
      stored: {
        "invite-code": "invited",
        sessions: JSON.stringify({ islam: { id: "kept-conversation", at: Date.now() - savedDaysAgo * DAY_MS } }),
      },
    },
  );
  page.click('[data-act="start"]');
  await page.settle();
  const turn = page.requests.find((r) => r.path === "/api/turn");
  if (!turn) throw new Error("the training sent no turn");
  return (turn.body as { session_id: unknown }).session_id === "kept-conversation";
}

describe("how long the page keeps a conversation's id", () => {
  it("C2: with a status of 14 days, resumes an id saved 12 days ago", async () => {
    expect(await resumes({ keep_conversations_days: 14 }, 12)).toBe(true);
  });

  it("C2: with a status of 14 days, does not resume an id saved 14 days ago", async () => {
    expect(await resumes({ keep_conversations_days: 14 }, 14)).toBe(false);
  });

  it("C2: with a status of 14 days, does not resume an id saved 13.5 days ago, a day less being the margin", async () => {
    expect(await resumes({ keep_conversations_days: 14 }, 13.5)).toBe(false);
  });

  it("C2: with a status of 30 days, resumes an id saved 20 days ago", async () => {
    expect(await resumes({ keep_conversations_days: 30 }, 20)).toBe(true);
  });

  it("C2: with a status that says conversations are kept for good, resumes an id saved 400 days ago", async () => {
    expect(await resumes({ keep_conversations_days: null }, 400)).toBe(true);
  });

  it("C3: with no limit in the status, resumes an id saved 12.9 days ago", async () => {
    expect(await resumes({}, 12.9)).toBe(true);
  });

  it("C3: with no limit in the status, does not resume an id saved 13.1 days ago", async () => {
    expect(await resumes({}, 13.1)).toBe(false);
  });
});
