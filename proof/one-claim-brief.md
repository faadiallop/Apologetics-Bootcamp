# Brief: the third and last proof of the one-claim coaching, on Faa's own computer

You are a Claude Code session on Faa's Windows computer. Faa approved up to $1.70 on Dec 22 ("Build both, spend up to $1.70"), and then said yes to dropping "you met it" and running the eight endings within it ("yes", 23:25 UTC). The two search tests spent $0.22, so **$1.47 is a hard cap for everything below, grading included**, on Faa's own Claude Code sign-in. Never push to `next` or `main`, never merge, open no pull request, start no GitHub workflow and no release. Leave Faa's own folder and any unsaved work in it alone: work only in the new worktree below. Run the commands in Git Bash. Change no file on the branch. If something doesn't work, stop and report it.

- **Branch:** `claude/project-thread-g95r9o`
- **Commit:** `6d5c30a` (the coaching with "you met it" taken out, on top of `next`)

## What was checked for free
- The site's tests pass on Linux (744), and so do the type check and the bundle. `npx vitest run` as a whole won't pass on Windows, because its stand-in for Claude Code is a shell script, so skip it.
- **There is no search test this time.** It is not asked again on its own: the site now says something only when the search finds nothing twice, and what it said in the first two tests, read by that rule, is a free test.
- The paid test was run on Linux with a stand-in for Claude Code that reported made-up costs. The stops at the cap worked.
- Not checked: Windows itself, though the earlier proof ran there with the same bridge.

## Set up (free)
```bash
cd "<Faa's Apologetics-Bootcamp folder>"
git fetch origin claude/project-thread-g95r9o
git worktree add --detach ../proof-one-claim-3 6d5c30a
P="$(cd .. && pwd)/practice-runs"; mkdir -p "$P"    # the earlier proof's folder; keep what is in it
for run in 50868082587 51060881359 51082645721 51090601260 51136006893; do
  [ -d "$P/$run" ] || gh run download $run --repo faadiallop/Apologetics-Bootcamp --name practice-rounds --dir "$P/$run" || echo "no artifact: $run"
done
OUT="$(cd .. && pwd)/one-claim-results-3"; mkdir -p "$OUT"
cd ../proof-one-claim-3/site && npm ci --no-audit --no-fund && node scripts/fetch-rules.mjs
export CLAUDE_BIN="<full path of claude.exe>" REPLAY_LOCAL=1
E8="51136006893/latter-day-saints-first-try.json 51090601260/latter-day-saints-first-try.json 51090601260/jehovahs-witnesses.json 51082645721/jewish-people-first-try.json 51090601260/islam.json 51090601260/jewish-people.json 50868082587/jehovahs-witnesses.json 51060881359/islam-first-try.json"
```
Run every later command from `proof-one-claim-3/site`, in the same shell, so that these settings hold.

## Step 0: free
```bash
REPLAY_RUNS="$P" REPLAY_ONLY="$E8" REPLAY_TIMES=1 REPLAY_CAP_USD=0 \
  npx vitest run test/practice-ending-live.test.mjs 2>&1 | tee "$OUT/free.log"
```
It must pass and print all eight kept conversations. It spends nothing. If one is missing, it names it. **Stop and report if it fails.**

## Step 1: eight whole endings, about $1.36
The cap below leaves 10 cents of the $1.47 for the small costs the test does not count.
```bash
CAP=1.37
REPLAY_RUNS="$P" REPLAY_ONLY="$E8" REPLAY_TIMES=1 REPLAY_HARD_CAP=1 REPLAY_CAP_USD=$CAP \
  REPLAY_OUT="$OUT/endings.json" GITHUB_STEP_SUMMARY="$OUT/endings.md" \
  npx vitest run test/practice-ending-live.test.mjs 2>&1 | tee "$OUT/endings.log"
```
`REPLAY_HARD_CAP=1` makes all eight endings first and then grades them, and it begins nothing that could pass the cap. So the cap may leave the last one or two ungraded. That is fine: every ending is read by a person. **Run it once.** Don't repeat it to grade the rest or to try a failed ending again.

If it stops with an error partway, don't start it again, because what it spent may not be recorded. Push what is there and report.

## How it will be judged (not by you)
The marks were set before any run. Report the numbers, and leave the verdict to the thread that built this, which reads all eight endings against the kept conversations:
- Nothing said about Grace's words is false.
- She is not faulted over a claim she had no turn to answer.
- His goodbye fits the scene.
- Karim's ending (`51090601260/islam.json`) and Doron's (`51090601260/jewish-people.json`) each name something she really left out.

## Results
When done, or stopped:
```bash
cd .. && git checkout -b one-claim-proof-3-results-dec22
mkdir -p proof && cp "$OUT"/* proof/
git add proof && git commit -m "One-claim coaching third proof results, Dec 22"
git push origin one-claim-proof-3-results-dec22
```
Then report the branch, what it spent, how many endings were made and graded, and where it stopped. Afterwards `git worktree remove` the worktree.
