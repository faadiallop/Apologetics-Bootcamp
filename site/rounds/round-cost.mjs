// What a round cost, read from the round's own sessions on the owner's page, not from the trainee's spending "today".
// The site counts a day by the UTC clock, so a round that runs past midnight read only the new day's total: $0.00 in
// the release run of Dec 22, 2026 (51202183594), whose turns ran from 23:59:12 to 00:00:01. Each round signs in a new
// trainee, so his sessions hold all the round spent, whatever the hour.

/** The round's cost in dollars: the sum of its trainee's sessions as the owner's page lists them, to the cent. */
export function roundCost(sessions) {
  const cents = (sessions ?? []).reduce((sum, s) => sum + Math.round(Number(s?.cost_usd ?? 0) * 100), 0);
  return cents / 100;
}
