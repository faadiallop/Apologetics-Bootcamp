#!/usr/bin/env python3
"""Ask the conversation tests of the site's own coach (blueprint #391, D8).

  python3 measure/ask_tests.py run --rev REV --tests a,b --coaches site --out F --cap USD [--dry-run]

A coach named `site` is the one the setting (site/coach.json) names for training. `site:` and a coach's name, such as
site:haiku:low:no-thinking:helps, asks that one, for that run alone. Each test is put to the site's own turn endpoint,
on a database in memory, with the local copy's bridge behind it, so the coach answers on the owner's plan
(site/conversations/). measure/site-tests.json says of each test its group, its fields, the round and drill under way,
and how it is asked. Any other coach, such as sonnet, asks the skill as today: run_tests.py is run as it is.

--dry-run writes each request whole to --out, gives the likely cost, and sends nothing.

This way needs the site's packages and the rules index: in site/, `npm ci` and `node scripts/fetch-rules.mjs`.
"""
import argparse
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import coverage  # noqa: E402
import run_tests as rt  # noqa: E402

TABLE = os.path.join(HERE, "site-tests.json")
ASK = os.path.join(coverage.ROOT, "site", "conversations", "ask.mjs")


def is_site(coach):
    return coach == "site" or coach.startswith("site:")


def named(coach):
    """The coach's name after `site:`, or None for the setting's."""
    return coach.partition(":")[2] or None


def specs(root, tests, rev):
    """What the site's turn is given for each test: the table's row, and the test's own words."""
    with open(TABLE, encoding="utf-8") as f:
        table = json.load(f)
    others = [t for t in tests if table.get(t, {}).get("how") != "turn"]
    if others:
        sys.exit(f"Not asked the site's way, so nothing was asked: {', '.join(others)}. measure/site-tests.json "
                 "lists the tests that are.")
    out = {}
    for test in tests:
        prompt, files = rt.given(root, test)
        out[test] = {**table[test], "name": test, "prompt": prompt,
                     "soFar": files["so-far.md"], "log": files["training-log.md"]}
    return out


def put(tests, coach, dry):
    """Puts the tests to the site's turn with a coach: what came of each."""
    done = subprocess.run(["node", ASK], input=json.dumps({"tests": tests, "coach": named(coach), "dry": dry}),
                          capture_output=True, encoding="utf-8", check=False, timeout=900)
    try:
        return json.loads(done.stdout)
    except ValueError:
        sys.exit(f"The tests could not be put to the site's turn: {done.stderr.strip()[-600:]}")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    first = argparse.ArgumentParser(add_help=False)
    first.add_argument("--coaches", default="sonnet")
    first.add_argument("--engine", default="api")
    known = first.parse_known_args()[0]
    coaches = known.coaches.split(",")
    if not any(map(is_site, coaches)):
        return rt.main()

    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("cmd", choices=("run",))
    parser.add_argument("--rev", default="HEAD")
    parser.add_argument("--tests", default="all")
    parser.add_argument("--coaches", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--cap", type=float, required=True)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--engine", help="not read: the site's way always runs on the owner's plan")
    parser.add_argument("--root", default=coverage.ROOT)
    args = parser.parse_args()
    if not all(map(is_site, coaches)):
        sys.exit("Ask the site's coach and the skill in runs of their own.")

    tests = coverage.tests(args.rev) if args.tests == "all" else [t for t in args.tests.split(",") if t]
    spec = specs(args.root, tests, args.rev)
    # Every request is made before any is sent, so that a name or a row that cannot be asked stops the run whole.
    made = {coach: dict(zip(tests, put([spec[t] for t in tests], coach, dry=True))) for coach in dict.fromkeys(coaches)}
    wrong = [f"{t}: {one['error']}" for each in made.values() for t, one in each.items() if "error" in one]
    if wrong:
        sys.exit("Nothing was asked.\n" + "\n".join(wrong))

    rows = []
    # Group by group, so that the tests of one group share its cached materials.
    for test in sorted(tests, key=lambda t: spec[t]["group"]):
        for coach in coaches:
            got = put([spec[test]], coach, dry=False)[0]
            row = {"test": test, "coach": coach, "verdicts": {}, "cost": 0.0}
            rows.append(row)
            if "error" in got:
                row["error"] = got["error"]
    rt.show(rt.save(args.out, args.rev, "full run", rows))
    return 0


if __name__ == "__main__":
    sys.exit(main())
