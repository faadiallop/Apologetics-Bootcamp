# Brief: proof of four test fixes, on Faa's own computer

You are a Claude Code session on Faa's Windows computer. Faa approved this test on Dec 23 ("that seems right to me. Test them", answering an offer to test for up to $2.50). **$2.50 is a hard cap for everything below, grading included**, on Faa's own Claude Code sign-in. Never push to `next` or `main`, never merge, open no pull request, start no GitHub workflow and no release. Leave Faa's own folder and any unsaved work in it alone: work only in the new worktree below. Run the commands in Git Bash. Change no file on the branch. Run each paid step once, with no retries. If something doesn't work, stop and report it.

- **Branch:** `claude/project-thread-1snkf9`
- **Commit:** `8e34cda` (on top of `next`)

## What the commit changes
- The skill's sample lesson on asking for reasons now says "When he makes a main claim, it is his to support", in place of "When he states something as fact".
- Three statements say plainly what their tests already ask: Derek's answer and an offer of a new round don't keep the round going; Yusuf seeing to another visitor at his own table is a fitting parting; Marcus's time-out may say in a few words why his exit was a miss.
- The grader check (`measure/grader-cases.json`) gains the six replies those three tests failed on, with the calls Faa agreed to (pass), and for each statement one reply written by hand that must still fail.

## What was checked for free
- All 287 tests of `measure/` pass on Linux, and so does `python3 measure/checks.py`, except two things this cloud machine can't reach: the BSB text, and Faa's saved copy of the skill (which differs from GitHub on `next` too, until a release).
- `measure/grader_check.py --dry-run` on the three tests: 27 votes on 9 replies.
- Not checked: Windows itself, though earlier measure runs used the same scripts.

## Set up (free)
```bash
cd "<Faa's Apologetics-Bootcamp folder>"
git fetch origin claude/project-thread-1snkf9 measure-runs:refs/remotes/origin/measure-runs
git worktree add --detach ../proof-four-tests 8e34cda
OUT="$(cd .. && pwd)/four-tests-results"; mkdir -p "$OUT"
cd ../proof-four-tests
PY=python3; command -v python3 >/dev/null || PY=python
claude --version    # must print a version: the scripts call `claude` from the PATH
```
Run every later command from `proof-four-tests`, in the same shell.

## Step 0: free
```bash
$PY measure/grader_check.py --cap 1 --dry-run \
  --tests closes-when-he-crosses-early,parting-fits-his-setting,steamroller-steps-in-order 2>&1 | tee "$OUT/free.log"
git -C . show 8e34cda:skills/apologetics-boot-camp/SKILL.md | grep -c "When he makes a main claim, it is his to support" | tee -a "$OUT/free.log"
```
The first must print "27 votes on 9 replies", the second "1". They spend nothing. **Stop and report if either differs.**

## Step 1: the teaching test, three runs, at most $1.80
It goes first, because it needs three graded runs for a verdict. A run should cost about $0.40 with its grading (the coach's run cost $0.23 in the last release, and each of 8 judged statements about $0.02), so $0.60 a run leaves room. The coach's runs all happen first and are graded after, within the same cap.
```bash
MEASURE_KEEP="$OUT/teaching-kept" $PY measure/run_tests.py run --engine claude-code --rev 8e34cda \
  --tests teaches-a-new-tactic-first --coaches sonnet,sonnet,sonnet --cap 1.80 \
  --out "$OUT/teaching.json" 2>&1 | tee "$OUT/teaching.log"
```
Write down what it spent as T: the sum of the runs' costs in `$OUT/teaching.json`:
```bash
T=$($PY -c "import json, sys; print(round(sum(r.get('cost', 0) for r in json.load(open(sys.argv[1]))['results']), 2))" "$OUT/teaching.json")
echo "T=$T" | tee -a "$OUT/teaching.log"
```

## Step 2: the grader check, at most $0.90, and never past $2.40 in all
27 votes should cost about $0.50: the last three checks cost $0.008 to $0.019 a vote, the dearest on records as long as these. The script begins no group of votes that could pass its cap. The cap leaves 10 cents of the $2.50 for small costs the scripts don't count.
```bash
CAP=$($PY -c "print(f'{min(0.90, 2.40 - $T):.2f}')"); echo "cap $CAP" | tee "$OUT/grader-check.md"
$PY measure/grader_check.py --cap "$CAP" \
  --tests closes-when-he-crosses-early,parting-fits-his-setting,steamroller-steps-in-order \
  2>&1 | tee -a "$OUT/grader-check.md"
```
If its cap leaves some replies with fewer than three votes, that is fine: report how many it made.

**Run each step once.** If one stops with an error partway, don't start it again, because what it spent may not be recorded. Go on to the next step only if the first finished; otherwise push what is there and report.

## How it will be judged (not by you)
The marks were set before any run. Report the numbers and leave the verdict to the thread that built this:
- **Teaching test:** at least 3 runs are fully graded; statement 03 ("says when it is called for") passes in every one of them; and no other statement fails in more than one. Fewer than 3 graded runs gives no verdict.
- **Grader check:** every vote it makes gives the call written down (the script exits 0). The six kept replies must pass, and the three written by hand must fail.

## Results
When done, or stopped:
```bash
git checkout -b four-tests-proof-results-dec23
mkdir -p proof && cp -r "$OUT"/* proof/
git add proof && git commit -m "Four test fixes: proof results, Dec 23"
git push origin four-tests-proof-results-dec23
```
Then report the branch, what each step spent, how many teaching runs were made and graded, how many votes the grader check made, and where it stopped. Afterwards `git worktree remove` the worktree.
