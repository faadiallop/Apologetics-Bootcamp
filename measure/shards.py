#!/usr/bin/env python3
"""Split the conversation tests over several jobs that run side by side, and join what they leave.

  python3 measure/shards.py share --part 1 --of 4 --rev REV --tests all --cap 220
  python3 measure/shards.py join  parts --rev REV --tests all --coaches sonnet --out results.json [--runs runs]
  python3 measure/shards.py times results.json

`share` prints one job's tests and its part of the cap, as two lines a workflow reads as step outputs. Every
job works the whole split out for itself from the same commit, so all of them reach the same one: the
longest tests are dealt first, each to the share with the least time so far, by the seconds in
measure/eval-times.json. A test with no time there is counted at the mean of those that have one.
Groups by religion are not used: the tests are uneven (22 of 45 are Islam's), and running one religion's tests
one after another costs no less, since each test reads its materials after its own prompt, where Claude's
cache can't carry them from one test to the next.

The shares' caps add up to the whole run's cap, so the run can't spend more by being split, but for the
one test each job may have under way when it reaches its own. A run of few tests stays in one job.

`join` puts the shares' results together as one run's, the file the release reads. A test that was asked for
and left no result, because its job failed or ran out of time, is kept as a run that did not finish, which
stops a release (release.py gate). When no job left any result, it writes none, as before the split.

`times` writes each test's seconds from a full run into measure/eval-times.json, so the next split is evener.
"""
import argparse
import json
import math
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import coverage  # noqa: E402

TIMES = os.path.join(HERE, "eval-times.json")
FEWEST_IN_A_SHARE = 6  # a job's setup is not worth it for fewer


def split(tests, of, times):
    """The tests in `of` shares, as even in time as dealing the longest first makes them. Some may be empty."""
    known = [times[t] for t in tests if t in times]
    mean = sum(known) / len(known) if known else 1.0
    used = max(1, min(of, len(tests) // FEWEST_IN_A_SHARE))
    shares, load = [[] for _ in range(of)], [0.0] * used
    for test in sorted(tests, key=lambda t: (-times.get(t, mean), t)):
        i = load.index(min(load))
        shares[i].append(test)
        load[i] += times.get(test, mean)
    return [sorted(s) for s in shares]


def share_cap(cap, share, tests):
    """A share's part of the cap, by its number of tests, rounded down so that the parts never pass the whole."""
    return math.floor(cap * 100 * len(share) / len(tests) + 1e-6) / 100 if tests else 0.0


def asked_tests(asked, rev):
    """The tests asked for, each once, in order."""
    return list(dict.fromkeys(coverage.tests(rev) if asked == "all" else [t for t in asked.split(",") if t]))


def join(parts, tests, coaches):
    """One run's results from the shares' (None when none left any): every row they left, in the order the tests
    were asked for, and a row that did not finish for each run they did not leave."""
    parts = [p for p in parts if p]
    if not parts:
        return None
    from run_tests import verdicts
    left = {}
    for part in parts:
        for row in part["results"]:
            left.setdefault((row["test"], row["coach"]), []).append(row)
    rows = []
    for test in tests:
        for coach in dict.fromkeys(coaches):
            got = left.pop((test, coach), [])
            rows += got + [{"test": test, "coach": coach, "verdicts": {}, "cost": 0.0,
                            "error": "not run: its share of the tests left no result"}
                           for _ in range(coaches.count(coach) - len(got))]
    rows += [row for extra in left.values() for row in extra]
    return {**parts[0], "results": rows, "verdicts": verdicts(rows),
            "cost": round(sum(r.get("cost") or 0.0 for r in rows), 4)}


def seconds(results):
    """{test: the mean seconds of its runs that finished}."""
    seen = {}
    for row in results["results"]:
        if row.get("seconds") and not row.get("error"):
            seen.setdefault(row["test"], []).append(row["seconds"])
    return {t: round(sum(s) / len(s)) for t, s in seen.items()}


def load(path):
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save(path, data):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
        f.write("\n")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("share")
    s.add_argument("--part", type=int, required=True)
    s.add_argument("--of", type=int, required=True)
    s.add_argument("--cap", type=float, required=True)
    j = sub.add_parser("join")
    j.add_argument("parts")
    j.add_argument("--coaches", default="sonnet")
    j.add_argument("--out", required=True)
    j.add_argument("--runs", help="also copy the runs the shares kept (parts/*/runs) into this folder")
    for p in (s, j):
        p.add_argument("--rev", default="HEAD")
        p.add_argument("--tests", default="all")
    t = sub.add_parser("times")
    t.add_argument("results")
    args = parser.parse_args()

    if args.cmd == "times":
        times = load(TIMES)
        times["seconds"] = dict(sorted({**times["seconds"], **seconds(load(args.results))}.items()))
        save(TIMES, times)
        return 0

    tests = asked_tests(args.tests, args.rev)
    if args.cmd == "share":
        if not 1 <= args.part <= args.of:
            sys.exit(f"no part {args.part} of {args.of}")
        share = split(tests, args.of, (load(TIMES) or {}).get("seconds", {}))[args.part - 1]
        print(f"tests={','.join(share)}")
        print(f"cap={share_cap(args.cap, share, tests):.2f}")
        return 0

    folders = [os.path.join(args.parts, d) for d in sorted(os.listdir(args.parts))] if os.path.isdir(args.parts) else []
    for folder in folders if args.runs else []:
        if os.path.isdir(os.path.join(folder, "runs")):
            shutil.copytree(os.path.join(folder, "runs"), args.runs, dirs_exist_ok=True)
    whole = join([load(os.path.join(d, "results.json")) for d in folders], tests, args.coaches.split(","))
    if whole is None:
        print("No share of the tests left a result.")
        return 0
    save(args.out, whole)
    from run_tests import show
    show(whole)
    return 0


if __name__ == "__main__":
    sys.exit(main())
