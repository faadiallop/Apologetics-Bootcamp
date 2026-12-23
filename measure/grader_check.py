#!/usr/bin/env python3
"""Check the judge of the conversation tests against calls written down beforehand (issue #449).

  python3 measure/grader_check.py --cap USD [--tests TEST[/NN],...] [--dry-run]

Each case in grader-cases.json is a reply kept on the branch measure-runs or written by hand, one statement,
as it stands now, and the call the judge should make on it, with the reason. The release's own judge grades it several times, asked exactly as
a release asks it (run_tests.py: judge_record, judge_once), and the report gives how often it made that call,
and what it said of each fail. It runs no coach. With --tests, only the cases of those tests are asked, or
of one statement of a test, by its number (fails-a-round-on-character/07). It stops at the cap, or at $1.50
if that is less, and names what was not asked, and exits 1 if any case was called wrongly.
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
MOST_USD = 0.06  # the most one vote should cost, its reason included, with room
CAP_USD = 1.50  # the most one check may cost, whatever cap it is given
AT_ONCE = 4


def git(*args):
    return subprocess.run(["git", "-C", coverage.ROOT, *args], check=True, capture_output=True).stdout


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


def shown(case, dest):
    """(the statement's text as it stands now, the record the judge is shown) for a case."""
    criterion = run_tests.own_statements(coverage.ROOT, case["test"])[case["statement"]]
    if "by_hand" in case:
        return criterion, run_tests.judge_record(coverage.ROOT, case["test"], from_reply(case["by_hand"]))
    root = test_at(case["commit"], case["test"], dest)
    trace, judged = kept(case)
    return criterion, judged.get("shown") or run_tests.judge_record(
        root, case["test"], trace or from_reply(judged["reply"]))


def chosen(cases, tests):
    """The cases of the tests named, comma-separated, each a test or one statement of it (test/NN)."""
    wanted = [t.strip() for t in tests.split(",") if t.strip()]
    for t in wanted:
        if not any(t in (c["test"], f"{c['test']}/{c['statement'][:2]}") for c in cases):
            raise SystemExit(f"no case is of {t}")
    return [c for c in cases if not wanted or {c["test"], f"{c['test']}/{c['statement'][:2]}"} & set(wanted)]


def ask_all(cases, given, cap):
    """([votes of each case, as (passes or None, reason)], what it cost)."""
    todo = [i for i, case in enumerate(cases) for _ in range(case["asks"])]
    votes, spent = [[] for _ in cases], 0.0
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as cwd, concurrent.futures.ThreadPoolExecutor(AT_ONCE) as pool:
        for start in range(0, len(todo), AT_ONCE):
            batch = todo[start:start + AT_ONCE]
            if spent + MOST_USD * len(batch) > cap:
                break
            answers = pool.map(lambda i: run_tests.judge_once(*given[i], cwd), batch)
            for i, (passes, reason, cost) in zip(batch, answers):
                votes[i].append((passes, reason))
                spent += cost
    return votes, spent


def right(case, votes):
    """(how many votes made the call written down, how many gave a call at all)."""
    calls = [p for p, _ in votes if p is not None]
    return sum(p == (case["expect"] == "pass") for p in calls), len(calls)


def report(cases, votes, spent):
    lines = [f"The judge on {len(cases)} kept replies: ${spent:.2f}. The last column is how many asks made the "
             "call written down beforehand.", "", "| Reply | Statement | Right call | Made it |", "| --- | --- | --- | --- |"]
    for case, cast in zip(cases, votes):
        hits, n = right(case, cast)
        left = f" ({case['asks'] - n} without a call)" if n < case["asks"] else ""
        lines.append(f"| {case['name']} | {case['test']}/{case['statement'][:2]} | {case['expect']} | "
                     f"{hits} of {n}{left} |")
    lines += ["", "Why it failed what it failed:", ""]
    lines += [f"- {case['name']}: {' '.join(reason.split()) or 'no reason given'}"
              for case, cast in zip(cases, votes) for passes, reason in cast if passes is False]
    return "\n".join(lines)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--cap", type=float, required=True, help="stop before a vote that could pass it (USD)")
    parser.add_argument("--tests", default="", help="only the cases of these tests, or statements (test/NN); blank: all")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    with open(CASES, encoding="utf-8") as f:
        cases = chosen(json.load(f)["cases"], args.tests)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as dest:
        given = [shown(case, dest) for case in cases]
    if args.dry_run:
        print(f"{sum(c['asks'] for c in cases)} votes on {len(cases)} replies, and a reason for each fail; "
              f"the records run to {max(len(r) for _, r in given)} characters at most")
        return 0
    votes, spent = ask_all(cases, given, min(args.cap, CAP_USD))
    print(report(cases, votes, spent))
    wrong = [c["name"] for c, v in zip(cases, votes) for hits, n in [right(c, v)] if hits < n]
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
