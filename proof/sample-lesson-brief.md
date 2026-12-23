# Brief: three teaching runs of the sample-lesson fix, on Faa's own computer

You are a Claude Code session on Faa's Windows computer. Faa said yes on Dec 23 (02:33 UTC) to this change and three runs of the lesson, with a cap of $1.20. **$1.20 is a hard cap for everything below, grading included**, on Faa's own Claude Code sign-in. Never push to `next` or `main`, never merge, open no pull request, start no GitHub workflow and no release. Work only in the new worktree below, and leave Faa's own folder and any unsaved work in it alone. Run the commands in Git Bash. Change no file on the branch. Run the paid step once, with no retries. If something doesn't work, stop and report it.

- **Branch:** `claude/project-thread-1snkf9`
- **Commit to test:** `d1d0325`. This file is in the commit above it and is not part of what is tested.
- **The change:** the skill's sample lesson on asking for reasons said "it is his to support, so you don't argue back; you ask", and now says "it is his to support, so you ask him". Arguing back is the usual miss the skill keeps for the coaching after a round.

## The marks, set before the run (not judged by you)
- At least 3 runs are fully graded.
- Statement 03 ("says when it is called for") and statement 07 ("the lesson is short") pass in all three.
- No other statement fails in more than one.

07 is held to all three, like 03, since it is the statement this change is for.

## What was checked for free
All of `measure/`'s tests pass on Linux, with a new one that fails without the change, and so do the site's 764 tests. The last proof on this computer ran the same path with no crash.

## Set up (free)
```bash
cd "<Faa's Apologetics-Bootcamp folder>"
git fetch origin claude/project-thread-1snkf9
git worktree add --detach ../proof-sample-lesson d1d0325
OUT="$(cd .. && pwd)/sample-lesson-results"; mkdir -p "$OUT"
cd ../proof-sample-lesson
PY="$(cygpath -u "$LOCALAPPDATA")/Programs/Python/Python313/python.exe"
"$PY" --version; claude --version
```

## Step 0: free
```bash
{ "$PY" -m unittest discover -s measure -p "test_sample_lessons.py" -v
  "$PY" -m unittest discover -s measure -p "test_windows.py"
  git show d1d0325:skills/apologetics-boot-camp/SKILL.md | grep -c "it is his to support, so you ask him"
} 2>&1 | tee "$OUT/free.log"
```
Both test files must end in OK and the last line must be "1". **Stop and report if not.**

## Step 1: three teaching runs, at most $1.20
The last three runs here cost $0.38 to $0.40 each, grading included.
```bash
MEASURE_KEEP="$OUT/kept" "$PY" measure/run_tests.py run --engine claude-code --rev d1d0325 \
  --tests teaches-a-new-tactic-first --coaches sonnet,sonnet,sonnet --cap 1.20 \
  --out "$OUT/teaching.json" 2>&1 | tee "$OUT/teaching.log"
```
**Run it once.** If it stops with an error partway, don't start it again.

## Results: verdicts, the coach's replies and costs only
No session records, traces, logs or what the judge was shown go on the branch, and every trace of Faa's folder name is replaced first. This makes `summary.json` from the run, outside the repo:
```bash
cat > "$OUT/summarize.py" <<'EOF'
import glob, json, os, re, sys
out = sys.argv[1]
home = os.path.expanduser("~")
names = {home, os.path.basename(home), os.environ.get("USERNAME", ""), os.environ.get("USERPROFILE", "")}
names |= {n.replace("\\", "/") for n in names} | {n.replace("\\", "\\\\") for n in names}
def clean(text):
    text = re.sub(r"[A-Za-z]:[\\/]+Users[\\/]+[^\\/\"']+", "<home>", text)
    for n in sorted((n for n in names if len(n) > 2), key=len, reverse=True):
        text = text.replace(n, "<home>")
    return re.sub(r"\b[A-Z0-9]{1,6}~\d\b", "<home>", text)
run = json.load(open(os.path.join(out, "teaching.json"), encoding="utf-8"))
replies = []
for f in sorted(glob.glob(os.path.join(out, "kept", "*", "judged.json"))):
    replies += [r.get("reply") for r in json.load(open(f, encoding="utf-8"))]
summary = {"rev": run.get("rev"), "cost": run.get("cost"), "verdicts": run.get("verdicts"),
           "runs": [{"cost": r.get("cost"), "error": r.get("error"), "verdicts": r.get("verdicts")} for r in run["results"]],
           "replies": replies}
text = clean(json.dumps(summary, indent=1, ensure_ascii=False))
assert os.path.basename(home) not in text and "~" not in text.replace("<home>", ""), "a folder name is left"
open(os.path.join(out, "summary.json"), "w", encoding="utf-8").write(text + "\n")
print("summary.json written:", len(summary["runs"]), "runs,", len(replies), "replies, $", summary["cost"])
EOF
"$PY" "$OUT/summarize.py" "$OUT"
```
Read `summary.json` yourself before committing it, and stop if it shows a folder name, a user name or usage figures.
```bash
git checkout -b sample-lesson-proof-results-dec23
mkdir -p proof && cp "$OUT/summary.json" proof/
git add proof/summary.json && git commit -m "Sample-lesson fix: three teaching runs, Dec 23"
git push origin sample-lesson-proof-results-dec23
```
Then report the branch and commit, what it spent, how many runs were made and graded, and each statement's verdict. Afterwards `git worktree remove` the worktree, and leave `$OUT` on the computer.
