#!/usr/bin/env python3
"""Ask the conversation tests of the site's own coach (blueprint #391, D8).

  python3 measure/ask_tests.py run --rev REV --tests a,b --coaches site --out F --cap USD [--dry-run]

A coach named `site` is the one the setting (site/coach.json) names for training. `site:` and a coach's name, such as
site:haiku:low:no-thinking:helps, asks that one, for that run alone. Each test is put to the site's own turn endpoint,
on a database in memory, with the local copy's bridge behind it, so the coach answers on the owner's plan
(site/conversations/). measure/site-tests.json says of each test its group, its fields, the round and drill under way,
and how it is asked: "turn" this way, "app" only as the Claude app runs it: those are handed to run_tests.py on Sonnet, inside the same
cap, and their results carry the run's coach and say they were asked the app's way. A dry run names them and leaves
them out. `screen`, with --baseline, asks tests again and lists what fails that passed there, as run_tests.py's does.
Any other coach, such as sonnet, asks the skill as today: run_tests.py is run as it is.

--dry-run writes each request whole to --out, gives the likely cost, and sends nothing.

This way needs the site's packages and the rules index: in site/, `npm ci` and `node scripts/fetch-rules.mjs`.
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import coverage  # noqa: E402
import run_tests as rt  # noqa: E402

TABLE = os.path.join(HERE, "site-tests.json")
ASK = os.path.join(coverage.ROOT, "site", "conversations", "ask.mjs")
# What a result says of how its test was asked, in fields of its own: its coach stays the name asked for.
# What a dry run counts for a reply with its thinking, and for one vote of the judge (about $0.022 on Dec 23).
COACH_REPLY_TOKENS = 1000
JUDGE_VOTE_LIKELY_USD = 0.022
KEPT = ("model", "effort", "thinking", "helps", "requests", "first_word_ms", "first_sentence_ms")


def is_site(coach):
    return coach == "site" or coach.startswith("site:")


def named(coach):
    """The coach's name after `site:`, or None for the setting's."""
    return coach.partition(":")[2] or None


def read_table():
    with open(TABLE, encoding="utf-8") as f:
        return json.load(f)


def specs(root, tests, rev):
    """What the site's turn is given for each test: the table's row, and the test's own words."""
    table = read_table()
    others = [t for t in tests if table.get(t, {}).get("how") != "turn"]
    if others:
        sys.exit(f"Not asked the site's way, so nothing was asked: {', '.join(others)}. measure/site-tests.json "
                 "lists the tests that are.")
    out = {}
    for test in tests:
        prompt, files = rt.given(root, test)
        out[test] = {**table[test], "name": test, "prompt": prompt,
                     "soFar": files.get("so-far.md") or files.get("conversation.md") or "",
                     "log": files["training-log.md"]}
    return out


def put(tests, coach, dry):
    """Puts the tests to the site's turn with a coach: what came of each."""
    done = subprocess.run(["node", ASK], input=json.dumps({"tests": tests, "coach": named(coach), "dry": dry}),
                          capture_output=True, encoding="utf-8", check=False, timeout=900)
    try:
        return json.loads(done.stdout)
    except ValueError:
        sys.exit(f"The tests could not be put to the site's turn: {done.stderr.strip()[-600:]}")


def with_card(log, saved):
    """The training log as it would stand after a turn that saved his card: a new card above the older one, then the
    card's fields as the site holds them."""
    card = saved["body"].strip()
    if card and card not in log:
        older = log.find("\n## ")
        head, rest = (log[:older], log[older:]) if older >= 0 else (log.rstrip(), "")
        log = f"{head.rstrip()}\n\n{card}\n{rest}"
    after = rt.file_block("training-log.md", log).strip()
    if saved["fields"]:
        after += ("\n\nIts fields, as the website holds them:\n" +
                  json.dumps(saved["fields"], ensure_ascii=False, separators=(",", ":")))
    return after


def judge_record(root, test, got):
    """What the judge is shown of a turn, under the headings of run_tests.judge_record."""
    prompt, files = rt.given(root, test)
    saved = got["saved"]
    record = "\n\n".join([
        "# What the trainee asked for", prompt,
        "# The files placed beside the coach, whole, as they stood before the turn",
        "".join(rt.file_block(n, t) for n, t in sorted(files.items())).strip(),
        "# What the coach did, in order",
        "\n".join(f"{n}. {step}" for n, step in enumerate(got["steps"], 1)) or "(Nothing.)",
        "# What the trainee heard: every word the coach said, whole",
        f'<words number="1">\n{got["heard"]}\n</words>',
        "# The files the coach changed, whole, as they stood after the turn",
        with_card(files["training-log.md"], saved) if saved else "(None: the coach changed no file.)"])
    if len(record) > rt.JUDGE_MOST_CHARS:
        raise rt.CannotShow(f"the run's record is {len(record)} characters long, over the {rt.JUDGE_MOST_CHARS} a judge is sent")
    return record


def judge(root, rev, row, got, cwd, left):
    """The script's checks, then one vote of the judge on each statement: what the votes cost. left: what of the cap
    is not yet spent; a vote is asked only while the dearest vote still fits in it."""
    for sid, spec in rt.free_checks(row["test"], rev).items():
        row["verdicts"][sid] = {"passes": rt.regex_passes(spec, got["heard"]), "reason": "free check"}
    spent, missing, record, why = 0.0, [], None, "the judge gave no vote"
    try:
        record = judge_record(root, row["test"], got)
    except rt.CannotShow as e:
        why = str(e)
    for sid, criterion in rt.own_statements(root, row["test"]).items():
        passes = None
        for _ in range(2):  # a second try only when the first gave no vote
            if record is None or passes is not None or spent + rt.JUDGE_VOTE_MOST_USD > left:
                break
            passes, reason, cost = rt.judge_once(criterion, record, cwd)
            spent += cost
        if passes is None:
            missing.append(sid)
        else:
            row["verdicts"][sid] = {"passes": passes,
                                    "reason": "judge: " + ("PASS" if passes else reason or "FAIL, no reason given")}
    if missing:
        if record is not None and spent + rt.JUDGE_VOTE_MOST_USD > left:
            why = "the cap was reached"
        row["error"] = f"not graded, since {why}: {', '.join(missing)}"
    return spent


def likely_cost(root, plan):
    """What the plan should cost. plan: [(test, group, request)], in the order it would be asked. A group's first
    request writes the cache with its materials and the later ones read it. A test asked as two turns is judged once."""
    total, written, judged = 0.0, set(), set()
    for test, group, request in plan:
        price = rt.PRICES[request["model"]]
        tokens = len(json.dumps(request, ensure_ascii=False)) / rt.ESTIMATE_CHARS_PER_TOKEN_LOW
        cache = "cache_read" if (request["model"], group) in written else "cache_write"
        written.add((request["model"], group))
        # A request of Haiku's past 100,000 tokens is billed at five times every rate.
        over = 5 if "haiku" in request["model"] and tokens > 100_000 else 1
        total += over * (tokens * price[cache] + COACH_REPLY_TOKENS * price["output"]) / 1e6
        if (test, request["model"]) not in judged:
            judged.add((test, request["model"]))
            total += len(rt.own_statements(root, test)) * JUDGE_VOTE_LIKELY_USD
    return total


def as_today(root, tests, coaches, cap):
    """Runs the tests that are asked only the app's way, with today's runner on Sonnet, once for each of the run's
    coaches, under whose name each result is kept."""
    rows = rt.run_claude_code(root, [(t, "sonnet") for t in tests for _ in coaches], cap, "full run")
    seen = {}
    for row in rows:
        n = seen[row["test"]] = seen.get(row["test"], 0) + 1
        row.update({"coach": coaches[n - 1], "asked": "app"})
    return rows


def against(out, data, tests, baseline):
    """Adds to a screen's saved results what now fails that passed in the baseline, and the other way; 1 if any."""
    with open(baseline, encoding="utf-8") as f:
        base = json.load(f)["verdicts"]
    changes = {name: [(t, s) for t in tests for s, v in data["verdicts"].get(t, {}).items()
                      if base.get(t, {}).get(s) == was and v == now]
               for name, was, now in (("regressions", "pass", "fail"), ("gains", "fail", "pass"))}
    data.update(changes)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
    print(f"  {len(changes['regressions'])} statements now fail that passed; "
          f"{len(changes['gains'])} now pass that failed")
    return 1 if changes["regressions"] else 0


def drop_keys():
    """Neither the coach nor the judge is given an API key: Claude Code would bill it instead of the plan."""
    for key in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"):
        os.environ.pop(key, None)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    first = argparse.ArgumentParser(add_help=False)
    first.add_argument("--coaches", default="sonnet")
    first.add_argument("--engine", default="api")
    known = first.parse_known_args()[0]
    coaches = known.coaches.split(",")
    if not any(map(is_site, coaches)):
        if known.engine == "claude-code":
            drop_keys()
        return rt.main()
    drop_keys()

    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("cmd", choices=("run", "screen"))
    parser.add_argument("--rev", default="HEAD")
    parser.add_argument("--tests", default="all")
    parser.add_argument("--coaches", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--cap", type=float, required=True)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--baseline", help="with screen: a stored full run to compare with")
    parser.add_argument("--engine", help="not read: the site's way always runs on the owner's plan")
    parser.add_argument("--root", default=coverage.ROOT)
    args = parser.parse_args()
    if not all(map(is_site, coaches)):
        sys.exit("Ask the site's coach and the skill in runs of their own.")
    if args.cmd == "screen":
        if not args.baseline:
            parser.error("screen needs --baseline")
        coaches = coaches[:1]  # asked again once

    tests = coverage.tests(args.rev) if args.tests == "all" else [t for t in args.tests.split(",") if t]
    # All of them means all that are asked the site's way; one that stays with the Claude app is named and left out.
    table = read_table()
    stay = [t for t in tests if table.get(t, {}).get("how") == "app"]
    tests = [t for t in tests if t not in stay]
    if stay:
        print(f"Not asked the site's way, since the Claude app runs them: {', '.join(stay)}."
              + ("" if args.dry_run else " They run on Sonnet as today."))
    spec = specs(args.root, tests, args.rev)
    # Every request is made before any is sent, so that a name or a row that cannot be asked stops the run whole.
    made = {coach: dict(zip(tests, put([spec[t] for t in tests], coach, dry=True))) for coach in dict.fromkeys(coaches)}
    wrong = [f"{t}: {one['error']}" for each in made.values() for t, one in each.items() if "error" in one]
    if wrong:
        sys.exit("Nothing was asked.\n" + "\n".join(wrong))

    # Group by group, so that the tests of one group share its cached materials.
    plan = [(test, coach) for test in sorted(tests, key=lambda t: spec[t]["group"]) for coach in coaches]
    if args.dry_run:
        requests = [{"test": t, "coach": c, "request": request} for t, c in plan
                    for request in (made[c][t]["request"], *made[c][t]["later"])]
        likely = likely_cost(args.root, [(r["test"], spec[r["test"]]["group"], r["request"]) for r in requests])
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump({"kind": "dry run", "likely_cost_usd": round(likely, 4), "not_asked": stay, "requests": requests}, f,
                      indent=1, ensure_ascii=False)
        print(f"dry run: {len(plan)} runs; likely about ${likely:.2f} (the cap is ${args.cap:.2f}). Nothing was sent; "
              f"each request is in {args.out}.")
        return 0
    rows, spent = [], 0.0
    for test, coach in plan:
        row = {"test": test, "coach": coach, "verdicts": {}, "cost": 0.0}
        rows.append(row)
        most = rt.COACH_RUN_MOST_USD * (2 if spec[test].get("then") else 1)
        if spent + most > args.cap:
            row["error"] = "cap reached"
            continue
        started = time.monotonic()
        got = put([spec[test]], coach, dry=False)[0]
        if "error" in got:
            row["error"] = got["error"]
            spent += most  # what a failed turn used is not known, so the most is held back
            continue
        row.update({"asked": "site", **{k: got[k] for k in KEPT}})
        with tempfile.TemporaryDirectory() as tmp:
            row["cost"] = got["cost"] + judge(args.root, args.rev, row, got, tmp, args.cap - spent - got["cost"])
            with open(os.path.join(tmp, "turn.json"), "w", encoding="utf-8") as f:
                json.dump({**got, "verdicts": row["verdicts"]}, f, indent=1, ensure_ascii=False)
            # A kept run's folder carries the coach's name, and a job can't upload one with a colon in it.
            rt.keep_run(tmp, "screen" if args.cmd == "screen" else "full run", test, coach.replace(":", "_"))
        # How long the run took, its grading included, so that shards.py can even out the jobs.
        row["seconds"] = round(time.monotonic() - started)
        spent += row["cost"]
    if stay:
        rows += as_today(args.root, stay, coaches, args.cap - spent)
    kind = "screen" if args.cmd == "screen" else "full run"
    data = rt.save(args.out, args.rev, kind, rows)
    rt.show(data)
    return against(args.out, data, [*tests, *stay], args.baseline) if args.cmd == "screen" else 0


if __name__ == "__main__":
    sys.exit(main())
