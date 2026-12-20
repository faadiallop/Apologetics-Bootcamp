import { afterEach, describe, expect, it } from "vitest";
import { json, openPage, type OpenedPage, type SiteRequest } from "./page-harness";

// Blueprint 349, T1 (#350): the reset confirmation's two buttons come in one order
// on a wide screen and the other on a phone. The site's screen check runs at phone
// width, so this pins the desktop order too.

let page: OpenedPage;
afterEach(() => page?.close());

const STATUS = { sittings_left: { today: 2, month: 30 }, sittings_a_day: 2 };
const CARDS = { islam: { fields: { stage: "know_them", next: "What they believe, from the start." }, saved_at: 1, last_turn_at: 1 } };

async function buttons(width: number) {
  page = await openPage(
    (r: SiteRequest) => {
      if (r.path === "/api/cards") return json({ groups: CARDS });
      if (r.path === "/api/status") return json(STATUS);
      return json({});
    },
    { hash: "#reset/islam", stored: { "invite-code": "invited", "home-side": "train" }, width },
  );
  await page.settle();
  expect(page.document.querySelector("#confirm-word")).not.toBeNull();
  return [...page.document.querySelectorAll("#page .foot .btn")].map((b) => b.textContent?.replace(/\s+/g, " ").trim());
}

describe("the reset confirmation's buttons, by width", () => {
  it("at 1280 pixels reads Keep my progress, then Reset this group", async () => {
    expect(await buttons(1280)).toEqual(["Keep my progress", "Reset this group"]);
  });
  it("at 390 pixels reads Reset this group, then Keep my progress", async () => {
    expect(await buttons(390)).toEqual(["Reset this group", "Keep my progress"]);
  });
});
