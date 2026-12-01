import { describe, expect, it } from "vitest";
import { ROUTER_MAX_TOKENS, practiceChecks, turnLogReader, waits } from "./turn-log.mjs";

// A round's transcript: his line, then the site's reply with the route its turn was given.
const round = (...routes) => routes.flatMap((route, i) => [
  { speaker: "trainee", text: `line ${i}` },
  { speaker: "site", text: `reply ${i}`, ...(route ? { route } : {}) },
]);
const passed = (checks) => Object.fromEntries(checks.map((c) => [c.name, c.pass]));

describe("the checks of a round that reaches a practice conversation", () => {
  it("pass when every turn was routed and the round closed at his goodbye", () => {
    const transcript = round(null, null, "member", "hint", "member", "member-leaving", "close");
    const checks = practiceChecks(transcript, [{ route: "member" }], [120, 140, 130, 150, 160]);
    expect(checks.every((c) => c.pass)).toBe(true);
  });

  // The owner's test of 30 November 2026, before the router's fix: its answers grew until they were
  // cut off at the limit, and the round closed only on the count, three turns after the leaving line.
  it("fail on the round of 30 November: answers cut off, and farewells after the goodbye", () => {
    const transcript = round(null, "member", "member", "member", "member-leaving", "member", "member", "close");
    const checks = practiceChecks(transcript, [], [283, 511, 722, 558, 875, 1000, 1000]);
    expect(passed(checks)).toEqual({
      "A practice conversation began": true,
      "Every turn in the round was routed": false,
      "The round closed on his first turn after the member's leaving line": false,
    });
    expect(checks[1].detail).toContain(`2 cut off at ${ROUTER_MAX_TOKENS}`);
    expect(checks[2].detail).toBe("after the leaving line: member, member, close");
  });

  it("fail a turn the site logged as unread, once the site logs it", () => {
    const checks = practiceChecks(round(null, "member", "member-leaving", "close"), [{ route: "member", router_unread: true }], [200, 200, 200]);
    expect(passed(checks)["Every turn in the round was routed"]).toBe(false);
  });

  it("fail a round that never reached practice, and say so", () => {
    const checks = practiceChecks(round(null, null, null), [], []);
    expect(checks.every((c) => !c.pass)).toBe(true);
    expect(checks[0].detail).toBe("no turn was routed: the coach answered every turn");
    expect(checks[2].detail).toBe("the member gave no leaving line; routes: none");
  });
});

describe("the site's log, as the copy prints it", () => {
  it("reads each turn's line, though it comes in pieces and after a prefix", () => {
    const got = [];
    const feed = turnLogReader((t) => got.push(t));
    feed('[wrangler:info] GET / 200\n{"event":"turn","route":"member","first_word_ms":9');
    feed('00,"call_done_ms":[1500,2100]}\nnoise\n  {"event":"turn failed","error":"x"}\n');
    expect(got).toEqual([
      { event: "turn", route: "member", first_word_ms: 900, call_done_ms: [1500, 2100] },
      { event: "turn failed", error: "x" },
    ]);
  });

  it("says how long each turn made him wait", () => {
    expect(waits([{ first_word_ms: 1200 }, { first_word_ms: null }, { first_word_ms: 7400 }, { first_word_ms: 900 }]))
      .toBe("First word, each turn (ms): 1200, none, 7400, 900. Median 1200, longest 7400.");
    expect(waits([])).toBe("");
  });
});
