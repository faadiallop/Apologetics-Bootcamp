import { afterEach, describe, expect, it } from "vitest";
import { held, json, openPage, type OpenedPage } from "./page-harness";

const LOADING = "–";
const cards = {
  groups: {
    islam: { saved_at: Date.parse("2026-12-01T10:00:00Z"), last_turn_at: null, fields: { stage: "method" } },
    atheism: null,
  },
};

let page: OpenedPage;
afterEach(() => page?.close());

async function openWithCardsHeld(hash: string) {
  const cardsRequest = held();
  page = await openPage(
    (request) => (request.path === "/api/cards" ? cardsRequest.response : json({})),
    { hash, stored: { "invite-code": "invited" } },
  );
  return cardsRequest;
}

const groupState = (g: string) => {
  const item = page.document.querySelector(`#groups [data-group="${g}"]`);
  return {
    state: item?.querySelector(".state")?.textContent?.trim(),
    stageBar: item?.querySelector(".stages")?.getAttribute("aria-label"),
  };
};
const pathStageLine = () => page.document.querySelector("#page .mono")?.textContent?.trim();
const detailStageLine = () => page.document.querySelector("#detail .mono")?.textContent?.trim();

describe("C1: the cards' loading state on the screens", () => {
  it("home: shows loading for every group until the cards come, then not begun or the group's progress", async () => {
    const cardsRequest = await openWithCardsHeld("#home");

    for (const g of ["islam", "atheism", "jewish-people"]) expect(groupState(g)).toEqual({ state: LOADING, stageBar: undefined });

    cardsRequest.answer(json(cards));
    await page.settle();

    expect(groupState("atheism")).toEqual({ state: "Not started", stageBar: undefined });
    expect(groupState("jewish-people")).toEqual({ state: "Not started", stageBar: undefined });
    expect(groupState("islam").stageBar).toBe("Stage 3 of 5");
  });

  it("path of a group with a card: shows loading, then the group's stage", async () => {
    const cardsRequest = await openWithCardsHeld("#path/islam");
    expect(pathStageLine()).toBe(LOADING);

    cardsRequest.answer(json(cards));
    await page.settle();

    expect(pathStageLine()).toBe("Stage 3 of 5 · The method");
  });

  it("path of a group with no card: shows loading, then not begun", async () => {
    const cardsRequest = await openWithCardsHeld("#path/atheism");
    expect(pathStageLine()).toBe(LOADING);

    cardsRequest.answer(json(cards));
    await page.settle();

    expect(pathStageLine()).toBe("Not started");
  });

  it("path at desktop width, of a group with no card: the detail pane shows loading, then not begun", async () => {
    const cardsRequest = await openWithCardsHeld("#home");
    page.window.happyDOM.setViewport({ width: 1280, height: 900 });
    page.window.location.hash = "#path/atheism";
    await page.settle();
    expect(detailStageLine()).toBe(LOADING);

    cardsRequest.answer(json(cards));
    await page.settle();

    expect(detailStageLine()).toBe("Not started");
  });
});
