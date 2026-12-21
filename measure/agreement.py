#!/usr/bin/env python3
"""Read a stored measure run and report, with no model call, what grading once would change.

  python3 measure/agreement.py votes FOLDER
      FOLDER holds the runs a measure kept (MEASURE_KEEP; the "measure-runs" artifact, unzipped).
      For every statement the runner's judge graded, it counts how often the first of its votes agrees
      with the majority it decided by, and what share of the runs' cost the judge was.
  python3 measure/agreement.py free FOLDER
      Runs each regex grader now in measure/evals on the coach's last words in the stored runs of its own
      test, and counts where it would fail, so a new free check can be tried on real replies before it counts.

Standard library only.
"""
import argparse
import glob
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import coverage  # noqa: E402
import run_tests  # noqa: E402


def stored_runs(folder):
    """[(test, one run of the runner's result)] from every result.json under folder."""
    out = []
    for path in sorted(glob.glob(os.path.join(folder, "**", "result.json"), recursive=True)):
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        for case in data.get("cases", []):
            for one in case.get("arms", {}).get("with", []):
                out.append((case.get("name"), one))
    return out


def votes(runs):
    graded = first_agrees = unanimous = 0
    total = judge = 0.0
    split = []
    for test, one in runs:
        total += one.get("costUsd") or 0.0
        judge += one.get("judgeCostUsd") or 0.0
        for g in one.get("graders", []):
            v = g.get("judgeVotes")
            if not v:
                continue
            graded += 1
            majority = sum(v) * 2 > len(v)
            first_agrees += v[0] == majority
            unanimous += len(set(v)) == 1
            if len(set(v)) > 1:
                split.append(f"{test}/{g['name']}: " + " ".join("PASS" if x else "FAIL" for x in v))
    print(f"{len(runs)} runs, {graded} statements graded by the judge.")
    if graded:
        print(f"The first vote agrees with the majority on {first_agrees} ({100 * first_agrees / graded:.1f}%); "
              f"all votes agree on {unanimous}.")
    if total:
        print(f"The judge was {100 * judge / total:.0f}% of the runs' cost (${judge:.2f} of ${total:.2f}).")
    for line in split:
        print("  split: " + line)


def free(runs):
    checks = {}
    for test in os.listdir(os.path.join(coverage.ROOT, coverage.EVALS)):
        base = os.path.join(coverage.ROOT, coverage.EVALS, test, "graders")
        for f in sorted(os.listdir(base)) if os.path.isdir(base) else []:
            with open(os.path.join(base, f), encoding="utf-8") as fh:
                spec = run_tests.front(fh.read())
            if spec.get("type") == "regex" and spec.get("target", "last_message") == "last_message":
                checks[f"{test}/{os.path.splitext(f)[0]}"] = spec
    replies = [(test, run_tests.final_reply(run_tests.run_trace(one))) for test, one in runs]
    replies = [(t, r) for t, r in replies if r is not None]
    print(f"{len(checks)} free checks on {len(replies)} stored replies.")
    for name, spec in sorted(checks.items()):
        own = [r for t, r in replies if t == name.split("/")[0]]
        fails = sum(not run_tests.regex_passes(spec, r) for r in own)
        print(f"  {name}: fails on {fails} of {len(own)}")


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("what", choices=("votes", "free"))
    parser.add_argument("folder")
    args = parser.parse_args()
    runs = stored_runs(args.folder)
    if not runs:
        sys.exit(f"no stored runs under {args.folder}")
    (votes if args.what == "votes" else free)(runs)
    return 0


if __name__ == "__main__":
    sys.exit(main())
