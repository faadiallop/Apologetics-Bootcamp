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

/** What a sitting must have reached before the site closes it by itself, at the end of a part (src/sittings.ts). */
export const CLOSES_AFTER = { turns: 20, usd: 0.45 };

/**
 * True once the site has closed the sitting by itself and the page waits for a tap to go home. A start that finds none
 * of the prompt in the cache spends most of the $0.45, so a sitting can close after a few turns.
 */
export const closedBySite = (page) => page.locator("#sitting-home").isVisible();

/** He leaves the training: by End or, where the site has closed the sitting and hidden End, by the button it shows. */
export async function goHome(page) {
  await page.locator((await closedBySite(page)) ? "#sitting-home" : "#end").click();
}

/**
 * How the round ended, in words for its report. sittings: one for each time he sat down, the first first:
 * closed (by the site), coached (a practice that reached its coaching), stopped (by himself), the turns he took and
 * the limit on them.
 */
export function howEnded(sittings) {
  const words = sittings.map(({ closed, coached, stopped, turns, limit }) =>
    closed ? "the site closed the sitting"
    : coached ? "the practice reached its coaching"
    : stopped ? "the trainee stopped"
    : turns >= limit ? `the round's ${limit} turns were used`
    : "the trainee agent gave no reply").join("; the next day: ");
  return words[0].toUpperCase() + words.slice(1);
}

/**
 * Whether his leaving led where it should. closedAs: the page's heading where the site had closed the sitting, or null;
 * then what is seen after the tap: home, the scores of a round he has finished, and why, home's line on how it ended.
 */
export function leftRightly({ closedAs, home, scores, why }) {
  if (closedAs !== null) return { pass: home && closedAs.includes("This sitting is done"), detail: closedAs + (home ? "" : ", but its button did not lead home") };
  return { pass: scores || why.includes("You ended the training"), detail: scores ? "the round's scores" : why };
}

/**
 * From the end of the first sitting to the start of the second. setBack(sql) runs statements on the copy's database.
 * today: the date as the page's own clock has it, YYYY-MM-DD.
 */
export async function comeBack(page, { base, group, userId, today, setBack }) {
  await goHome(page);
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
 * linesOf(id) gives a session's lines; answered is how many turns the site answered; closed says of each sitting, the
 * first first, whether the site closed it.
 */
export async function readSittings({ sessions, linesOf, answered, comesBack, closed = [] }) {
  const older = [...(sessions ?? [])].sort((a, b) => a.started - b.started);
  const saved = older.reduce((sum, s) => sum + s.turns, 0);
  const lines = [];
  for (const s of older) lines.push(...((await linesOf(s.id)) ?? []));
  const checks = [{ name: "The owner's page shows the session with every turn", pass: older.length > 0 && saved === answered,
    detail: older.length ? `${saved} turns saved, ${answered} answered` : "no session found" }];
  if (comesBack) checks.push({ name: "He has two sessions, one for each sitting", pass: older.length === 2, detail: `${older.length} sessions` });
  const closings = closed.flatMap((bySite, i) => (bySite ? [{ turns: older[i]?.turns ?? 0, usd: older[i]?.cost_usd ?? 0 }] : []));
  if (closings.length) checks.push({ name: "The site closed no sitting before its time",
    pass: closings.every((c) => c.turns >= CLOSES_AFTER.turns || c.usd >= CLOSES_AFTER.usd),
    detail: `closed at ${closings.map((c) => `turn ${c.turns} and $${c.usd.toFixed(2)}`).join(", then at ")}; its time is turn ${CLOSES_AFTER.turns} or $${CLOSES_AFTER.usd.toFixed(2)}` });
  const card = older.filter((s) => s.card).sort((a, b) => b.last - a.last)[0]?.card ?? null;
  return { checks, lines, card };
}
