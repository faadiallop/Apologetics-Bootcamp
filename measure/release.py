#!/usr/bin/env python3
"""The release's decisions, for .github/workflows/release.yml (measure/PLAN.md, section 7).

Run from the repo:
  python3 measure/release.py summary FROM TO [--measure results.json]
      The release's record: every change from FROM (main) to TO (the commit to
      release), its tier, whether the site deploys, and the measure.
  python3 measure/release.py site FROM TO
      Whether the release deploys the site: prints "deploy", "schema" (the
      database changed, so the author applies it first) or "none".
  python3 measure/release.py last ISSUES.json MAIN
      The newest release that went out, from the repo's issues labelled "release"
      (as GitHub's REST API lists them): prints its number, its commit and when it
      went out, or nothing if none has.
  python3 measure/release.py due [WHEN] [--now ISO]
      Whether a scheduled run prepares a release, given when the last one went
      out: prints "yes" unless one went out since Monday (UTC), else "no".
  python3 measure/release.py compare ISSUES.json MAIN RESULTS.json --baseline-out F
      The tests holding a statement that passed at the last release and fails
      now, comma-separated, to be run again; and F, the last release's measure
      as run_tests.py's screen reads a stored run. Prints nothing if there are none.
  python3 measure/release.py gate ISSUES.json MAIN RESULTS.json ROUND [--confirm SCREEN.json]
      Whether a prepared release goes, from the measure's results, the last
      release's record, the site round's result and the run again: exits 0 to
      go, 1 to stop, and prints the reasons to stop, or the notes on going.
  python3 measure/release.py failure STAGE SHA BASE RUN_URL [--reasons F] [--moved yes] [--why W]
      The issue the release files in the task queue when STAGE (look, checks,
      gate, publish or schema) went wrong: prints its title, then its body.

A script decides these, not a model (PLAN.md, section 2). Standard library only.
"""
import argparse
import datetime
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from coverage import EVALS, ROOT, git  # noqa: E402  (git access, and where the tests are)

# What the site bundles when it is built (PLAN.md, section 7, "Deploying the site").
SITE_PATHS = ("site/", "skills/apologetics-boot-camp/SKILL.md", "skills/apologetics-boot-camp/sops/",
              "skills/apologetics-boot-camp/fixed/")
SCHEMA = "site/schema.sql"
MARK = "<!-- release {sha} from {base} -->"
MARK_RE = re.compile(r"<!-- release ([0-9a-f]{40}) from ([0-9a-f]{40}) -->")
# A statement the record lists as not passing: "- `test/statement`".
FAILING_RE = re.compile(r"^- `([^`/]+)/([^`]+)`$")


def changed(base, head):
    return [p for p in git("diff", "--name-only", base, head).splitlines() if p]


def site(base, head):
    files = changed(base, head)
    if SCHEMA in files:
        return "schema"
    return "deploy" if any(f.startswith(SITE_PATHS) for f in files) else "none"


def is_ancestor(a, b):
    return subprocess.run(["git", "-C", ROOT, "merge-base", "--is-ancestor", a, b],
                          capture_output=True).returncode == 0


def changes(base, head):
    """Each change on the first-parent line: a merged pull request, or a commit made on next itself."""
    out = []
    for line in git("log", "--first-parent", "--reverse", "--format=%H%x00%P%x00%s%x00%b%x1e",
                    f"{base}..{head}").split("\x1e"):
        if not line.strip():
            continue
        sha, parents, subject, body = line.strip("\n").split("\x00")
        parents = parents.split()
        m = re.match(r"Merge pull request #(\d+)", subject)
        if m and len(parents) == 2:
            if is_ancestor(parents[1], base):
                continue  # it only brings in what main already has
            title = next((l.strip() for l in body.splitlines() if l.strip()), subject)
            out.append({"pr": int(m.group(1)), "title": title, "from": parents[0], "to": sha})
        else:
            out.append({"pr": None, "title": subject, "from": parents[0] if parents else base, "to": sha})
    return out


def tier(base, head):
    """The tier script's verdict on one change, or None if it can't be run."""
    try:
        out = subprocess.run([sys.executable, os.path.join(HERE, "gate.py"), base, head, "--json",
                              "--no-script-checks"], capture_output=True, encoding="utf-8", check=True,
                             env={**os.environ, "GATE_REPO": ROOT}).stdout
        return json.loads(out)
    except (subprocess.CalledProcessError, json.JSONDecodeError):
        return None


def measure_lines(path):
    if not path or not os.path.exists(path):
        return ["**Not run.** No key for the tests is in the `measure` environment yet, so the "
                "conversation tests did not run on this release. Read the changes to the skill above "
                "with that in mind."]
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    by_model = {}
    for row in data["results"]:
        n = by_model.setdefault(row["coach"], [0, 0])
        n[0] += sum(v["passes"] for v in row["verdicts"].values())
        n[1] += len(row["verdicts"])
    runs = {}
    for row in data["results"]:
        runs[row["test"]] = runs.get(row["test"], 0) + 1
    n_runs = max(runs.values(), default=0)
    times = {1: "once", 2: "twice", 3: "three times"}.get(n_runs, f"{n_runs} times")
    lines = [f"Every test, {times} (cost ${data['cost']:.2f}):", ""]
    lines += [f"- {model}: {p} of {n} statements pass" for model, (p, n) in by_model.items()]
    bad = [(t, s, v) for t, stmts in data["verdicts"].items() for s, v in stmts.items() if v != "pass"]
    if bad:
        lines += ["", "Failing in its one run:" if n_runs == 1 else f"Failing, two runs of {n_runs} or more:", ""]
        lines += [f"- `{t}/{s}`" for t, s, v in bad]
    errors = [r for r in data["results"] if r.get("error")]
    if errors:
        lines += ["", "Runs that failed to finish:", ""]
        lines += [f"- `{r['test']}` ({r['coach']}): {r['error']}" for r in errors]
    return lines


def summary(base, head, measure):
    """The record of a release that went out. Nobody need read it: the copies are brought up to
    main from it (CLAUDE.md), and the testers' judge takes from the records' times which sessions
    are new (judge.py)."""
    rows = changes(base, head)
    lines = [
        f"This release moved `main` from `{base[:8]}` to `{head[:8]}`. Trainees hear it from their next session.",
        "",
        "## What changes",
        "",
    ]
    for r in rows:
        v = tier(r["from"], r["to"])
        name = f"#{r['pr']} " if r["pr"] else ""
        t = f"Tier {v['tier']}" if v else "tier unknown"
        lines.append(f"- {name}{r['title']} ({t})")
        if v and v["tier"] == 2:
            lines += [f"  - {why}" for why in v.get("why_this_tier", [])[:3]]
    if not rows:
        lines.append("- Nothing.")
    s = site(base, head)
    lines += ["", "## The site", ""]
    lines.append({
        "deploy": "The site is deployed from `main` right after it moves, then checked; if the check fails, "
                  "the site and `main` both go back.",
        "schema": "**The database changes** (`site/schema.sql`), so the site is not deployed by itself. "
                  "The task queue holds the step for the author: apply the change and deploy by hand, "
                  "as `site/README.md` says.",
        "none": "Nothing the site bundles changed, so it is not deployed.",
    }[s])
    lines += ["", "## The measure", ""] + measure_lines(measure)
    lines += ["", "It went out by itself: the script checks, the site checks and the site round passed on this "
              "commit, and no statement of the measure that passed at the last release fails now "
              "(`measure/PLAN.md`, section 7).", "", MARK.format(sha=head, base=base)]
    return "\n".join(lines)


def when(text):
    return datetime.datetime.fromisoformat(text.replace("Z", "+00:00"))


def released(issues, main, ancestor=is_ancestor):
    """The release issues that went out, newest first: those whose commit is `main` or behind it.
    One the author dropped (before the hold window was removed) names a commit main never reached,
    unless a later release brought it in; that later one then comes first."""
    out = []
    for issue in sorted(issues, key=lambda i: i["number"], reverse=True):
        if issue.get("pull_request") is not None:
            continue
        m = MARK_RE.search(issue.get("body") or "")
        if m and ancestor(m.group(1), main):
            out.append({"number": issue["number"], "sha": m.group(1), "body": issue["body"],
                        "out": issue.get("closed_at") or issue.get("created_at")})
    return out


def due(last_out, now):
    """A scheduled run prepares a release unless one went out since Monday (UTC): the full measure is
    what costs, so a release goes out at most once a week, but a week whose release failed tries again."""
    if not last_out:
        return True
    monday = (now - datetime.timedelta(days=now.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
    return when(last_out) < monday


def measured_failing(body):
    """The statements a release's record lists as not passing, or None if its measure did not run."""
    section = re.search(r"^## The measure\n(.*?)(?=^## |\Z)", body or "", re.M | re.S)
    if not section or "**Not run.**" in section.group(1):
        return None
    return {(m.group(1), m.group(2)) for m in (FAILING_RE.match(l.strip()) for l in section.group(1).splitlines())
            if m}


def statements_at(rev):
    """{(test, statement)} that the conversation tests held at a commit, as run_tests.py finds them."""
    try:
        paths = git("ls-tree", "-r", "--name-only", rev, EVALS + "/").split("\n")
    except subprocess.CalledProcessError:
        return set()
    out, tests = set(), set()
    for p in paths:
        parts = p[len(EVALS) + 1:].split("/") if p.startswith(EVALS + "/") else []
        if len(parts) >= 3 and parts[1] == "graders":
            tests.add(parts[0])
            if p.endswith(".md"):
                out.add((parts[0], os.path.splitext("/".join(parts[2:]))[0]))
    # The statements every test is graded on, beside its own (run_tests.EVERY_TURN).
    shared = [os.path.splitext(p.split("/")[-1])[0] for p in
              git("ls-tree", "--name-only", rev, "measure/every-turn/").split("\n") if p.endswith(".md")]
    return out | {(t, "every-turn-" + s) for t in tests for s in shared}


def baseline(releases, held_at=statements_at):
    """What the last release with a measure found: (its failing statements, the statements it held), or None."""
    for r in releases:
        failing = measured_failing(r["body"])
        if failing is not None:
            return failing, held_at(r["sha"])
    return None


def candidates(results, base):
    """[(test, statement)] that passed at the last release and fail now ("fail": in two runs or more)."""
    if results is None or base is None:
        return []
    failing, held = base
    return sorted((t, s) for t, stmts in results["verdicts"].items() for s, v in stmts.items()
                  if v == "fail" and (t, s) in held and (t, s) not in failing)


def baseline_verdicts(base):
    """The last release's measure as run_tests.py's screen reads a stored run: {"verdicts": ...}."""
    failing, held = base
    out = {}
    for t, s in sorted(held):
        out.setdefault(t, {})[s] = "fail" if (t, s) in failing else "pass"
    return {"verdicts": out}


def listed(pairs):
    return ", ".join(f"`{t}/{s}`" for t, s in pairs)


def gate(results, base, round_result, confirm=None):
    """(reasons to stop, notes on going). The release goes only when the site round passed, the measure
    finished, and no statement that passed at the last release fails now.

    One pair of runs is noisy: between one release's runs and the next, several statements change with
    no change to what they test. So a statement that fell back is run again, as the screen of a pull
    request runs a test again where it differs (run_tests.py screen; CONFIRM is its saved run), and it
    stops the release only if it fails again there. A statement the run again could not judge still
    stops it. One that fails but did not exist at the last release does not, as a test waiting on its
    fix must not (PLAN.md, section 5)."""
    reasons, notes = [], []
    if round_result != "success":
        reasons.append(f"The site round did not pass (it ended: {round_result}).")
    if results is None:
        reasons.append("The measure left no results, so nothing showed that the teaching still holds.")
        return reasons, notes
    unfinished = [r for r in results["results"] if r.get("error")]
    if unfinished:
        shown = "; ".join(f"`{r['test']}` ({r['coach']}): {r['error']}" for r in unfinished[:10])
        reasons.append(f"{len(unfinished)} runs of the measure did not finish: {shown}.")
    if base is None:
        notes.append("No earlier release has a measure to compare with, so the measure's failures did not "
                     "decide this release.")
        return reasons, notes
    fell = candidates(results, base)
    again = (confirm or {}).get("verdicts", {})
    if confirm is None or any(r.get("error") for r in confirm.get("results", [])):
        again = {}  # not run again, or not all of it: every statement that fell back counts
    cleared = [(t, s) for t, s in fell if again.get(t, {}).get(s) in ("pass", "unsteady")]
    fell = [x for x in fell if x not in cleared]
    if fell:
        reasons.append(f"Statements that passed at the last release now fail: {listed(fell)}.")
    if cleared:
        notes.append(f"Statements that failed in the full measure but not when run again: {listed(cleared)}.")
    held = base[1]
    new = sorted((t, s) for t, stmts in results["verdicts"].items() for s, v in stmts.items()
                 if v == "fail" and (t, s) not in held)
    if new:
        notes.append("New statements that fail, which did not stop it since they did not exist at the last "
                     f"release: {listed(new)}.")
    return reasons, notes


QUEUE_NOTE = ("No release starts while this issue is open. Once it is closed, the release tries again on "
              "`next` as it then stands, at its next daily run (or at once, if started by hand), unless one "
              "has already gone out this week.")


def failure(stage, sha, base, run_url, reasons=None, moved=False, why=""):
    """(title, body) of the issue the release files in the task queue."""
    short = sha[:8] if sha else ""
    fix = "Fix the fault with a pull request into `next`."
    if stage == "look" and why == "diverged":
        title = "Release: `main` has commits that `next` lacks"
        text = ("The release could not start: `main` has commits that `next` lacks, so `main` cannot simply "
                "move forward. Bring `next` up to `main` with a pull request into `next` that merges `main` "
                "into it.")
    elif stage == "look":
        title = "Release: its first step failed"
        text = "The release's first step failed before anything was prepared. The run's log says why."
    elif stage == "checks":
        title = f"Release: the checks failed on `next` at {short}"
        text = (f"The script checks or the site checks failed on `next`'s commit `{sha}`, so nothing moved. "
                f"{fix} If the checks pass on `next` as it stands (a download or the runner failed), "
                "close this issue.")
    elif stage == "gate":
        title = f"Release: {short} was stopped before moving `main`"
        text = (f"The checks passed on `next`'s commit `{sha}`, but the release stopped before moving `main`:"
                f"\n\n{reasons.strip() if reasons and reasons.strip() else 'The run log says why.'}\n\n{fix}")
    elif stage == "publish":
        where = (f"It failed after `main` moved, so `main` is back at `{base[:8]}` and the site at its last "
                 "version." if moved else "It failed before `main` moved, so nothing changed.")
        title = f"Release: going out failed at {short}"
        text = (f"The release of `next`'s commit `{sha}` passed its checks, its measure and its site round, "
                f"then failed while going out. {where} The run's log names the step. If the fault is in a "
                "setting (the release App, the Cloudflare token), fix it there and close this issue; if it "
                f"is in the code, {fix[0].lower() + fix[1:]}")
    elif stage == "schema":
        title = f"Apply the database change released in {short}"
        return title, (
            f"`main` has moved to `{sha}`, but the release changes the database (`site/schema.sql`), so the "
            "site was not deployed: a database change waits for the author's hand (`measure/PLAN.md`, "
            "section 7). From `site/`, apply `schema.sql` and deploy, as `site/README.md` says, then close "
            "this issue. No release starts while it is open, since the next deploy would run against the old "
            f"database.\n\nThe run: {run_url}\n\n<!-- release-failure schema {sha} -->")
    else:
        raise ValueError(f"no such stage: {stage}")
    return title, f"{text}\n\nThe run: {run_url}\n\n{QUEUE_NOTE}\n\n<!-- release-failure {stage} {sha} -->"


def load_json(path):
    if not path or not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def main():
    # Print UTF-8 whatever the machine's code page (cp1252 on Windows), since the text is not all English.
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("summary")
    s.add_argument("base")
    s.add_argument("head")
    s.add_argument("--measure")
    w = sub.add_parser("site")
    w.add_argument("base")
    w.add_argument("head")
    la = sub.add_parser("last")
    la.add_argument("issues")
    la.add_argument("main")
    d = sub.add_parser("due")
    d.add_argument("last_out", nargs="?", default="")
    d.add_argument("--now")
    c = sub.add_parser("compare")
    c.add_argument("issues")
    c.add_argument("main")
    c.add_argument("results")
    c.add_argument("--baseline-out", required=True)
    g = sub.add_parser("gate")
    g.add_argument("issues")
    g.add_argument("main")
    g.add_argument("results")
    g.add_argument("round")
    g.add_argument("--confirm")
    f = sub.add_parser("failure")
    f.add_argument("stage")
    f.add_argument("sha")
    f.add_argument("base")
    f.add_argument("run_url")
    f.add_argument("--reasons")
    f.add_argument("--moved", default="")
    f.add_argument("--why", default="")
    a = p.parse_args()
    if a.cmd == "summary":
        print(summary(git("rev-parse", a.base).strip(), git("rev-parse", a.head).strip(), a.measure))
    elif a.cmd == "site":
        print(site(a.base, a.head))
    elif a.cmd == "last":
        found = released(load_json(a.issues) or [], a.main)
        if not found:
            return 1
        print(found[0]["number"], found[0]["sha"], found[0]["out"])
    elif a.cmd == "due":
        now = when(a.now) if a.now else datetime.datetime.now(datetime.timezone.utc)
        print("yes" if due(a.last_out, now) else "no")
    elif a.cmd == "compare":
        base = baseline(released(load_json(a.issues) or [], a.main))
        fell = candidates(load_json(a.results), base)
        if fell:
            with open(a.baseline_out, "w", encoding="utf-8") as fh:
                json.dump(baseline_verdicts(base), fh, indent=1)
            print(",".join(sorted({t for t, _ in fell})))
    elif a.cmd == "gate":
        reasons, notes = gate(load_json(a.results), baseline(released(load_json(a.issues) or [], a.main)), a.round,
                              load_json(a.confirm))
        for line in reasons or notes:
            print(f"- {line}")
        return 1 if reasons else 0
    elif a.cmd == "failure":
        reasons = None
        if a.reasons and os.path.exists(a.reasons):
            with open(a.reasons, encoding="utf-8") as fh:
                reasons = fh.read()
        title, body = failure(a.stage, a.sha, a.base, a.run_url, reasons, a.moved == "yes", a.why)
        print(title)
        print(body)
    return 0


if __name__ == "__main__":
    sys.exit(main())
