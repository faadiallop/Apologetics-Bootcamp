export interface Limits {
  userDaily: number;
  userMonthly: number;
  siteDaily: number;
  siteMonthly: number;
  tightenAt: number;
  turnsPerMinute: number;
}

export interface Spend {
  userDay: number;
  userMonth: number;
  siteDay: number;
  siteMonth: number;
  turnsLastMinute: number;
}

export type Verdict = { ok: true } | { ok: false; reason: string; message: string };

export const usd = (dollars: number): number => Math.round(dollars * 1_000_000);

export function limitsFromEnv(env: Record<string, string | undefined>): Limits {
  const num = (key: string, fallback: number) => {
    const v = Number(env[key]);
    return Number.isFinite(v) && v >= 0 ? v : fallback;
  };
  return {
    userDaily: usd(num("USER_DAILY_USD", 0.5)),
    userMonthly: usd(num("USER_MONTHLY_USD", 3.5)),
    siteDaily: usd(num("SITE_DAILY_USD", 1.5)),
    siteMonthly: usd(num("SITE_MONTHLY_USD", 20)),
    tightenAt: usd(num("SITE_TIGHTEN_AT_USD", 16)),
    turnsPerMinute: num("TURNS_PER_MINUTE", 6),
  };
}

export function daysLeftInMonth(now: Date): number {
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  return last - now.getUTCDate() + 1;
}

export function siteDailyAllowance(limits: Limits, siteMonth: number, daysLeft: number): number {
  if (siteMonth < limits.tightenAt) return limits.siteDaily;
  const left = Math.max(0, limits.siteMonthly - siteMonth);
  return Math.min(limits.siteDaily, Math.floor(left / Math.max(1, daysLeft)));
}

export function check(limits: Limits, spend: Spend, daysLeft: number, owner = false): Verdict {
  const no = (reason: string, message: string): Verdict => ({ ok: false, reason, message });
  if (spend.turnsLastMinute >= limits.turnsPerMinute)
    return no("rate", "You're going faster than the site allows. Wait a minute and try again.");
  if (owner) return { ok: true };
  if (spend.siteMonth >= limits.siteMonthly)
    return no("site-month", "The site has used its budget for this month. Training opens again next month.");
  if (spend.siteDay >= siteDailyAllowance(limits, spend.siteMonth, daysLeft))
    return no("site-day", "The site has used today's budget. Training opens again tomorrow.");
  if (spend.userMonth >= limits.userMonthly)
    return no("user-month", "You've used your training allowance for this month.");
  if (spend.userDay >= limits.userDaily)
    return no("user-day", "You've used today's training allowance. Come back tomorrow; your card is saved.");
  return { ok: true };
}

export const NEAR = 0.8;

export function nearing(limits: Limits, before: Spend, after: Spend, owner = false): string | null {
  const crossed = (was: number, now: number, limit: number) => limit > 0 && was < limit * NEAR && now >= limit * NEAR;
  if (!owner && crossed(before.userMonth, after.userMonth, limits.userMonthly))
    return "A note from the site: you have used most of your training allowance for this month.";
  if (!owner && crossed(before.userDay, after.userDay, limits.userDaily))
    return "A note from the site: you have used most of today's training allowance.";
  return null;
}
