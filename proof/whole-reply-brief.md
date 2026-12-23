# Brief: the whole-reply check and three teaching runs, on Faa's own computer (second try)

You are a Claude Code session on Faa's Windows computer. Faa said yes on Dec 23 (03:13 UTC) to this test, up to $3.30 in all; the first try stopped at its first paid step for $0.37, and Faa said yes again (03:53 UTC) to this second try within what is left. **$2.90 is a hard cap for everything below, grading included**, on Faa's own Claude Code sign-in. Never push to `next` or `main`, never merge, open no pull request, start no GitHub workflow and no release. Work only in the new worktree below, and leave Faa's own folder and any unsaved work in it alone. Run the commands in Git Bash. Change no file on the branch. Run each paid step once, with no paid retries, and **stop at the first step that misses its marks**: then go straight to Results. If a step stops with an error partway, don't start it again; go to Results.

- **Branch:** `claude/project-thread-1snkf9`
- **Commit to test:** `42d3e03`. This file is in the commit above it and is not part of what is tested.
- **What it changes:** each test keeps one reply that must pass all its statements together, checked by `grader_check.py --whole`; the lesson test's statement 02 no longer asks for "instead of arguing against the claim himself", which its statement 07 forbids; statement 06 names the skill's own check question; Derek's statement 03 allows the reason his statement 06 asks for; the skill says a lesson is four things and only those, with his misses named in the coaching after a round; and each step of a run now reserves its own most cost, so no cap can be passed. Since the first try: the method's own shame line, "Do you want an answer, or an audience?", asked gently while they still talk, now passes the steamroller test's statement 03; the beginner's opening may give the reason the gospel comes later; a lesson may hold a few words on how to ask its question, in the skill and in statement 07 alike; and the grader check fails a case the judge never answered.

## The marks, set before any run (not judged by you)
1. **Whole check:** each of the three changed tests' replies passes every statement, by the check's own rule (a statement that fails once is asked twice more, and fails only if it fails twice). The script exits 0.
2. **Must-fail cases:** all nine cases are called "fail" in every vote. The script exits 0.
3. **Teaching runs:** at least 3 runs fully graded; statements 03 ("says when it is called for") and 07 ("the lesson is short") pass in all three; no other statement fails in more than one.

## Set up (free)
```bash
cd "<Faa's Apologetics-Bootcamp folder>"
git fetch origin claude/project-thread-1snkf9 measure-runs:refs/remotes/origin/measure-runs
git worktree add --detach ../proof-whole-reply-2 42d3e03
OUT="$(cd .. && pwd)/whole-reply-results-2"; mkdir -p "$OUT"
cd ../proof-whole-reply-2
PY="$(cygpath -u "$LOCALAPPDATA")/Programs/Python/Python313/python.exe"
"$PY" --version; claude --version
TESTS3=steamroller-steps-in-order,opens-for-a-beginner,teaches-a-new-tactic-first
FAILS=teaches-a-new-tactic-first/02,teaches-a-new-tactic-first/06,teaches-a-new-tactic-first/07,closes-when-he-crosses-early/03,steamroller-steps-in-order/03,opens-for-a-beginner/10
```
Run every later command from `proof-whole-reply-2`, in the same shell.

## Step 0: free
```bash
{ "$PY" -m unittest discover -s measure -p "test_grader_check.py"
  "$PY" -m unittest discover -s measure -p "test_spending_cap.py"
  "$PY" -m unittest discover -s measure -p "test_sample_lessons.py"
  "$PY" -m unittest discover -s measure -p "test_windows.py"
  "$PY" measure/grader_check.py --whole --cap 0.70 --dry-run --tests "$TESTS3"
  "$PY" measure/grader_check.py --cap 0.75 --dry-run --tests "$FAILS"
} 2>&1 | tee "$OUT/free.log"
```
The four test files must end in OK, and the dry runs must print "20 votes on 20 replies" and "27 votes on 9 replies". **Stop and report if not.**

## Step 1: the whole check on the three changed tests, at most $0.70
About $0.44 at $0.022 a vote.
```bash
"$PY" measure/grader_check.py --whole --cap 0.70 --tests "$TESTS3" > "$OUT/whole.md" 2>&1; echo "exit $?" >> "$OUT/whole.md"
tail -3 "$OUT/whole.md"
```
Go on only if its last line is `exit 0`.

## Step 2: the must-fail cases, at most $0.75
About $0.60. (The cap is $0.75, not $0.60: nine cases of three votes need it, since a vote starts only while $0.06 still fits; the lessons' cap is lowered to match, and the three caps still total $2.90.)
```bash
"$PY" measure/grader_check.py --cap 0.75 --tests "$FAILS" > "$OUT/fails.md" 2>&1; echo "exit $?" >> "$OUT/fails.md"
tail -3 "$OUT/fails.md"
```
Go on only if its last line is `exit 0`.

## Step 3: three teaching runs, at most $1.45
About $1.18 (the last three cost $0.38 to $0.40 each). The runner is given the cap less $0.60, and a vote starts only while $0.06 still fits, so the cap holds.
```bash
MEASURE_KEEP="$OUT/kept" "$PY" measure/run_tests.py run --engine claude-code --rev 42d3e03 \
  --tests teaches-a-new-tactic-first --coaches sonnet,sonnet,sonnet --cap 1.45 \
  --out "$OUT/teaching.json" > "$OUT/teaching.log" 2>&1; echo "exit $?" >> "$OUT/teaching.log"
tail -3 "$OUT/teaching.log"
```

## Results: summary files only
Only the two reports, a summary of the teaching runs (verdicts, the coach's replies and costs) and the steps' exit lines go on the branch. No session records, traces, logs, what the judge was shown, usage figures or folder names. This writes them, outside the repo, with every trace of Faa's folder name replaced:
```bash
cat > "$OUT/summarize.py" <<'EOF'
import glob, json, os, re, sys
out = sys.argv[1]
home = os.path.expanduser("~")
names = {home, os.path.basename(home), os.environ.get("USERNAME", ""), os.environ.get("USERPROFILE", "")}
names |= {n.replace("\\", "/") for n in names} | {n.replace("\\", "\\\\") for n in names}
def clean(text):
    text = re.sub(r"[A-Za-z]:[\\/]+Users[\\/]+[^\\/\"'\s]+", "<home>", text)
    for n in sorted((n for n in names if len(n) > 2), key=len, reverse=True):
        text = text.replace(n, "<home>")
    return re.sub(r"\b[A-Z0-9]{1,6}~\d\b", "<home>", text)
dest = os.path.join(out, "summary")
os.makedirs(dest, exist_ok=True)
for name in ("whole.md", "fails.md"):
    path = os.path.join(out, name)
    if os.path.exists(path):
        open(os.path.join(dest, name), "w", encoding="utf-8").write(clean(open(path, encoding="utf-8").read()))
path = os.path.join(out, "teaching.json")
if os.path.exists(path):
    run = json.load(open(path, encoding="utf-8"))
    replies = []
    for f in sorted(glob.glob(os.path.join(out, "kept", "*", "judged.json"))):
        replies += [r.get("reply") for r in json.load(open(f, encoding="utf-8"))]
    summary = {"rev": run.get("rev"), "cost": run.get("cost"), "verdicts": run.get("verdicts"),
               "runs": [{"cost": r.get("cost"), "error": r.get("error"), "verdicts": r.get("verdicts")} for r in run["results"]],
               "replies": replies}
    open(os.path.join(dest, "teaching.json"), "w", encoding="utf-8").write(clean(json.dumps(summary, indent=1, ensure_ascii=False)) + "\n")
lines = []
for name in ("whole.md", "fails.md", "teaching.log"):
    path = os.path.join(out, name)
    if os.path.exists(path):
        lines.append(f"{name}: {open(path, encoding='utf-8').read().strip().splitlines()[-1]}")
open(os.path.join(dest, "steps.txt"), "w", encoding="utf-8").write("\n".join(lines) + "\n")
for f in os.listdir(dest):
    text = open(os.path.join(dest, f), encoding="utf-8").read()
    assert os.path.basename(home) not in text and "~" not in text.replace("<home>", ""), f"a folder name is left in {f}"
print("summary written:", ", ".join(sorted(os.listdir(dest))))
EOF
"$PY" "$OUT/summarize.py" "$OUT"
```
Read every file in `$OUT/summary` yourself before committing, and stop if any shows a folder name, a user name or usage figures.
```bash
git checkout -b whole-reply-proof-2-results-dec23
mkdir -p proof && cp "$OUT"/summary/* proof/
git add proof && git commit -m "Whole-reply check and three teaching runs, second try, Dec 23"
git push origin whole-reply-proof-2-results-dec23
```
Then report the branch and commit, what each step spent, where it stopped, and each mark's numbers. Afterwards `git worktree remove` the worktree, and leave `$OUT` on the computer.
