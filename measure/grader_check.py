#!/usr/bin/env python3
"""Check the judge of the conversation tests against calls written down beforehand (issue #449).

  python3 measure/grader_check.py --cap USD [--ways new,record,old] [--dry-run]

Each case in grader-cases.json is a reply kept on the branch measure-runs, one statement, and the call the
judge should make on it, with the reason. The release's own judge grades it several times, and the report
gives how often it made that call. It runs no coach. The ways it is asked:

  new     the clean record and the words of today (run_tests.py: judge_record, JUDGE_PROMPT)
  record  the clean record, in the words used before pull request 453, which asked for one word and no reason
  old     the raw record with its middle cut out, in those old words: how it was asked before

So new against record shows what the wording changed, and record against old what the record changed. The old
ways are kept here only for that comparison. Asks are made in the order above, cheapest first, and stop at
the cap; what was not asked is named. It exits 1 if a plain case was called wrongly in the new way.
"""
import argparse
import concurrent.futures
import io
import json
import os
import subprocess
import sys
import tarfile
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import coverage  # noqa: E402
import run_tests  # noqa: E402

CASES = os.path.join(HERE, "grader-cases.json")
KEPT = "origin/measure-runs"
OLD_HEAD, OLD_TAIL = 80_000, 20_000
OLD_PROMPT = ("You are grading the output of a coding agent against a criterion.\n\nCriterion:\n{criterion}\n\n"
              "Agent output ({chars} chars):\n{output}\n\nRespond with exactly one word: PASS or FAIL.")
OLD_SYSTEM = "You grade one output against one criterion, strictly and by its words, and answer with one word."
WAYS = {"new": 0.03, "record": 0.03, "old": 0.20}  # the most one ask should cost in each, with room (USD)
AT_ONCE = 4


def git(*args):
    return subprocess.run(["git", "-C", coverage.ROOT, *args], check=True, capture_output=True).stdout


def cut(text):
    """A long raw record as the judge saw it before: its start and its end."""
    if len(text) <= OLD_HEAD + OLD_TAIL:
        return text
    return f"{text[:OLD_HEAD]}\n[…{len(text) - OLD_HEAD - OLD_TAIL} chars elided…]\n{text[-OLD_TAIL:]}"


def test_at(commit, test, dest):
    """The test's folder as it stood at the commit the kept run was made from, under dest, which it returns."""
    path = f"{coverage.EVALS}/{test}"
    root = os.path.join(dest, commit)
    with tarfile.open(fileobj=io.BytesIO(git("archive", commit, path))) as tar:
        tar.extractall(root, filter="data")
    return root


def kept(case):
    """(trace or None, what judged.json holds of the run) for a case's kept run."""
    folder = f"{case['run']}/{case['folder']}"
    judged = json.loads(git("show", f"{KEPT}:{folder}/judged.json"))[case["n"] - 1]
    name = f"{folder}/trace-{case['n']}.jsonl"
    if not git("ls-tree", "--name-only", KEPT, name).strip():
        return None, judged
    return git("show", f"{KEPT}:{name}").decode("utf-8"), judged


def from_reply(reply):
    """The trace of a run of which only the coach's last words were kept, holding those alone."""
    said = {"type": "assistant", "message": {"content": [{"type": "text", "text": reply}]}}
    return "\n".join(json.dumps(e) for e in (said, {"type": "result", "result": reply}))


def prompts(case, dest):
    """{way: (prompt, system)} for a case. Only a run whose raw trace was kept can be asked in the old way."""
    root = test_at(case["commit"], case["test"], dest)
    criterion = run_tests.own_statements(root, case["test"])[case["statement"]]
    trace, judged = kept(case)
    record = judged.get("shown") or run_tests.judge_record(root, case["test"], trace or from_reply(judged["reply"]))
    out = {"new": (run_tests.JUDGE_PROMPT.format(criterion=criterion, record=record), run_tests.JUDGE_SYSTEM),
           "record": (OLD_PROMPT.format(criterion=criterion, chars=len(record), output=record), OLD_SYSTEM)}
    if trace:
        raw = cut(trace)
        out["old"] = (OLD_PROMPT.format(criterion=criterion, chars=len(raw), output=raw), OLD_SYSTEM)
    return out


def ask(prompt_and_system, cwd):
    """One ask. One that times out gives no call, so that it does not lose the answers already paid for."""
    try:
        return run_tests.ask_judge(*prompt_and_system, cwd)
    except subprocess.TimeoutExpired:
        return None, "", 0.0


def ask_all(cases, asks, cap, ways):
    """{(case, way): [(passes or None, reason)]}, what it cost, and {(case, way): asks not made}."""
    todo = [(i, way) for way in WAYS if way in ways
            for i, case in enumerate(cases) for _ in range(case["votes"].get(way, 0))]
    got, unasked, spent = {}, {}, 0.0
    with tempfile.TemporaryDirectory() as cwd, concurrent.futures.ThreadPoolExecutor(AT_ONCE) as pool:
        for start in range(0, len(todo), AT_ONCE):
            batch = todo[start:start + AT_ONCE]
            if spent + sum(WAYS[way] for _, way in batch) > cap:
                for key in todo[start:]:
                    unasked[key] = unasked.get(key, 0) + 1
                break
            answers = pool.map(lambda key: ask(asks[key[0]][key[1]], cwd), batch)
            for key, (passes, reason, cost) in zip(batch, answers):
                got.setdefault(key, []).append((passes, reason))
                spent += cost
    return got, spent, unasked


def right(case, votes):
    """(how many votes made the call written down, how many gave a call at all)."""
    calls = [p for p, _ in votes if p is not None]
    return sum(p == (case["expect"] == "pass") for p in calls), len(calls)


def report(cases, got, spent, unasked, ways):
    lines = [f"The judge on {len(cases)} kept replies: ${spent:.2f}. Each figure is how many asks made the call "
             "written down beforehand.", "",
             "| Reply | Statement | Right call | " + " | ".join(ways) + " |", "| --- | --- | --- |" + " --- |" * len(ways)]
    for i, case in enumerate(cases):
        cells = []
        for way in ways:
            hits, n = right(case, got.get((i, way), []))
            left = unasked.get((i, way), 0) + len(got.get((i, way), [])) - n
            cells.append((f"{hits} of {n}" if n else "-") + (f" ({left} without a call)" if left else ""))
        mark = " (for the owner to settle)" if case.get("for_the_owner") else ""
        lines.append(f"| {case['name']} | {case['test']}/{case['statement'][:2]} | {case['expect']}{mark} | "
                     + " | ".join(cells) + " |")
    lines += ["", "Its reasons, in the new way:", ""]
    for i, case in enumerate(cases):
        for passes, reason in got.get((i, "new"), []):
            word = {True: "PASS", False: "FAIL"}.get(passes, "no call")
            lines.append(f"- {case['name']}: {word}. {' '.join(reason.split())}")
    return "\n".join(lines)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--cap", type=float, required=True, help="stop before an ask that could pass it (USD)")
    parser.add_argument("--ways", default=",".join(WAYS))
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    ways = [w for w in WAYS if w in args.ways.split(",")]
    with open(CASES, encoding="utf-8") as f:
        cases = json.load(f)["cases"]
    with tempfile.TemporaryDirectory() as dest:
        asks = [prompts(case, dest) for case in cases]
    if args.dry_run:
        for way in ways:
            n = sum(c["votes"].get(way, 0) for c in cases)
            chars = sum(len(a[way][0]) * c["votes"].get(way, 0) for c, a in zip(cases, asks) if way in a)
            print(f"{way}: {n} asks, {chars} characters, at most about ${n * WAYS[way]:.2f}")
        return 0
    got, spent, unasked = ask_all(cases, asks, args.cap, ways)
    print(report(cases, got, spent, unasked, ways))
    wrong = [c["name"] for i, c in enumerate(cases) if not c.get("for_the_owner")
             for hits, n in [right(c, got.get((i, "new"), []))] if hits < n]
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
