import { afterEach, expect, it } from "vitest";
import { json, openPage, type OpenedPage } from "./page-harness";

// Blueprint 349, T3 (#352), C17: in a real browser at 1280 by 800 the side panels stood at the
// window's left edge and the controls ran the whole width, because the live screen's markup closed
// the voice column and the live screen early. happy-dom does not lay out, but it parses as a browser
// does, so this observes the structure the layout needs: each side panel a column of .live-body to
// the right of the voice column, the controls inside the voice column, and both panels set 16px off
// the window's edges with rounded corners.

let page: OpenedPage;
afterEach(() => page?.close());

it("C17: at 1280 wide, both side panels sit beside the voice column, set off from the edges and rounded, with the controls in the voice column", async () => {
  page = await openPage(() => json({}), { width: 1280, stored: { "invite-code": "invited" } });
  const d = page.document;
  const body = d.querySelector("#live .live-body")!;
  const voice = d.querySelector("#live .voice-col")!;
  expect(body).not.toBeNull();
  expect(voice.parentElement).toBe(body);
  expect(d.querySelector("#live .controls")?.parentElement).toBe(voice);
  for (const id of ["panel", "conversation-panel"]) {
    const panel = d.getElementById(id)!;
    expect(panel.parentElement, `#${id} is a column of .live-body`).toBe(body);
    expect(voice.compareDocumentPosition(panel) & 4, `#${id} comes after the voice column`).toBe(4);
  }
  // The leftover copy of "See the training" outside the coaching is what closed the columns early.
  expect(d.querySelectorAll("#coaching-training")).toHaveLength(1);
  expect(d.getElementById("coaching-training")?.closest("#coaching")).not.toBeNull();

  const css = (el: unknown) => page.window.getComputedStyle(el as never) as unknown as Record<string, string>;
  for (const el of [d.getElementById("conversation-panel")!, d.getElementById("panel")!]) {
    const s = css(el);
    expect([s.marginTop, s.marginRight, s.marginBottom]).toEqual(["16px", "16px", "16px"]);
  }
  for (const el of [d.getElementById("conversation-panel")!, d.querySelector("#panel .sheet")!]) {
    expect(parseFloat(css(el).borderTopLeftRadius)).toBeGreaterThanOrEqual(16);
  }
});
