#!/usr/bin/env python3
"""The release's decisions, for .github/workflows/release.yml (measure/PLAN.md, section 7).

Run from the repo:
  python3 measure/release.py name REV [--typed COACHES]
      The one name a release's run has, from the setting (site/coach.json) at REV: "sonnet"
      while training's coach is the one that ships, else "site". Exits 1 with the reason if the
      setting can't be read, and 3 if a coach typed into the release's form doesn't agree with it.
  python3 measure/release.py summary FROM TO [--measure results.json]
      The release's record: every change from FROM (main) to TO (the commit to
      release), whether the site deploys, and the measure.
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
  python3 measure/release.py unread ISSUES.json MAIN NEXT
      The teaching files changed since the owner was last shown them before a release, from
      the issues labelled "mason-digest": a release starts only when it prints none.
  python3 measure/release.py compare RESULTS.json --rev SHA --open OPEN --baseline-out F --cap-out F
      The tests holding a statement that fails, comma-separated, to be run again
      once on Sonnet, leaving out a statement waiting on a fix whose issue is still
      open (measure/waiting.json at SHA; OPEN lists the open issues' numbers); F, those
      statements as passing, as run_tests.py's screen reads a stored run; and the
      most the run again may cost. Prints nothing if there are none.
  python3 measure/release.py gate RESULTS.json ROUND --rev SHA --open OPEN [--confirm SCREEN.json]
      Whether a prepared release goes, from the measure's results, the site
      round's result and the run again: exits 0 to go, 1 to stop, and prints the
      reasons to stop, or the notes on going. With another coach than the one that ships, it
      also reads who answered, in the results and in the rounds' reports (site-round/, practice-rounds/).
  python3 measure/release.py waiting-issues --rev SHA
      The issues that measure/waiting.json at SHA names, one a line.
  python3 measure/release.py testers ISSUES.json MAIN
      "true" if the last release did not run the tester rounds, so this one does.
  python3 measure/release.py lends RUN.json
      "yes" if this workflow run (as GitHub's REST API gives it) is one whose
      results a release may reuse: an earlier release, or the tests run after a
      merge into next; else "no".
  python3 measure/release.py undecided NEW_SHA [RESULTS.json ...]
      The tests at NEW_SHA that none of these results ran, comma-separated: older
      runs are read only while there are some.
  python3 measure/release.py reuse-plan NEW_SHA [RESULTS.json ...] --kept-out F --from-out F
      The tests to run at NEW_SHA ("all", or comma-separated, or nothing), given
      the results of earlier runs, newest first; the passing results that
      nothing they read has changed under; and the commits those came from.
  python3 measure/release.py merge --tests T --source SHA [--new NEW.json] [--kept KEPT.json] --out F
      The measure the release judges: the new run and the reused results together.
  python3 measure/release.py coach SITE_URL
      Whether the deployed site's coach can answer, asked of the site itself, which
      makes one small real call on its own key: exits 1 if what the site sent was
      refused or the site gave no answer, so the deploy is undone; 0 otherwise, with
      a line saying what is wrong with the account or the key, which no rollback mends.
      The line goes on with how long trainees waited on the version before, where known.
  python3 measure/release.py proof-run "PROOF"
      The id of the run of this repo (GITHUB_REPOSITORY) that the proof line links to as passed, or nothing.
  python3 measure/release.py unproved "PROOF" FAILURES.json RELEASES.json RUN.json SHA
      Why no release starts at SHA after a stopped one with this proof line, or nothing where one may.
  python3 measure/release.py failure STAGE SHA BASE RUN_URL [--reasons F] [--moved yes] [--why W]
      The issue the release files in this repo when STAGE (look, checks,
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
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import teaching  # noqa: E402
from coverage import EVALS, ROOT, git  # noqa: E402

SITE_PATHS = ("site/", "skills/apologetics-boot-camp/SKILL.md", "skills/apologetics-boot-camp/sops/",
              "skills/apologetics-boot-camp/fixed/", "measure/pins.json")  # the pins name the rules the site bundles
SCHEMA = "site/schema.sql"
MARK = "<!-- release {sha} from {base} -->"
MARK_RE = re.compile(r"<!-- release ([0-9a-f]{40}) from ([0-9a-f]{40}) -->")
WAITING = "measure/waiting.json"
PINS = "measure/pins.json"
GROUPS_FILE = "measure/test-groups.json"  # the groups each test reads
RETRY_COST_USD = 3  # the most one run again of one test should cost, with room (most cost about $2)
# What every conversation test reads, besides its own folder: a change to any of it runs every test again.
READ_BY_EVERY_TEST = ("skills/", ".claude-plugin/", "measure/every-turn/", "measure/run_tests.py",
                      "measure/coverage.py", PINS)


SETTING = "site/coach.json"
SHIPS = {"model": "claude-sonnet-5-5", "effort": "low", "thinking": True, "helps": False}
EFFORTS = ("low", "medium", "high")


class BadSetting(Exception):
    pass


def coaches_at(rev):
    """{"training": coach, "practice": coach} from the setting at a commit; a commit with none has the coach that
    ships. A git error is raised as it is, apart from a missing setting."""
    if not git("ls-tree", "--name-only", rev, "--", SETTING).strip():
        return {"training": SHIPS, "practice": SHIPS}
    try:
        data = json.loads(git("show", f"{rev}:{SETTING}"))
    except ValueError:
        raise BadSetting(f"{SETTING} is not JSON.") from None
    if not isinstance(data, dict) or set(data) != {"training", "practice"}:
        raise BadSetting(f"{SETTING} must hold two entries, training and practice.")
    out = {}
    for kind, c in data.items():
        if not (isinstance(c, dict) and isinstance(c.get("model"), str) and c["model"] and c.get("effort") in EFFORTS
                and isinstance(c.get("thinking"), bool) and isinstance(c.get("helps"), bool)):
            raise BadSetting(f"{SETTING}: {kind} must have a model, an effort ({', '.join(EFFORTS)}), "
                             "thinking (true or false) and helps (true or false).")
        out[kind] = {k: c[k] for k in SHIPS}
    return out


def run_name(coaches):
    return "sonnet" if coaches["training"] == SHIPS else "site"


def is_site(coach):
    return coach == "site" or coach.startswith("site:")


def names_it(name, coach):
    """Whether a coach's name, such as haiku:low:helps, is this coach's. Its first word is the model's own name, or
    the family in it, so that no list of models is needed."""
    model, _, rest = name.partition(":")
    said = ":".join([coach["effort"]] + ([] if coach["thinking"] else ["no-thinking"])
                    + (["helps"] if coach["helps"] else []))
    return (model == coach["model"] or coach["model"].startswith(f"claude-{model}-")) and rest == said


def typed_wrong(typed, coaches):
    """Why the coaches typed into the release's form don't agree with the setting, or None."""
    name = run_name(coaches)
    for coach in typed.split(",") if typed else []:
        if is_site(coach) != (name == "site"):
            return (f"`{coach}` was typed for the tests, but the setting's coach for training is asked as `{name}`. "
                    "Leave the box empty.")
        if coach.startswith("site:") and not names_it(coach[5:], coaches["training"]):
            return f"`{coach}` was typed for the tests, but it is not the coach that {SETTING} names for training."
    return None


ASKED_ONLY_AS_THE_APP = ("asks-for-material-without-naming-the-fetch", "goes-on-quietly-when-github-fails",
       "reads-the-bank-before-playing-the-member")
SITE_TESTS_TABLE = "measure/site-tests.json"
READ_BY_THE_SITES = ("site/src/", "site/prompts/", "site/schema.sql", "site/package.json", "site/package-lock.json",
                     "site/local/coach-bridge.mjs", "site/local/coach-tools.mjs", "site/local/point-check.mjs",
                     "site/conversations/", "site/scripts/fetch-rules.mjs", "measure/ask_tests.py")
PAGE = "site/public/index.html"


def answered_by(model, coach):
    """Whether the model that answered is this coach's: its name may come back with a date at its end."""
    return bool(model) and bool(re.fullmatch(re.escape(coach["model"]) + r"(-\d{8})?", model))


def same_coach(row, coach):
    return answered_by(row.get("model"), coach) and all(row.get(k) == coach[k] for k in ("effort", "thinking", "helps"))


def asked_the_sites_way(row):
    """A run that never finished says nothing of how it was asked, so the coach it was asked of does."""
    if row.get("asked") or row["verdicts"]:
        return row.get("asked") == "site"
    return is_site(row["coach"])


def counts(row, coach):
    """Whether an earlier result counts, or hides an older one, when training's coach is this one (None: the one
    that ships). One asked another way, or of another coach, does neither."""
    if row["test"] in ASKED_ONLY_AS_THE_APP:
        return True
    if coach is None:
        return not asked_the_sites_way(row)
    return asked_the_sites_way(row) and (not row.get("asked") or same_coach(row, coach))


def training_at(rev):
    """Training's coach at a commit, or None while it is the one that ships."""
    coaches = coaches_at(rev)
    return None if run_name(coaches) == "sonnet" else coaches["training"]


def table_at(rev):
    try:
        return json.loads(git("show", f"{rev}:{SITE_TESTS_TABLE}"))
    except (subprocess.CalledProcessError, ValueError):
        return {}


def opening_words(rev, group):
    """(member, sentence) that site/conversations/turn.ts takes from the page to begin a test of this group."""
    try:
        page = git("show", f"{rev}:{PAGE}")
    except subprocess.CalledProcessError:
        return None, None
    members = re.search(r"const MEMBERS_OF = \{(.*?)\};", page)
    member = members and re.search(rf'(?:^|[ {{,])"?{group}"?: "([^"]*)"', members[1])
    sentence = re.search(r"converse\(`(I want to train to talk with [^`]*)`", page)
    return member and member[1], sentence and sentence[1]


def changed(base, head):
    return [p for p in git("diff", "--name-only", base, head).splitlines() if p]


# What the judge reads besides a test's own folder: its words and record (run_tests.py) and its model and
# Claude Code's version (the pins). A change to either asks the judge again about every test.
READ_BY_THE_JUDGE = ("measure/run_tests.py", PINS)


def whole(base, head):
    """The tests whose statements the release asks one kept reply to meet together before the measure is
    paid for (grader_check.py --whole): each whose folder changed, or every test when the judge changed."""
    files = changed(base, head)
    if any(f.startswith(READ_BY_THE_JUDGE) for f in files):
        return "all"
    tests = sorted({f.split("/")[2] for f in files if f.startswith(EVALS + "/") and f.count("/") >= 3})
    return ",".join(tests) or "none"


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
                continue
            title = next((l.strip() for l in body.splitlines() if l.strip()), subject)
            out.append({"pr": int(m.group(1)), "title": title, "from": parents[0], "to": sha})
        else:
            out.append({"pr": None, "title": subject, "from": parents[0] if parents else base, "to": sha})
    return out


def measure_lines(path):
    if not path or not os.path.exists(path):
        return ["**Not run.** The conversation tests left no results on this release. Read the changes to the "
                "skill above with that in mind."]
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
    reused = data.get("reused")
    if reused and reused.get("tests"):
        came_from = [f"`{sha[:8]}`" for sha in reused["from"].split(",")]
        lines = [f"Every test, {times} (cost ${data['cost']:.2f}); "
                 f"{len(reused['tests'])} of them reused from the run{'s' if len(came_from) > 1 else ''} "
                 f"at {', '.join(came_from)}, "
                 f"since nothing they read changed: {', '.join(f'`{t}`' for t in reused['tests'])}.", ""]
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


def rounds_cost(paths):
    """What these reports say their rounds cost, or None when none says."""
    costs = []
    for path in paths:
        try:
            costs.append(float(load_json(path)["cost_usd"]))
        except (ValueError, TypeError, KeyError):
            pass
    return sum(costs) if costs else None


def coach_lines(head, site_round="site-round", practice_rounds="practice-rounds"):
    """The record's words on the coaches that go live, and what the rounds' reports say they cost (a practice
    round's first try, which failed, cost money too)."""
    try:
        coaches = coaches_at(head)
    except BadSetting as e:
        return [str(e)]
    names = sorted(os.listdir(practice_rounds)) if os.path.isdir(practice_rounds) else []
    paths = {"training": [os.path.join(site_round, "site-round.json")],
             "practice": [os.path.join(practice_rounds, n) for n in names if n.endswith(".json")]}
    lines = []
    for kind, c in coaches.items():
        cost = rounds_cost(paths[kind])
        said = "no cost was reported for its rounds" if cost is None else f"its rounds' reports give ${cost:.2f}"
        lines.append(f"- {kind.capitalize()}: `{c['model']}`, effort {c['effort']}, thinking "
                     f"{'on' if c['thinking'] else 'off'}, helps {'on' if c['helps'] else 'off'}; {said}.")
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
        name = f"#{r['pr']} " if r["pr"] else ""
        lines.append(f"- {name}{r['title']}")
    if not rows:
        lines.append("- Nothing.")
    s = site(base, head)
    lines += ["", "## The site", ""]
    lines.append({
        "deploy": "The site is deployed from `main` right after it moves, then checked; if the check fails, "
                  "the site and `main` both go back.",
        "schema": "**The database changes** (`site/schema.sql`), so the site is not deployed by itself. "
                  "An issue here, labelled `release-failed`, holds the step for the author: apply the change and deploy by hand, "
                  "as `site/README.md` says.",
        "none": "Nothing the site bundles changed, so it is not deployed.",
    }[s])
    lines += ["", "## The coaches", ""] + coach_lines(head)
    lines += ["", "## The measure", ""] + measure_lines(measure)
    lines += ["", "The owner started it, and it went out once the script checks, the site checks and the site rounds passed on this "
              "commit, and every statement of the measure passed, or passed when run again, or waits on a fix whose issue is "
              "open (`measure/PLAN.md`, section 7).", "", MARK.format(sha=head, base=base)]
    return "\n".join(lines)


SHOWN = re.compile(r"<!-- shown-before-release ([0-9a-f]{40}) -->")


def unread(issues, base, head):
    """The teaching files that differ from base, the last release, and that changed since the owner was last shown,
    before a release, what it would bring (the issues labelled mason-digest that the digest's workflow opened)."""
    start = base
    for issue in sorted(issues or [], key=lambda i: i["number"], reverse=True):
        found = SHOWN.search(issue.get("body") or "")
        if found and (issue.get("user") or {}).get("login") == "github-actions[bot]":
            if is_ancestor(base, found.group(1)) and is_ancestor(found.group(1), head):
                start = found.group(1)
            break
    differ = [set(git("diff", "--name-only", "--no-renames", "-z", a, head).split("\0")) - {""} for a in (base, start)]
    return teaching.among(sorted(differ[0] & differ[1]))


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


def waiting_at(rev):
    """{(test, statement): issue} from measure/waiting.json at a commit: statements written to fail until a fix
    lands (PLAN.md, section 5), each with the issue of that fix. {} if the commit has none."""
    try:
        marks = json.loads(git("show", f"{rev}:{WAITING}"))
    except (subprocess.CalledProcessError, ValueError):
        return {}
    return {tuple(k.split("/", 1)): int(v) for k, v in marks.items() if "/" in k}


UNGRADED = re.compile(r"^not graded, since [^:]*: (.+)$")


def ungraded(row):
    """The statements a run finished but left without a vote (run_tests.py names them in its error), or None
    when the row has no such error."""
    m = UNGRADED.match(row.get("error") or "")
    return [s.strip() for s in m.group(1).split(",")] if m else None


def retry_list(results, waiting, open_issues):
    """([(test, statement)] to run again, [(test, statement, issue)] waiting on a fix whose issue is open).
    Every statement that fails is run again, whether or not it passed at the last release; a waiting mark
    counts only while its issue is open."""
    if results is None:
        return [], []
    due = {(t, s) for t, stmts in results["verdicts"].items() for s, v in stmts.items() if v in ("fail", "unsteady")}
    # A statement the judge left without a vote is run again with the failures, and counts as judged only there.
    due |= {(r["test"], s) for r in results["results"] for s in (ungraded(r) or [])}
    retry, waited = [], []
    for t, s in sorted(due):
        issue = waiting.get((t, s))
        if issue is not None and issue in open_issues:
            waited.append((t, s, issue))
        else:
            retry.append((t, s))
    return retry, waited


def retry_cap(n_tests):
    """The most the run again may cost: room for every test it runs, and never less than $30."""
    return max(30, RETRY_COST_USD * n_tests)


def retry_baseline(retry):
    """The statements to run again, as passing, as run_tests.py's screen reads a stored run: what fails there
    is what failed twice."""
    out = {}
    for t, s in retry:
        out.setdefault(t, {})[s] = "pass"
    return {"verdicts": out}


def listed(pairs):
    return ", ".join(f"`{t}/{s}`" for t, s in pairs)


def judged_again(confirm):
    """{test: {statement: verdict}} that the run again judged. A test whose run did not finish counts as not
    judged at all; a run that finished but left some statements ungraded (run_tests.py names them in its
    error) loses only those statements, so one missing vote does not undo the rest of the run again."""
    if confirm is None:
        return {}
    out = {t: dict(v) for t, v in confirm.get("verdicts", {}).items()}
    for r in confirm.get("results", []):
        err = r.get("error")
        if not err:
            continue
        left = ungraded(r)
        if left is not None:
            for s in left:
                out.get(r["test"], {}).pop(s, None)
        else:
            out.pop(r["test"], None)
    return out


def gate(results, round_result, confirm=None, waiting=None, open_issues=()):
    """(reasons to stop, notes on going). The release goes only when the site rounds passed, the measure
    finished, and no statement failed twice.

    One run of each test is noisy: between one run and the next, several statements change with no change
    to what they test. So every statement that fails is run again, once, on Sonnet (run_tests.py screen;
    CONFIRM is its saved run), and it stops the release only if it fails there too. A statement the run
    again could not judge still stops it. One that waits on a fix whose issue is still open does not, as a
    test written before its fix must not (PLAN.md, section 5); once that issue is closed, it counts."""
    reasons, notes = [], []
    waiting, open_issues = waiting or {}, set(open_issues)
    if round_result != "success":
        unmeasured = (" So the measure did not run, and nothing was spent on it; the next release still reuses what "
                      "already passed." if results is None else "")
        reasons.append(f"The site round or a practice round did not pass (they ended: {round_result}).{unmeasured}")
        if results is None:
            return reasons, notes
    if results is None:
        reasons.append("The measure left no results, so nothing showed that the teaching still holds.")
        return reasons, notes
    unfinished = [r for r in results["results"] if r.get("error") and ungraded(r) is None]
    if unfinished:
        shown = "; ".join(f"`{r['test']}` ({r['coach']}): {r['error']}" for r in unfinished[:10])
        reasons.append(f"{len(unfinished)} runs of the measure did not finish: {shown}.")
    retry, waited = retry_list(results, waiting, open_issues)
    again = judged_again(confirm)
    cleared = [(t, s) for t, s in retry if again.get(t, {}).get(s) == "pass"]
    failed = [x for x in retry if x not in cleared]
    if failed:
        reasons.append(f"Statements that failed, and failed again when run again: {listed(failed)}.")
    if cleared:
        notes.append(f"Statements that failed in the full measure but passed when run again: {listed(cleared)}.")
    if waited:
        notes.append("Statements waiting on a fix whose issue is still open, which did not stop it: "
                     + ", ".join(f"`{t}/{s}` (#{i})" for t, s, i in waited) + ".")
    passing = sorted((t, s) for (t, s), i in waiting.items()
                     if results["verdicts"].get(t, {}).get(s) == "pass")
    if passing:
        notes.append(f"Statements marked as waiting on a fix that now pass, so their mark can come off: {listed(passing)}.")
    return reasons, notes


def wrong_tests(results, confirm, coach):
    """The reasons that one of the tests asked of the site was answered by another coach than training's, or does
    not say which answered. The row for a run that never finished stops the release by itself."""
    rows = [r for data in (results, confirm) if data for r in data["results"]]
    wrong = sorted({r["test"] for r in rows if r["test"] not in ASKED_ONLY_AS_THE_APP and (r.get("model") or r.get("verdicts") or not r.get("error"))
                    and not (r.get("asked") == "site" and same_coach(r, coach))})
    if not wrong:
        return []
    return [f"Not answered by the coach that {SETTING} names for training, or not saying which answered: "
            + ", ".join(f"`{t}`" for t in wrong) + "."]


def round_reports(folder):
    """{file name: report or None} of the rounds' reports in a folder, leaving out a first try that failed."""
    out = {}
    names = sorted(os.listdir(folder)) if os.path.isdir(folder) else []
    for name in names:
        if name.endswith(".json") and not name.endswith("-first-try.json"):
            try:
                out[name] = load_json(os.path.join(folder, name))
            except ValueError:
                out[name] = None
    return out


def not_run(site_round):
    """Whether the site round's summary says that the release ran no rounds."""
    path = os.path.join(site_round, "site-round.md")
    if not os.path.exists(path):
        return False
    with open(path, encoding="utf-8") as f:
        return f.read().startswith("Site round not run")


def wrong_round(label, report, coach):
    """Why a round's report does not show that this coach answered, or None."""
    try:
        asked, models = report["coach"], report["figures"]["models"]
        if names_it(asked, coach) and models and all(answered_by(m, coach) for m in models):
            return None
        said = ", ".join(models) or "no model"
        return f"The {label} was asked of `{asked}` and answered by {said}, not by the coach that {SETTING} names."
    except (TypeError, KeyError, AttributeError):
        return f"The {label} left no report that says which coach answered."


def wrong_rounds(coaches, site_round="site-round", practice_rounds="practice-rounds"):
    """The reasons that the rounds, which passed, do not show the setting's coaches answering them."""
    if not_run(site_round):
        return []
    found = round_reports(site_round)
    reasons = [wrong_round("site round", found.get("site-round.json"), coaches["training"])]
    practice = round_reports(practice_rounds)
    summary = os.path.join(practice_rounds, "summary.md")
    lines = 0
    if os.path.exists(summary):
        with open(summary, encoding="utf-8") as f:
            lines = sum(line.startswith("- ") for line in f)
    if not practice or len(practice) < lines:
        reasons.append("A practice round passed and left no report, so nothing says which coach answered it.")
    reasons += [wrong_round(f"practice round {name[:-5]}", r, coaches["practice"]) for name, r in practice.items()]
    return [r for r in reasons if r]


def testers_due(releases):
    """The tester rounds never stop a release, so they run every other one: when the last release's record
    holds none."""
    return not releases or "## Tester rounds" not in (releases[0].get("body") or "")


# The runs whose results a release may reuse: its own, and the tests run after a merge into next
# (coaching-tests.yml), which never run for a pull request.
LENDERS = {".github/workflows/release.yml": ("main", ("workflow_dispatch", "schedule")),
           ".github/workflows/coaching-tests.yml": ("next", ("push",))}


def lends(run):
    """Whether a workflow run is one whose stored results a release may reuse, stopped or gone out, clean or not:
    a result that failed counts too, since a test's newest result decides (keep_passes)."""
    branch, events = LENDERS.get(run["path"].split("@")[0], (None, ()))
    return run["head_branch"] == branch and run["event"] in events


def lenders(paths, new_sha, coach=None):
    """The results that lend. Each names the commit it was run at; one that is not behind NEW_SHA lends nothing.
    Each holds only the rows that count for this coach (counts)."""
    return [{**r, "results": [row for row in r["results"] if counts(row, coach)]}
            for r in map(load_json, paths) if is_ancestor(r["rev"], new_sha)]


def undecided(tests, results):
    """The tests that none of these results ran, so that an older run may still lend its pass of them."""
    ran = {r["test"] for data in results for r in data["results"]}
    return [t for t in tests if t not in ran]


def touched_groups(files):
    """The groups whose own files changed (their folder under sops/, or their Spanish Scripture)."""
    from coverage import GROUPS, group_paths
    return {g for f in files for g in GROUPS if group_paths(f, g)}


def reuse_plan(old, files, tests, groups=None, coach=None, reworded=()):
    """([rows of old kept], [tests to run]). A test's result is reused only when every statement of it passed
    in a run that finished, with the release's own coach (Sonnet), nothing every test reads changed
    (READ_BY_EVERY_TEST, the pins among it), its own folder did not change, and no group it reads changed.
    Each group's own files are in a folder of their own (the owner, Dec 21, 2026), so a change there runs only
    the tests that read that group (GROUPS_FILE names them; a test it does not name, or names as "all", reads
    every group). The coach reads the whole skill in every test, so any other change to skills/ runs every
    test again.

    With another coach for training (coach), the passes of the tests asked of the site are that coach's (counts),
    they also read the site's own code (READ_BY_THE_SITES), their own line of the command's table and the page's
    opening words (reworded: the tests for which either changed). A pass of one of the three counts as it does today, under either name."""
    groups = groups or {}
    hit = touched_groups(files)
    own = {f for f in files if touched_groups([f])}
    if old is None or any(f.startswith(READ_BY_EVERY_TEST) for f in files if f not in own):
        return [], list(tests)
    rows = {}
    for r in old["results"]:
        rows.setdefault(r["test"], []).append(r)
    kept, run = [], []
    for t in tests:
        mine = rows.get(t, [])
        ours = is_site if coach and t not in ASKED_ONLY_AS_THE_APP else (lambda name: name == "sonnet" or (t in ASKED_ONLY_AS_THE_APP and is_site(name)))
        clean = mine and all(ours(r["coach"]) and not r.get("error") and r["verdicts"]
                             and all(v["passes"] for v in r["verdicts"].values()) for r in mine)
        touched = any(f.startswith(f"{EVALS}/{t}/") for f in files)
        if coach and t not in ASKED_ONLY_AS_THE_APP:
            touched = touched or t in reworded or any(f.startswith(READ_BY_THE_SITES) for f in files)
        reads = groups.get(t, "all")
        grouped = bool(hit) and (reads == "all" or bool(hit & set(reads)))
        if clean and not touched and not grouped:
            kept += mine
        else:
            run.append(t)
    return kept, run


def keep_passes(sources, files_since, tests, groups=None, coach=None, reworded_since=lambda sha: ()):
    """({commit: rows kept from its run}, [tests to run]), from every earlier run that lends, newest first
    (the owner, Dec 22, 2026: a pass is kept through any number of releases, stopped or gone out). SOURCES is
    [(commit, results)], each holding only the tests that run itself ran, and FILES_SINCE gives the files changed
    since a commit. A test's newest result decides, and it is judged by reuse_plan against everything changed
    since the commit it was run at, so a pass is never carried on another release's word."""
    kept, left = {}, list(tests)
    for sha, old in sources:
        ran = {r["test"] for r in old["results"]}
        rows, _ = reuse_plan(old, files_since(sha), [t for t in left if t in ran], groups, coach,
                             reworded_since(sha))
        if rows:
            kept.setdefault(sha, []).extend(rows)
        left = [t for t in left if t not in ran]
    passed = {r["test"] for rows in kept.values() for r in rows}
    return kept, [t for t in tests if t not in passed]


def groups_at(rev):
    """{test: [groups] or "all"} from measure/test-groups.json at a commit; {} if it has none."""
    try:
        return json.loads(git("show", f"{rev}:{GROUPS_FILE}"))
    except (subprocess.CalledProcessError, ValueError):
        return {}


def merge(new, kept, due, source):
    """The measure the release judges: the new run's rows and the reused ones, with which were reused and from
    where. None when tests were due and no new run came, so that the gate stops."""
    if due and new is None:
        return None
    sys.path.insert(0, HERE)
    from run_tests import verdicts  # noqa: E402
    rows = list(kept) + list((new or {}).get("results", []))
    data = dict(new or {})
    spent = sum(r.get("cost") or 0.0 for r in (new or {}).get("results", []))
    data.update({"results": rows, "verdicts": verdicts(rows), "cost": round(spent, 4)})
    data.setdefault("kind", "full run")
    reused = sorted({r["test"] for r in kept})
    if reused:
        data["reused"] = {"from": source, "tests": reused}
    return data


WAIT_NOTE = ("No release starts while this issue is open. Once it is closed, the release tries again on "
              "`next` as it then stands, when one is next started (`CLAUDE.md`, \"Releasing\").")


# What the site's own check answers (site/src/coach-down.ts), and what the owner does about it.
COACH_TROUBLE = {
    "credit": "The site's Anthropic account is out of credit: add credit under Billing in the Claude Console.",
    "limit": "The site's Anthropic account has reached its spending limit: raise it in the Claude Console, or wait for it to reset.",
    "key": "Anthropic refused the site's key: give the site one that works (site/README.md).",
    "busy": "Anthropic's service was busy each time it was asked, so this could not be settled.",
}


def waited(answer):
    """The line's words for how long trainees waited on the version before, or "" without them. Only whole numbers under
    ten minutes are taken from the answer, since the line is printed in a public place."""
    before = answer.get("waits") if isinstance(answer, dict) else None
    before = before.get("before") if isinstance(before, dict) else None
    said = []
    for kind in ("training", "practice"):
        times = before.get(kind) if isinstance(before, dict) else None
        both = [times.get(k) for k in ("median_ms", "p90_ms")] if isinstance(times, dict) else [None]
        if all(type(ms) is int and 0 <= ms < 600_000 for ms in both):
            median, p90 = (f"{ms / 1000:.1f}" for ms in both)
            said.append(f"{kind} {median} and {p90}" if said
                        else f"{kind} {median} seconds, and over {p90} for one reply in ten")
    return f" On the version before, trainees waited for the coach: {'; '.join(said)}." if said else ""


def coach(answer):
    """(go, line) from the site's answer to its coach check; go is None where asking again may settle it."""
    go, line = about_the_coach(answer)
    return go, line + waited(answer)


def about_the_coach(answer):
    if not isinstance(answer, dict) or "ok" not in answer:
        return None, "The live site gave no answer to whether its coach can answer."
    if answer["ok"] is True:
        return True, "The live site's coach answered on the site's own key."
    why = answer.get("why")
    if why == "busy":
        return None, "The coach on the live site can't answer yet. " + COACH_TROUBLE["busy"]
    if why in COACH_TROUBLE:
        return True, "**The coach on the live site can't answer anyone.** " + COACH_TROUBLE[why]
    return False, "Anthropic could not accept what the live site sent, so its coach can't answer. The site's log has the reason."


def ask_coach(url):
    try:
        with urllib.request.urlopen(urllib.request.Request(
                url.rstrip("/") + "/api/coach-check", method="POST", headers={"User-Agent": "bootcamp-checks"}), timeout=90) as res:
            return json.load(res)
    except (OSError, ValueError):
        return None


def coach_on(url, ask=ask_coach, wait=time.sleep, tries=5):
    """Asks until the answer settles it. A service still busy at the end lets the release go, with its line; a site
    that never answered at all does not."""
    answer = None
    for i in range(tries):
        if i:
            wait(20)
        answer = ask(url)
        go, line = coach(answer)
        if go is not None:
            return go, line
    return answer is not None and "ok" in answer, line


def failure(stage, sha, base, run_url, reasons=None, moved=False, why=""):
    """(title, body) of the issue the release files in this repo, labelled `release-failed`."""
    short = sha[:8] if sha else ""
    fix = "Fix the fault with a pull request into `next`."
    if stage == "look" and why == "diverged":
        title = "Release: `main` has commits that `next` lacks"
        text = ("The release could not start: `main` has commits that `next` lacks, so `main` cannot simply "
                "move forward. Bring `next` up to `main` with a pull request into `next` that merges `main` "
                "into it.")
    elif stage == "look" and why == "setting":
        title = "Release: the setting for its coaches can't be read"
        text = (f"The release stopped in its first step, before anything was spent:\n\n"
                f"{reasons.strip() if reasons and reasons.strip() else 'The run log says why.'}\n\n{fix}")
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
    return title, f"{text}\n\nThe run: {run_url}\n\n{WAIT_NOTE}\n\n<!-- release-failure {stage} {sha} -->"


PROOF_RUNS = (".github/workflows/site-round.yml", ".github/workflows/measure.yml")


def proof_run(proof, repo):
    """The id of the Actions run of this repo that a "which passed:" proof line links to, or ""."""
    found = re.search(rf", which passed: .*?https://github\.com/{re.escape(repo)}/actions/runs/(\d+)", proof or "", re.I)
    return found[1] if found else ""


def unproved(proof, failures, releases, run, sha):
    """Why a release may not start after a stopped one with this proof line, or "" where it may. A release was
    stopped where one filed a release-failed issue after the last record of a release that went out; the step for a
    database change is filed by one that did go out. A whole release is never the cheapest proof of its mend: what
    failed is run alone on the commit to be released, and the line links to that run, which passed; or the line says
    why the cheaper check is not used. Where the checks were what failed, the free checks' own run is that proof."""
    def filed(issues):
        return [i for i in issues if i.get("pull_request") is None]

    last = max((i["created_at"] for i in filed(releases)), default="")
    stops = [i for i in filed(failures)
             if i["created_at"] > last and "<!-- release-failure schema " not in (i.get("body") or "")]
    if not stops:
        return ""
    newest = max(stops, key=lambda i: i["created_at"])
    accepted = PROOF_RUNS
    if "<!-- release-failure checks " in (newest.get("body") or ""):
        accepted += (".github/workflows/checks.yml",)
    if (re.search(r"\. Not used because \S", proof or "", re.I)
            and not re.match(r"\s*Cheapest proof:\s*this run\b", proof, re.I)):
        return ""
    if (run.get("conclusion") == "success" and run.get("head_sha") == sha
            and str(run.get("path", "")).split("@")[0] in accepted):
        return ""
    return ("The last release was stopped, so another whole release is not the cheapest proof of its mend, and nothing "
            f"was spent. Run what failed, alone, on {sha[:8]} (site-round.yml with its practice or replay box, "
            'measure.yml with its tests box, or the checks where they were what failed), and give "Cheapest proof: <that run>, which passed: <its link>". Or '
            'say why none can: "Cheapest proof: <check>. Not used because <why>".')


def open_issues(path):
    """The open issues' numbers, one a line in the file at path; none without one."""
    if not path or not os.path.exists(path):
        return set()
    with open(path, encoding="utf-8") as f:
        return {int(l) for l in f.read().split() if l.strip().isdigit()}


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
    na = sub.add_parser("name")
    na.add_argument("rev")
    na.add_argument("--typed", default="")
    s = sub.add_parser("summary")
    s.add_argument("base")
    s.add_argument("head")
    s.add_argument("--measure")
    w = sub.add_parser("site")
    w.add_argument("base")
    w.add_argument("head")
    wh = sub.add_parser("whole")
    wh.add_argument("base")
    wh.add_argument("head")
    la = sub.add_parser("last")
    la.add_argument("issues")
    la.add_argument("main")
    d = sub.add_parser("due")
    d.add_argument("last_out", nargs="?", default="")
    d.add_argument("--now")
    c = sub.add_parser("compare")
    c.add_argument("results")
    c.add_argument("--rev", required=True)
    c.add_argument("--open")
    c.add_argument("--baseline-out", required=True)
    c.add_argument("--cap-out", required=True)
    g = sub.add_parser("gate")
    g.add_argument("results")
    g.add_argument("round")
    g.add_argument("--rev", required=True)
    g.add_argument("--open")
    g.add_argument("--confirm")
    un = sub.add_parser("unread")
    un.add_argument("issues")
    un.add_argument("base")
    un.add_argument("head")
    wi = sub.add_parser("waiting-issues")
    wi.add_argument("--rev", required=True)
    te = sub.add_parser("testers")
    te.add_argument("issues")
    te.add_argument("main")
    le = sub.add_parser("lends")
    le.add_argument("run")
    ud = sub.add_parser("undecided")
    ud.add_argument("new_sha")
    ud.add_argument("results", nargs="*")
    rp = sub.add_parser("reuse-plan")
    rp.add_argument("new_sha")
    rp.add_argument("results", nargs="*")
    rp.add_argument("--kept-out", required=True)
    rp.add_argument("--from-out", required=True)
    m = sub.add_parser("merge")
    m.add_argument("--tests", default="")
    m.add_argument("--source", default="")
    m.add_argument("--new")
    m.add_argument("--kept")
    m.add_argument("--out", required=True)
    pr = sub.add_parser("proof-run")
    pr.add_argument("proof")
    up = sub.add_parser("unproved")
    up.add_argument("proof")
    for name in ("failures", "releases", "run", "sha"):
        up.add_argument(name)
    co = sub.add_parser("coach")
    co.add_argument("url")
    f = sub.add_parser("failure")
    f.add_argument("stage")
    f.add_argument("sha")
    f.add_argument("base")
    f.add_argument("run_url")
    f.add_argument("--reasons")
    f.add_argument("--moved", default="")
    f.add_argument("--why", default="")
    a = p.parse_args()
    if a.cmd == "name":
        try:
            coaches = coaches_at(a.rev)
        except BadSetting as e:
            print(e, file=sys.stderr)
            return 1
        except subprocess.CalledProcessError as e:
            print(f"git could not read the commit {a.rev}: {(e.stderr or '').strip()}", file=sys.stderr)
            return 2
        wrong = typed_wrong(a.typed, coaches)
        if wrong:
            print(wrong, file=sys.stderr)
            return 3
        print(run_name(coaches))
    elif a.cmd == "proof-run":
        print(proof_run(a.proof, os.environ["GITHUB_REPOSITORY"]))
    elif a.cmd == "unproved":
        why = unproved(a.proof, load_json(a.failures), load_json(a.releases), load_json(a.run), a.sha)
        if why:
            print(why)
    elif a.cmd == "summary":
        print(summary(git("rev-parse", a.base).strip(), git("rev-parse", a.head).strip(), a.measure))
    elif a.cmd == "site":
        print(site(a.base, a.head))
    elif a.cmd == "whole":
        print(whole(a.base, a.head))
    elif a.cmd == "last":
        found = released(load_json(a.issues) or [], a.main)
        if not found:
            return 1
        print(found[0]["number"], found[0]["sha"], found[0]["out"])
    elif a.cmd == "due":
        now = when(a.now) if a.now else datetime.datetime.now(datetime.timezone.utc)
        print("yes" if due(a.last_out, now) else "no")
    elif a.cmd == "compare":
        retry, _ = retry_list(load_json(a.results), waiting_at(a.rev), open_issues(a.open))
        if retry:
            with open(a.baseline_out, "w", encoding="utf-8") as fh:
                json.dump(retry_baseline(retry), fh, indent=1)
            tests = sorted({t for t, _ in retry})
            with open(a.cap_out, "w", encoding="utf-8") as fh:
                fh.write(str(retry_cap(len(tests))))
            print(",".join(tests))
    elif a.cmd == "gate":
        results, confirm = load_json(a.results), load_json(a.confirm)
        reasons, notes = gate(results, a.round, confirm, waiting_at(a.rev), open_issues(a.open))
        try:
            coaches = coaches_at(a.rev)
        except BadSetting as e:
            reasons.append(str(e))
        else:
            if coaches["training"] != SHIPS:
                reasons += wrong_tests(results, confirm, coaches["training"])
            if a.round == "success" and any(c != SHIPS for c in coaches.values()):
                reasons += wrong_rounds(coaches)
        for line in reasons or notes:
            print(f"- {line}")
        return 1 if reasons else 0
    elif a.cmd == "unread":
        print(", ".join(unread(load_json(a.issues), a.base, a.head)))
    elif a.cmd == "waiting-issues":
        for issue in sorted(set(waiting_at(a.rev).values())):
            print(issue)
    elif a.cmd == "coach":
        go, line = coach_on(a.url)
        print(line)
        return 0 if go else 1
    elif a.cmd == "testers":
        print("true" if testers_due(released(load_json(a.issues) or [], a.main)) else "false")
    elif a.cmd == "lends":
        print("yes" if lends(load_json(a.run)) else "no")
    elif a.cmd == "undecided":
        from coverage import tests as tests_at
        print(",".join(undecided(tests_at(a.new_sha), lenders(a.results, a.new_sha, training_at(a.new_sha)))))
    elif a.cmd == "reuse-plan":
        from coverage import tests as tests_at
        tests = tests_at(a.new_sha)
        coach, table = training_at(a.new_sha), table_at(a.new_sha)

        def reworded(sha):
            before = table_at(sha)
            return {t for t in tests if before.get(t) != table.get(t) or
                    opening_words(sha, table.get(t, {}).get("group")) != opening_words(a.new_sha, table.get(t, {}).get("group"))}

        sources = [(r["rev"], r) for r in lenders(a.results, a.new_sha, coach)]
        kept, run = keep_passes(sources, lambda sha: changed(sha, a.new_sha), tests, groups_at(a.new_sha), coach,
                                reworded)
        with open(a.kept_out, "w", encoding="utf-8") as fh:
            json.dump([r for rows in kept.values() for r in rows], fh, indent=1, ensure_ascii=False)
        with open(a.from_out, "w", encoding="utf-8") as fh:
            fh.write(",".join(kept))
        print("all" if run == tests else ",".join(run))
    elif a.cmd == "merge":
        due = [t for t in a.tests.split(",") if t] if a.tests != "all" else ["all"]
        data = merge(load_json(a.new), load_json(a.kept) or [], due, a.source)
        if data is None:
            print("Tests were due and no run of them came, so there is no measure to judge.")
            return 1
        with open(a.out, "w", encoding="utf-8") as fh:
            json.dump(data, fh, indent=1, ensure_ascii=False)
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
