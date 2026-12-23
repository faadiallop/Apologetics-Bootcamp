# Brief: the judge on kept lessons under the lesson rule Faa set tonight, on Faa's own computer

You are a Claude Code session on Faa's Windows computer. Faa said yes on Dec 23 (04:10 UTC) to this check, at most $1.00. **$1.00 is a hard cap for everything below.** It runs no coach: the judge reads lessons already kept, with each call written down before it was asked. Never push to `next` or `main`, never merge, open no pull request, start no GitHub workflow and no release. Work only in the new worktree below, and leave Faa's own folder and any unsaved work in it alone. Run the commands in Git Bash. Change no file on the branch. The paid step runs once, with no retries. If something doesn't work, stop and report it.

- **Branch:** `claude/project-thread-1snkf9`
- **Commit to test:** `1cd1878`. This file is in the commit above it and is not part of what is tested.
- **The change:** by Faa's decision, a lesson may say in one short line what the tactic replaces ("instead of arguing against the claim yourself"), and its one example may hold the group material's own two-part question. Samuel's own past miss, a string of warnings, further support and a second example still fail.

## The marks, set before the run (not judged by you)
1. **Lesson statement 07, seven kept lessons:** every vote gives the call written down for it (two must pass, five must fail). The script exits 0.
2. **The lesson test's whole reply:** it passes all 8 statements, by the check's own rule (a statement that fails once is asked twice more and fails if it fails twice, or if the cap leaves no room to ask again). The script exits 0.

## Set up (free)
```bash
cd "<Faa's Apologetics-Bootcamp folder>"
git fetch origin claude/project-thread-1snkf9 measure-runs:refs/remotes/origin/measure-runs
git worktree add --detach ../proof-lesson-rule 1cd1878
OUT="$(cd .. && pwd)/lesson-rule-results"; mkdir -p "$OUT"
cd ../proof-lesson-rule
PY="$(cygpath -u "$LOCALAPPDATA")/Programs/Python/Python313/python.exe"
"$PY" --version; claude --version
```
Run every later command from `proof-lesson-rule`, in the same shell.

## Step 0: free
```bash
{ "$PY" -m unittest discover -s measure -p "test_grader_check.py"
  "$PY" -m unittest discover -s measure -p "test_sample_lessons.py"
  "$PY" measure/grader_check.py --cap 0.60 --dry-run --tests teaches-a-new-tactic-first/07
  "$PY" measure/grader_check.py --whole --cap 0.40 --dry-run --tests teaches-a-new-tactic-first
} 2>&1 | tee "$OUT/free.log"
```
Both test files must end in OK, and the dry runs must print "21 votes on 7 replies" and "8 votes on 8 replies". **Stop and report if not.**

## Step 1, the one paid step: the judge on both, at most $0.60 and $0.40
About $0.46 and $0.18 at $0.022 a vote. Each script starts no group of four votes that could pass its cap, so the two caps hold, and together they are $1.00.
```bash
"$PY" measure/grader_check.py --cap 0.60 --tests teaches-a-new-tactic-first/07 > "$OUT/lessons.md" 2>&1; echo "exit $?" >> "$OUT/lessons.md"
"$PY" measure/grader_check.py --whole --cap 0.40 --tests teaches-a-new-tactic-first > "$OUT/whole.md" 2>&1; echo "exit $?" >> "$OUT/whole.md"
tail -2 "$OUT/lessons.md" "$OUT/whole.md"
```
Run both lines once each, whatever the first one's result.

## Results: the two reports only
They hold the judge's calls and its reasons, and nothing of the computer. Read both yourself before committing, and stop if either shows a folder name, a user name or usage figures.
```bash
git checkout -b lesson-rule-proof-results-dec23
mkdir -p proof && cp "$OUT/lessons.md" "$OUT/whole.md" proof/
git add proof && git commit -m "The judge on kept lessons under the new lesson rule, Dec 23"
git push origin lesson-rule-proof-results-dec23
```
Then report the branch and commit, what each line spent, and each mark's numbers. Afterwards `git worktree remove` the worktree, and leave `$OUT` on the computer.
