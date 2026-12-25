// The steps between a round's two sittings (blueprint #553, T3): the trainee goes home, the copy's own database is set
// back a day while the site runs, and he comes back and chooses his group again. They are kept apart from run.mjs, which
// starts at once when loaded, and are handed the page, so that a test can follow them.

const DAY = 86_400_000;
const quote = (t) => `'${String(t).replaceAll("'", "''")}'`;

/**
 * Every time and day in his sessions, sittings and cards, a day earlier, and today's date where it is written inside a
 * saved session or a card. What was spent (usage) is left: the cap reads it.
 */
export function dayBack(userId, today) {
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - DAY).toISOString().slice(0, 10);
  const earlier = (column) => `replace(${column}, ${quote(today)}, ${quote(yesterday)})`;
  const his = `WHERE user_id = ${quote(userId)};`;
  return [
    // A removed conversation's state is '', which is no JSON. The one time kept inside a state is `preparing`.
    `UPDATE sessions SET created_at = created_at - ${DAY}, updated_at = updated_at - ${DAY}, state = CASE`
      + ` WHEN state = '' THEN ''`
      + ` WHEN json_extract(state, '$.preparing') IS NULL THEN ${earlier("state")}`
      + ` ELSE ${earlier(`json_set(state, '$.preparing', json_extract(state, '$.preparing') - ${DAY})`)} END ${his}`,
    `UPDATE sittings SET day = date(day, '-1 day'), started_at = started_at - ${DAY}, last_at = last_at - ${DAY}, closed_at = closed_at - ${DAY} ${his}`,
    `UPDATE cards SET saved_at = saved_at - ${DAY}, body = ${earlier("body")}, fields = ${earlier("fields")} ${his}`,
  ].join("\n") + "\n";
}

/**
 * From the end of the first sitting to the start of the second. setBack(sql) runs statements on the copy's database.
 * today: the date as the page's own clock has it, YYYY-MM-DD.
 */
export async function comeBack(page, { base, group, userId, today, setBack }) {
  await page.locator("#end").click();
  // End leads home, or first to the scores of a round he has finished.
  const scores = page.locator("#page h1, #pane h2").filter({ hasText: /^(A pass|Not a pass yet)$/ });
  await page.locator("#choose:not(.gone)").or(scores).first().waitFor({ timeout: 20_000 });
  // Home, opened afresh, as on another day.
  await page.goto(base + "/");
  await setBack(dayBack(userId, today));
  const groups = page.locator(`#groups [data-group="${group}"]`);
  await groups.click();
  await page.locator("#start").click();
}

/** The transcript's line at the break. It is nobody's: its speaker is neither the trainee nor the site. */
export const breakLine = (name) => ({ speaker: "break", text: `[${name || "The trainee"} went home here, and came back the next day.]` });

/**
 * What the round's report takes from his saved sessions, one for each sitting, as the owner's page lists them:
 * the checks on them, the lines of all of them with the older first, and the newest card that any of them holds.
 * linesOf(id) gives a session's lines; answered is how many turns the site answered.
 */
export async function readSittings({ sessions, linesOf, answered, comesBack }) {
  const older = [...(sessions ?? [])].sort((a, b) => a.started - b.started);
  const saved = older.reduce((sum, s) => sum + s.turns, 0);
  const lines = [];
  for (const s of older) lines.push(...((await linesOf(s.id)) ?? []));
  const checks = [{ name: "The owner's page shows the session with every turn", pass: older.length > 0 && saved === answered,
    detail: older.length ? `${saved} turns saved, ${answered} answered` : "no session found" }];
  if (comesBack) checks.push({ name: "He has two sessions, one for each sitting", pass: older.length === 2, detail: `${older.length} sessions` });
  const card = older.filter((s) => s.card).sort((a, b) => b.last - a.last)[0]?.card ?? null;
  return { checks, lines, card };
}
