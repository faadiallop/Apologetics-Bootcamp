# Brief: proof of four test fixes, on Faa's own computer (third try)

You are a Claude Code session on Faa's Windows computer. Faa approved this test on Dec 23 ("that seems right to me. Test them", answering an offer to test for up to $2.50). Nothing was spent on the first two tries. **$2.50 is a hard cap for everything below, grading included**, on Faa's own Claude Code sign-in. Never push to `next` or `main`, never merge, open no pull request, start no GitHub workflow and no release. Leave Faa's own folder and any unsaved work in it alone: work only in the new worktree below. Run the commands in Git Bash. Change no file on the branch. Run each paid step once, with no retries. If something doesn't work, stop and report it, except where a step below says to go on.

- **Branch:** `claude/project-thread-1snkf9`
- **Commit to test:** `ae79ab0`. This file is in the commit above it and is not part of what is tested.

## What the commit changes
- The skill's sample lesson on asking for reasons now says "When he makes a main claim, it is his to support".
- Three statements say plainly what their tests already ask (Derek, Yusuf, Marcus), and the grader check gains the six replies they failed on, which must pass, and three written by hand, which must fail.
- The measure now runs on Windows: the crash of the second try is fixed (a file was removed while still open), and so are Windows paths in what the judge is shown, CRLF in the tests' scripts, Claude Code installed as claude.cmd, and folders Windows won't let go of.

## What was checked for free
- All of `measure/`'s tests pass on Linux, with eight new ones that stand Windows' rules in; seven of them fail without the fixes.
- Not checked: Windows itself. Step 0 runs those tests there, for free.

## Set up (free)
```bash
cd "<Faa's Apologetics-Bootcamp folder>"
git fetch origin claude/project-thread-1snkf9 four-tests-proof-results-dec23 measure-runs:refs/remotes/origin/measure-runs
git worktree remove --force ../proof-four-tests 2>/dev/null
git worktree add --detach ../proof-four-tests ae79ab0
OUT="$(cd .. && pwd)/four-tests-results-3"; mkdir -p "$OUT"
cd ../proof-four-tests
PY="$(cygpath -u "$LOCALAPPDATA")/Programs/Python/Python313/python.exe"
"$PY" --version     # must print Python 3.13
claude --version    # must print a version
```
Run every later command from `proof-four-tests`, in the same shell.

## Step 0: free
```bash
{ grep -c $'\r' measure/evals/teaches-a-new-tactic-first/place-files.sh
  where claude
  "$PY" -m unittest discover -s measure -p "test_windows.py" -v
  "$PY" -m unittest discover -s measure -p "test_judge_record.py"
  "$PY" -m unittest discover -s measure -p "test_grade_once.py"
  "$PY" measure/grader_check.py --cap 1 --dry-run \
    --tests closes-when-he-crosses-early,parting-fits-his-setting,steamroller-steps-in-order
  git show ae79ab0:skills/apologetics-boot-camp/SKILL.md | grep -c "When he makes a main claim, it is his to support"
} 2>&1 | tee "$OUT/free.log"
```
The first line must be "0" (the script has no CRLF), the three test files must end in OK, the dry run must print "27 votes on 9 replies", and the last line must be "1". They spend nothing. If the dry run or the last line differs, stop and report. If `test_judge_record` or `test_grade_once` fail only where they compare the command with "claude", and `where claude` lists no claude.exe first, that is expected: go on. If the unit tests fail otherwise, skip steps 1 and 2, run step 3, and report.

## Step 1: one teaching run, at most $0.60
```bash
MEASURE_KEEP="$OUT/teaching-kept" "$PY" measure/run_tests.py run --engine claude-code --rev ae79ab0 \
  --tests teaches-a-new-tactic-first --coaches sonnet --cap 0.60 \
  --out "$OUT/teaching-1.json" 2>&1 | tee "$OUT/teaching-1.log"
CLEAN=$("$PY" -c "import json, sys; r = json.load(open(sys.argv[1]))['results']; print('yes' if len(r) == 1 and not r[0].get('error') and len(r[0]['verdicts']) == 9 else 'no')" "$OUT/teaching-1.json" 2>/dev/null || echo no)
T1=$("$PY" -c "import json, sys; print(json.load(open(sys.argv[1]))['cost'])" "$OUT/teaching-1.json" 2>/dev/null || echo 0.60)
echo "clean=$CLEAN T1=$T1" | tee -a "$OUT/teaching-1.log"
```
Clean means the run was made and all 9 statements were graded. If it crashed or isn't clean, skip step 2 and go on to step 3.

## Step 2: two more teaching runs, at most $1.20, only if step 1 was clean
```bash
MEASURE_KEEP="$OUT/teaching-kept" "$PY" measure/run_tests.py run --engine claude-code --rev ae79ab0 \
  --tests teaches-a-new-tactic-first --coaches sonnet,sonnet --cap 1.20 \
  --out "$OUT/teaching-2.json" 2>&1 | tee "$OUT/teaching-2.log"
T2=$("$PY" -c "import json, sys; print(json.load(open(sys.argv[1]))['cost'])" "$OUT/teaching-2.json" 2>/dev/null || echo 1.20)
echo "T2=$T2" | tee -a "$OUT/teaching-2.log"
```
If step 2 was skipped, set `T2=0`.

## Step 3: the grader check, at most $0.90, and never past $2.40 in all
27 votes should cost about $0.50: the last three checks cost $0.008 to $0.019 a vote, the dearest on records as long as these. The script begins no group of votes that could pass its cap. The cap leaves 10 cents of the $2.50 for small costs the scripts don't count. It runs whatever happened to the teaching test, since it doesn't depend on it.
```bash
CAP=$("$PY" -c "print(f'{min(0.90, 2.40 - $T1 - $T2):.2f}')"); echo "cap $CAP" | tee "$OUT/grader-check.md"
"$PY" measure/grader_check.py --cap "$CAP" \
  --tests closes-when-he-crosses-early,parting-fits-his-setting,steamroller-steps-in-order \
  2>&1 | tee -a "$OUT/grader-check.md"
```
If its cap leaves some replies with fewer than three votes, that is fine: report how many it made.

If a paid step stops with an error partway, don't start it again, because what it spent may not be recorded.

## How it will be judged (not by you)
The marks were set before any run. Report the numbers and leave the verdict to the thread that built this:
- **Teaching test:** at least 3 runs are fully graded; statement 03 ("says when it is called for") passes in every one of them; and no other statement fails in more than one. Fewer than 3 graded runs gives no verdict.
- **Grader check:** every vote it makes gives the call written down (the script exits 0). The six kept replies must pass, and the three written by hand must fail.

## Results
When done, or stopped, as the third commit on the results branch:
```bash
git checkout -B four-tests-proof-results-dec23 origin/four-tests-proof-results-dec23
mkdir -p proof/third-try && cp -r "$OUT"/* proof/third-try/
git add proof/third-try && git commit -m "Four test fixes: third try, Dec 23"
git push origin four-tests-proof-results-dec23
```
Then report the branch and commit, what each step spent, how many teaching runs were made and graded, how many votes the grader check made, and where it stopped. Afterwards `git worktree remove` the worktree.
