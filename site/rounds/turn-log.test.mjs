import { describe, expect, it } from "vitest";
import { coachingWaits, practiceChecks, turnLogReader, waits } from "./turn-log.mjs";

const passed = (checks) => Object.fromEntries(checks.map((c) => [c.name, c.pass]));
const turns = (...marks) => marks.map((m) => (m === "in" ? { in_round: true } : m ? { round: m, in_round: m === "started" } : {}));

describe("the checks of a round that reaches a practice conversation", () => {
  it("pass when a conversation began, went on, closed, and the card was saved", () => {
    const checks = practiceChecks(turns(null, "started", "in", "in", "ended: goal met", null), true);
    expect(checks.every((c) => c.pass)).toBe(true);
  });

  it("fail when the coach taught and never began one", () => {
    const got = passed(practiceChecks(turns(null, null, null), false));
    expect(got["A practice conversation began"]).toBe(false);
    expect(got["It closed, and the coach said how"]).toBe(false);
    expect(got["The coach saved his card"]).toBe(false);
  });

  it("fail when one began and never closed, or a reply was cut off", () => {
    const logged = [...turns(null, "started", "in", "in"), { in_round: true, cut_off: true }];
    const got = passed(practiceChecks(logged, true));
    expect(got["A practice conversation began"]).toBe(true);
    expect(got["It closed, and the coach said how"]).toBe(false);
    expect(got["No reply and no card was cut off"]).toBe(false);
  });

  it("does not take the close of an earlier conversation for this one's", () => {
    const got = passed(practiceChecks(turns("ended: other", "started", "in"), true));
    expect(got["It closed, and the coach said how"]).toBe(false);
  });
});

describe("the site's log, as the copy prints it", () => {
  it("reads each turn's line, though it comes in pieces and after a prefix", () => {
    const got = [];
    const feed = turnLogReader((t) => got.push(t));
    feed('[wrangler:info] GET / 200\n{"event":"turn","in_round":true,"first_word_ms":9');
    feed('00,"call_done_ms":[1500,2100]}\nnoise\n  {"event":"turn failed","error":"x"}\n');
    expect(got).toEqual([
      { event: "turn", in_round: true, first_word_ms: 900, call_done_ms: [1500, 2100] },
      { event: "turn failed", error: "x" },
    ]);
  });

  it("says how long each turn made him wait", () => {
    expect(waits([{ first_word_ms: 1200 }, { first_word_ms: null }, { first_word_ms: 7400 }, { first_word_ms: 900 }]))
      .toBe("First word, each turn (ms): 1200, none, 7400, 900. Median 1200, longest 7400.");
    expect(waits([])).toBe("");
  });

  it("says how long after her last words the coaching began", () => {
    expect(coachingWaits([{ first_word_ms: 9 }, { first_word_ms: 7, coaching_ms: 120 }])).toEqual(["The coaching began 120 ms after the trainee's last words reached the site.", ""]);
  });
});
