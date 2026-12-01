import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { check, daysLeftInMonth, limitsFromEnv, nearing, siteDailyAllowance, usd } from "../src/quota";
import type { Spend } from "../src/quota";

const limits = limitsFromEnv({});
const none: Spend = { userDay: 0, userMonth: 0, siteDay: 0, siteMonth: 0, sessionTurns: 0, turnsLastMinute: 0 };
const reason = (spend: Partial<Spend>, daysLeft = 10) => {
  const v = check(limits, { ...none, ...spend }, daysLeft);
  return v.ok ? "ok" : v.reason;
};

describe("limits", () => {
  it("defaults to the $20 plan", () => {
    expect(limits.userDaily).toBe(usd(0.5));
    expect(limits.userMonthly).toBe(usd(3.5));
    expect(limits.siteDaily).toBe(usd(1.5));
    expect(limits.siteMonthly).toBe(usd(20));
    expect(limits.sessionTurns).toBe(40);
  });
  it("reads its numbers from the environment", () => {
    expect(limitsFromEnv({ USER_DAILY_USD: "0.25" }).userDaily).toBe(usd(0.25));
    expect(limitsFromEnv({ USER_DAILY_USD: "nonsense" }).userDaily).toBe(usd(0.5));
  });
});

describe("check", () => {
  it("lets a fresh trainee through", () => expect(reason({})).toBe("ok"));
  it("stops a trainee at his daily allowance", () => expect(reason({ userDay: usd(0.5) })).toBe("user-day"));
  it("stops a trainee at his monthly allowance", () => expect(reason({ userMonth: usd(3.5) })).toBe("user-month"));
  it("stops everyone at the site's daily budget", () => expect(reason({ siteDay: usd(1.5) })).toBe("site-day"));
  it("stops everyone at the site's monthly budget", () => expect(reason({ siteMonth: usd(20) })).toBe("site-month"));
  it("stops a session at its turn limit", () => expect(reason({ sessionTurns: 40 })).toBe("session"));
  it("stops a trainee who sends too fast", () => expect(reason({ turnsLastMinute: 6 })).toBe("rate"));
  it("lets him through just under each limit", () =>
    expect(reason({ userDay: usd(0.49), userMonth: usd(3.49), siteDay: usd(1.49), sessionTurns: 39 })).toBe("ok"));
});

describe("the owner", () => {
  const owner = (spend: Partial<Spend>) => {
    const v = check(limits, { ...none, ...spend }, 10, true);
    return v.ok ? "ok" : v.reason;
  };
  it("is not stopped by any allowance or budget, since he pays from his own key", () =>
    expect(owner({ userDay: usd(50), userMonth: usd(500), siteDay: usd(50), siteMonth: usd(500) })).toBe("ok"));
  it("still keeps a session's length", () => expect(owner({ sessionTurns: 40 })).toBe("session"));
  it("still keeps the pace", () => expect(owner({ turnsLastMinute: 6 })).toBe("rate"));
  it("hears no warning about an allowance he does not have", () =>
    expect(nearing(limits, { ...none, userDay: usd(0.39) }, { ...none, userDay: usd(0.41) }, true)).toBeNull());
});

describe("the last four dollars", () => {
  it("keeps the usual daily budget below the tightening point", () =>
    expect(siteDailyAllowance(limits, usd(15.99), 10)).toBe(usd(1.5)));
  it("spreads what is left over the days left", () => expect(siteDailyAllowance(limits, usd(16), 10)).toBe(usd(0.4)));
  it("never raises the daily budget", () => expect(siteDailyAllowance(limits, usd(16), 1)).toBe(usd(1.5)));
  it("stops the site when the tightened budget for today is used", () =>
    expect(reason({ siteMonth: usd(16), siteDay: usd(0.4) }, 10)).toBe("site-day"));
});

describe("daysLeftInMonth", () => {
  it("counts today", () => {
    expect(daysLeftInMonth(new Date("2026-11-27T12:00:00Z"))).toBe(4);
    expect(daysLeftInMonth(new Date("2026-11-30T23:59:00Z"))).toBe(1);
    expect(daysLeftInMonth(new Date("2028-02-01T00:00:00Z"))).toBe(29);
  });
});

describe("the heads-up before an allowance runs out", () => {
  const at = (spend: Partial<Spend>): Spend => ({ ...none, ...spend });
  it("says nothing while there is plenty left", () =>
    expect(nearing(limits, at({ userDay: usd(0.1) }), at({ userDay: usd(0.2) }))).toBeNull());
  it("speaks on the turn that passes four fifths of the day", () =>
    expect(nearing(limits, at({ userDay: usd(0.39) }), at({ userDay: usd(0.41) }))).toContain("today"));
  it("does not repeat itself on later turns", () =>
    expect(nearing(limits, at({ userDay: usd(0.41) }), at({ userDay: usd(0.45) }))).toBeNull());
  it("speaks of the month when the month is nearly used", () =>
    expect(nearing(limits, at({ userMonth: usd(2.79) }), at({ userMonth: usd(2.81) }))).toContain("month"));
  it("speaks of the session when its turns run low", () =>
    expect(nearing(limits, at({ sessionTurns: 31 }), at({ sessionTurns: 32 }))).toContain("session"));
});

// The limits the live site runs with, read from wrangler.jsonc, against what the live site's
// calls cost (README, "Limits"): a first turn of about $0.26, then about $0.01 a turn, and
// $0.24 more each time a break of over an hour makes the coach read the materials afresh.
// The $0.26 and $0.24 are worked out from the measured $0.17 and $0.15, not yet measured.
describe("the live site's limits", () => {
  const config = readFileSync(fileURLToPath(new URL("../wrangler.jsonc", import.meta.url).href), "utf8");
  const live = limitsFromEnv(Object.fromEntries([...config.matchAll(/"([A-Z_]+)": "([^"]*)"/g)].map((m) => [m[1], m[2]])));
  const session = (breaks: number) => usd(0.26 + 39 * 0.009 + 0.24 * breaks);
  const trainees = 5;

  it("let a trainee finish a whole session in a day, with two breaks of over an hour", () =>
    expect(live.userDaily).toBeGreaterThanOrEqual(session(2)));
  it("let a trainee finish a session every day of a 31-day month, with no break of over an hour", () =>
    expect(live.userMonthly).toBeGreaterThanOrEqual(31 * session(0)));
  it("let five trainees each finish a session in one day", () =>
    expect(live.siteDaily).toBeGreaterThanOrEqual(trainees * session(0)));
  it("let five trainees each use the month's allowance", () =>
    expect(live.siteMonthly).toBeGreaterThanOrEqual(trainees * live.userMonthly));
  it("tighten the daily budget only once four fifths of the month's budget is spent", () =>
    expect(live.tightenAt).toBeGreaterThanOrEqual(0.8 * live.siteMonthly));
});
