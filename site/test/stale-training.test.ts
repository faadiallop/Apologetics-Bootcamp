import { afterEach, describe, expect, it } from "vitest";
import { held, json, openPage, type OpenedPage } from "./page-harness";

let page: OpenedPage;
afterEach(() => page?.close());

describe("a training that is no longer the current one", () => {
  it("C1: stops once a second training begins: no further request to the site, no change on the screen", async () => {
    const turns: ReturnType<typeof held>[] = [];
    page = await openPage(
      (request) => {
        if (request.path === "/api/cards") return json({ groups: {} });
        if (request.path === "/api/status") return json({});
        const turn = held();
        turns.push(turn);
        return turn.response;
      },
      { hash: "#path/islam", stored: { "invite-code": "invited" } },
    );

    page.click('[data-act="start"]');
    await page.settle();
    expect(turns).toHaveLength(1);
    page.click('[data-act="start"]');
    await page.settle();
    expect(turns).toHaveLength(2);

    const requestsBefore = page.requests.length;
    const screenBefore = page.document.body.innerHTML;
    turns[0].answer(json({ session_id: "first", reply: "Words from the first training." }));
    await page.settle();

    expect(page.requests).toHaveLength(requestsBefore);
    expect(page.document.body.innerHTML).toBe(screenBefore);
  });
});
