#!/usr/bin/env python3
"""Check the judge of the conversation tests against calls written down beforehand (issue #449).

  python3 measure/grader_check.py --cap USD [--tests TEST[/NN],...] [--whole] [--dry-run]

Each case in grader-cases.json is a reply kept on the branch measure-runs, a reply copied in from elsewhere
with its source, or one written by hand, one statement, as it stands now, and the call the judge should make on
it, with the reason. The release's own judge grades it several times, asked exactly as
a release asks it (run_tests.py: judge_record, judge_once), and the report gives how often it made that call,
and what it said of each fail. It runs no coach. With --tests, only the cases of those tests are asked, or
of one statement of a test, by its number (fails-a-round-on-character/07). It stops at the cap, or at $1.50
if that is less, and names what was not asked, and exits 1 if any case was called wrongly.

With --whole it asks instead whether each test's statements can all be met by one reply: every test keeps one
case whose statement is "all", a reply that must pass every statement of its test as they stand (Dec 23, 2026:
two statements of one test asked for opposite things three times in one night, and each was found only by
paying for a release). Each statement is asked once, and one that fails is asked twice more; it is called
wrongly when it fails twice, as a release counts a failure (PLAN.md, section 7). That check stops at its cap,
or at $6.00 if that is less, enough for every test.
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
MOST_USD = run_tests.JUDGE_VOTE_MOST_USD
CAP_USD = 1.50  # the most one check may cost, whatever cap it is given
WHOLE_CAP_USD = 6.00  # every test's statements once, about 200 votes at the $0.022 a vote of Dec 23, with room
WHOLE_FAILS = 2  # a statement fails a whole reply when it fails this often in its three asks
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


def written(case):
    """The reply a case holds itself, written by hand or copied in with its source, or None for a kept run."""
    return case.get("by_hand", case.get("reply"))


def shown(case, dest):
    """(the statement's text as it stands now, the record the judge is shown) for a case."""
    criterion = run_tests.own_statements(coverage.ROOT, case["test"])[case["statement"]]
    if written(case) is not None:
        return criterion, run_tests.judge_record(coverage.ROOT, case["test"], from_reply(written(case)))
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


def whole(cases):
    """The "all" cases made into one case for each statement of their test as it stands, to pass, asked once."""
    out = []
    for case in cases:
        for statement in run_tests.own_statements(coverage.ROOT, case["test"]):
            out.append({**case, "name": f"{case['name']} ({statement[:2]})", "statement": statement,
                        "expect": "pass", "asks": 1})
    return out


def wrong_whole(votes):
    """A statement fails a whole reply when it fails twice, or fails once and the cap left no room to ask it
    twice more, since a single fail then stands unanswered."""
    fails, calls = sum(p is False for p, _ in votes), sum(p is not None for p, _ in votes)
    return fails >= WHOLE_FAILS or (fails >= 1 and calls < 1 + WHOLE_FAILS)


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
    parser.add_argument("--whole", action="store_true", help="whether one reply can meet all of each test's statements")
    args = parser.parse_args()
    with open(CASES, encoding="utf-8") as f:
        every = json.load(f)["cases"]
    if args.whole:
        cases = whole(c for c in every if c["statement"] == "all" and (
            not args.tests.strip() or c["test"] in {t.strip() for t in args.tests.split(",")}))
        if not cases:
            raise SystemExit(f"no test of {args.tests} keeps a reply for all its statements")
    else:
        cases = chosen([c for c in every if c["statement"] != "all"], args.tests)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as dest:
        given = [shown(case, dest) for case in cases]
    if args.dry_run:
        print(f"{sum(c['asks'] for c in cases)} votes on {len(cases)} replies, and a reason for each fail; "
              f"the records run to {max(len(r) for _, r in given)} characters at most")
        return 0
    cap = min(args.cap, WHOLE_CAP_USD if args.whole else CAP_USD)
    votes, spent = ask_all(cases, given, cap)
    if args.whole:
        # A statement the judge gave no call on is asked once more, since no answer says nothing of the reply (the
        # whole check of Dec 23, 2026 went red on one such statement, varies-repeat-openings-and-partings 02, with
        # every other statement met). Then a statement that failed once is asked twice more, as a release runs a
        # failure again.
        silent = [i for i, v in enumerate(votes) if not any(p is not None for p, _ in v)]
        more, extra = ask_all([{**cases[i], "asks": 1} for i in silent], [given[i] for i in silent], cap - spent)
        for i, v in zip(silent, more):
            votes[i] += v
        spent += extra
        again = [i for i, v in enumerate(votes) if any(p is False for p, _ in v)]
        more, extra = ask_all([{**cases[i], "asks": WHOLE_FAILS} for i in again], [given[i] for i in again], cap - spent)
        for i, v in zip(again, more):
            votes[i] += v
        spent += extra
    print(report(cases, votes, spent))
    # A case the judge made no call on proves nothing, so it fails the check: never asked, as the cap was
    # reached, or asked and answered with neither word (Dec 23, 2026: a report read "0 of 0" and exited 0).
    uncalled = [c["name"] for c, v in zip(cases, votes) if not any(p is not None for p, _ in v)]
    if uncalled:
        print(f"\nNo call was made, so these prove nothing: {', '.join(uncalled)}")
    if args.whole:
        return 1 if uncalled or any(wrong_whole(v) for v in votes) else 0
    wrong = [c["name"] for c, v in zip(cases, votes) for hits, n in [right(c, v)] if hits < n]
    return 1 if wrong or uncalled else 0


if __name__ == "__main__":
    sys.exit(main())
