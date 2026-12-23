#!/usr/bin/env python3
"""Which conversation tests run after a merge into next, and for how much (.github/workflows/coaching-tests.yml).

  python3 measure/after_merge.py BASE HEAD

Reads the blueprints that the merged pull requests close (the issues labelled mason-blueprint) for their line
"Spending cap: $N", and takes the tests the change can reach (coverage.py), as many as that pays for: those
whose own part changed before those whose group's or shared material did. Standard library only.
"""
import json
import os
import re
import subprocess
import sys

import coverage
from run_tests import COACH_RUN_MOST_USD

TEST_USD = 0.27  # what a test cost on average over the 160 runs kept by Dec 23, 2026
JOBS = 4  # measure.yml splits a run over this many, each with its part of the cap
CLOSES = re.compile(r"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+#(\d+)", re.I)
CAP = re.compile(r"^\W*Spending cap:\W*\$(\d+(?:\.\d{1,2})?)\W*$", re.M)


def agreed(bodies, issue):
    """The amount named by the blueprints these pull requests close, or None."""
    numbers = sorted({int(n) for body in bodies for n in CLOSES.findall(body or "")})
    caps = []
    for number in numbers:
        found = issue(number)
        if "mason-blueprint" in {label["name"] for label in found.get("labels", [])}:
            caps += CAP.findall(found.get("body") or "")[:1]
    return sum(map(float, caps)) if caps else None


def needs(n):
    """What n tests need in the cap: their usual cost, and in each job the room the runner keeps for a dear run."""
    return n * TEST_USD + min(n, JOBS) * COACH_RUN_MOST_USD


def pick(reached, cap):
    """(the tests to run, the tests the amount does not pay for). reached: {test: [why]}, as coverage.reached gives."""
    own = [t for t, why in reached.items() if any(w.startswith(("guards", "the test itself")) for w in why)]
    order = sorted(own) + sorted(set(reached) - set(own))
    n = len(order)
    while n and needs(n) > cap:
        n -= 1
    return order[:n], order[n:]


def gh(path):
    return json.loads(subprocess.run(["gh", "api", path], check=True, capture_output=True, encoding="utf-8").stdout)


def main(argv):
    base, head = argv[1:3]
    repo = "repos/" + os.environ["GITHUB_REPOSITORY"]
    pulls = gh(f"{repo}/commits/{head}/pulls")
    cap = agreed([p.get("body") for p in pulls], lambda n: gh(f"{repo}/issues/{n}"))
    tests = []
    if cap is None:
        said = "No blueprint names an amount for this merge, so no paid test runs. The release tests it."
    else:
        tests, left = pick(coverage.reached(base, head), cap)
        said = f"The blueprint allows ${cap:.2f}. Tests to run: {', '.join(tests) or 'none'}."
        if left:
            said += f" Left to the release, since the amount does not cover them: {', '.join(left)}."
    print(said)
    for name, text in (("GITHUB_STEP_SUMMARY", said + "\n"),
                       ("GITHUB_OUTPUT", f"tests={','.join(tests)}\ncap={cap or 0:.2f}\n")):
        if os.environ.get(name):
            with open(os.environ[name], "a", encoding="utf-8") as f:
                f.write(text)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
