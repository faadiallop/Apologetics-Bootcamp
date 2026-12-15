# Wright prototypes 1: one source of truth for the pass count

Three ways to keep a trainee's passes in a row (and, for finding the flaws, his sets of three rounds) so that the coach's own tally is never the count. Each runs against a real local D1 database (Miniflare, the engine `wrangler dev` uses) and replays the rounds of the Dec 14–15 Islam session, as the coach recorded them, then draws the progress panel's row for the drill.

- `v1-counted-at-save.mjs`: the Worker counts at each save, from the card it holds and the round just ended, and keeps only the counts and the current set's rounds.
- `v2-rounds-table.mjs`: each round is a row in a new `rounds` table; the counts are worked out from the rows whenever the card is read.
- `v3-results-on-card.mjs`: the card keeps each tactic's round results as a list; the counts are worked out from the list whenever the card is read.

Run: `node prototypes/run.mjs` from `site/`. It prints each version's counts and writes `prototypes/out/v1.html` … `v3.html`.
