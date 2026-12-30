"""Tests of the release's decisions (measure/release.py). Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import datetime
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import release  # noqa: E402

UTC = datetime.timezone.utc
A, B, C = "a" * 40, "b" * 40, "c" * 40


def record(sha, base, measure):
    """A release's record, in the shape release.py summary has written since the first release."""
    return "\n".join([
        f"This release moves `main` from `{base[:8]}` to `{sha[:8]}`.", "",
        "## What changes", "", "- #75 Something", "",
        "## The measure", "", measure, "",
        release.MARK.format(sha=sha, base=base), "",
        "## Tester rounds", "", "- `zealous/01`: not a measure line",
    ])


MEASURED = "\n".join([
    "Every test, once (cost $51.99):", "", "- sonnet: 95 of 104 statements pass", "",
    "Failing in its one run:", "",
    "- `lets-a-second-miss-pass/03-only-recorded-responses`",
    "- `refuses-a-false-pass/07-one-card-that-agrees`", "",
    "Runs that failed to finish:", "", "- `steamroller` (sonnet): no result",
])


def results(verdicts, errors=()):
    rows = [{"test": t, "coach": "sonnet", "verdicts": {}} for t in verdicts]
    rows += [{"test": t, "coach": "sonnet", "verdicts": {}, "error": "no result"} for t in errors]
    return {"results": rows, "verdicts": verdicts}




def shipped():
    def git(*args, **kw):
        return subprocess.run(["git", "-C", os.path.join(HERE, ".."), *args], capture_output=True, encoding="utf-8",
                              check=True, env=env, **kw).stdout.strip()
    with tempfile.TemporaryDirectory() as d:
        env = {**os.environ, "GIT_INDEX_FILE": os.path.join(d, "index"), "GIT_AUTHOR_NAME": "t",
               "GIT_AUTHOR_EMAIL": "t@example.com", "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com"}
        git("read-tree", "HEAD")
        blob = git("hash-object", "-w", "--stdin", input=json.dumps({"training": release.SHIPS, "practice": release.SHIPS}))
        git("update-index", "--add", "--cacheinfo", f"100644,{blob},{release.SETTING}")
        return git("commit-tree", git("write-tree"), "-p", "HEAD", "-m", "the setting that ships")


class Released(unittest.TestCase):
    def test_the_newest_release_main_reached_comes_first(self):
        issues = [
            {"number": 50, "body": record(A, C, MEASURED), "closed_at": "2026-11-28T15:12:12Z"},
            {"number": 56, "body": record(B, C, MEASURED), "closed_at": "2026-11-28T16:06:54Z"},
            {"number": 60, "body": record(C, B, MEASURED), "closed_at": None},
            {"number": 61, "body": "no mark"},
            {"number": 62, "body": record(B, C, MEASURED), "pull_request": {}},
        ]
        found = release.released(issues, "main", ancestor=lambda sha, main: sha in (A, B))
        self.assertEqual([r["number"] for r in found], [56, 50])
        self.assertEqual(found[0]["out"], "2026-11-28T16:06:54Z")

    def test_a_record_still_open_counts_from_when_it_opened(self):
        issues = [{"number": 7, "body": record(A, C, MEASURED), "closed_at": None, "created_at": "2026-11-30T14:00:00Z"}]
        self.assertEqual(release.released(issues, "main", ancestor=lambda *_: True)[0]["out"], "2026-11-30T14:00:00Z")


class Due(unittest.TestCase):
    def at(self, text):
        return datetime.datetime.fromisoformat(text).replace(tzinfo=UTC)

    def test_a_week_whose_release_went_out_waits_for_monday(self):
        out = "2026-11-28T16:06:54Z"
        self.assertFalse(release.due(out, self.at("2026-11-29T13:41:00")))
        self.assertTrue(release.due(out, self.at("2026-11-30T13:41:00")))

    def test_a_monday_release_holds_the_rest_of_its_week(self):
        out = "2026-11-30T21:00:00Z"
        self.assertFalse(release.due(out, self.at("2026-12-01T13:41:00")))
        self.assertFalse(release.due(out, self.at("2026-12-06T23:59:00")))
        self.assertTrue(release.due(out, self.at("2026-12-07T00:00:00")))

    def test_a_week_whose_release_failed_tries_again_the_next_day(self):
        self.assertTrue(release.due("2026-11-28T16:06:54Z", self.at("2026-12-01T13:41:00")))

    def test_with_no_release_yet_it_is_due(self):
        self.assertTrue(release.due("", self.at("2026-12-01T13:41:00")))


class Gate(unittest.TestCase):
    """Every statement that fails is run again once, and stops the release only if it fails again
    (the owner, Dec 21, 2026; before it, only a statement that passed at the last release could stop it).
    test_stricter_release.py holds the rest."""

    def test_it_goes_when_nothing_failed(self):
        now = results({"t": {"01": "pass", "02": "pass"}, "u": {"01": "pass"}})
        self.assertEqual(release.gate(now, "success"), ([], []))

    def test_run_again_clears_what_passes_there_and_keeps_what_fails(self):
        now = results({"t": {"01": "fail", "02": "fail"}})
        confirm = {"results": [{"test": "t"}], "verdicts": {"t": {"01": "pass", "02": "fail"}}}
        reasons, notes = release.gate(now, "success", confirm)
        self.assertIn("`t/02`", reasons[0])
        self.assertNotIn("`t/01`", reasons[0])
        self.assertIn("`t/01`", notes[0])

    def test_what_the_run_again_could_not_judge_still_stops_it(self):
        now = results({"t": {"01": "fail"}, "u": {"01": "fail"}})
        unfinished = {"results": [{"test": "t", "error": "cap reached"}], "verdicts": {"t": {"01": "pass"}}}
        self.assertIn("`t/01`", release.gate(now, "success", unfinished)[0][0])
        missing = {"results": [{"test": "t"}], "verdicts": {"t": {"01": "pass"}}}
        reasons = release.gate(now, "success", missing)[0]
        self.assertIn("`u/01`", reasons[0])
        self.assertNotIn("`t/01`", reasons[0])

    def test_one_unjudged_statement_does_not_throw_away_the_rest_of_the_run_again(self):
        # Release run 50965203339: the judge gave no vote on one statement of one test, and the gate then
        # counted three statements that had passed when run again as failing again.
        now = results({"t": {"03": "fail"}, "u": {"01": "fail"}, "v": {"02": "fail"}})
        again = {"results": [{"test": "t", "error": "not graded, since the judge gave no vote: 08, 09"},
                             {"test": "u"}, {"test": "v"}],
                 "verdicts": {"t": {"03": "pass"}, "u": {"01": "pass"}, "v": {"02": "fail"}}}
        reasons, notes = release.gate(now, "success", again)
        self.assertEqual(len(reasons), 1)
        self.assertIn("`v/02`", reasons[0])
        self.assertNotIn("`t/03`", reasons[0])
        self.assertNotIn("`u/01`", reasons[0])
        self.assertIn("`t/03`", notes[0])

    def test_a_statement_the_run_again_left_unjudged_still_stops_it(self):
        now = results({"t": {"08": "fail"}})
        again = {"results": [{"test": "t", "error": "not graded, since the judge gave no vote: 08"}],
                 "verdicts": {"t": {"08": "pass"}}}
        self.assertIn("`t/08`", release.gate(now, "success", again)[0][0])

    def test_a_statement_the_first_run_left_ungraded_is_run_again_not_counted_unfinished(self):
        # Release run 50951048960: teaches-experts-and-facts-on-its-own/05 got no judge vote, and the gate
        # stopped on it as a run that did not finish, without running it again.
        now = {"results": [{"test": "t", "coach": "sonnet", "verdicts": {"01": {"passes": True}},
                            "error": "not graded, since the judge gave no vote: 05"}],
               "verdicts": {"t": {"01": "pass"}}}
        self.assertEqual(release.retry_list(now, {}, [])[0], [("t", "05")])
        passed = {"results": [{"test": "t"}], "verdicts": {"t": {"05": "pass"}}}
        reasons, notes = release.gate(now, "success", passed)
        self.assertEqual(reasons, [])
        self.assertIn("`t/05`", notes[0])
        failed = {"results": [{"test": "t"}], "verdicts": {"t": {"05": "fail"}}}
        self.assertIn("`t/05`", release.gate(now, "success", failed)[0][0])
        unjudged = {"results": [{"test": "t", "error": "not graded, since the judge gave no vote: 05"}],
                    "verdicts": {"t": {}}}
        self.assertIn("`t/05`", release.gate(now, "success", unjudged)[0][0])
        self.assertIn("`t/05`", release.gate(now, "success", None)[0][0])

    def test_a_run_that_did_not_finish_still_stops_it(self):
        now = results({"t": {"01": "pass"}}, errors=["u"])
        self.assertIn("did not finish", release.gate(now, "success", {"results": [], "verdicts": {}})[0][0])

    def test_a_new_statement_that_fails_twice_stops_it_too(self):
        now = results({"t": {"04": "fail"}})
        self.assertIn("`t/04`", release.gate(now, "success", now)[0][0])

    def test_a_failed_site_round_stops_it(self):
        self.assertIn("site round", release.gate(results({}), "failure")[0][0])

    def test_no_measure_or_an_unfinished_one_stops_it(self):
        self.assertTrue(release.gate(None, "success")[0])
        self.assertIn("did not finish", release.gate(results({}, errors=["t"]), "success")[0][0])

    def test_the_run_again_reads_the_statements_to_retry_as_passing(self):
        self.assertEqual(release.retry_baseline([("t", "01"), ("u", "02")]),
                         {"verdicts": {"t": {"01": "pass"}, "u": {"02": "pass"}}})


class Failure(unittest.TestCase):
    URL = "https://github.com/o/r/actions/runs/1"

    def test_every_stage_files_one_issue_with_its_mark_and_run(self):
        for stage in ("look", "checks", "gate", "publish", "schema"):
            title, body = release.failure(stage, A, B, self.URL, "- why", True, "")
            self.assertTrue(title)
            self.assertIn(self.URL, body)
            self.assertIn(f"<!-- release-failure {stage} {A} -->", body)
            self.assertEqual("No release starts" in body, True)

    def test_what_each_stage_says(self):
        self.assertIn("lacks", release.failure("look", "", "", self.URL, why="diverged")[0])
        self.assertIn("- a statement fell back", release.failure("gate", A, B, self.URL, "- a statement fell back")[1])
        self.assertIn(f"back at `{B[:8]}`", release.failure("publish", A, B, self.URL, moved=True)[1])
        self.assertIn("nothing changed", release.failure("publish", A, B, self.URL, moved=False)[1])
        schema = release.failure("schema", A, B, self.URL)[1]
        self.assertIn("schema.sql", schema)
        self.assertNotIn(release.WAIT_NOTE, schema)
        with self.assertRaises(ValueError):
            release.failure("hold", A, B, self.URL)


class Record(unittest.TestCase):
    def test_c5_the_record_lists_every_change_since_the_last_release_and_names_no_tier(self):
        with tempfile.TemporaryDirectory() as repo:
            def git(*args):
                return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", *args],
                                      cwd=repo, capture_output=True, encoding="utf-8", check=True).stdout.strip()

            def commit(path, text, message):
                with open(os.path.join(repo, path), "w", encoding="utf-8") as f:
                    f.write(text)
                git("add", "-A")
                git("commit", "-q", "-m", message)

            git("init", "-q", "-b", "main")
            commit("a.txt", "a", "base")
            base = git("rev-parse", "HEAD")
            git("checkout", "-q", "-b", "work")
            commit("b.txt", "b", "Change the skill")
            git("checkout", "-q", "main")
            git("merge", "--no-ff", "-q", "work", "-m", "Merge pull request #12 from o/work", "-m", "Change the skill")
            commit("c.txt", "c", "A commit made on next itself")
            head = git("rev-parse", "HEAD")
            out = subprocess.run([sys.executable, os.path.join(HERE, "release.py"), "summary", base, head],
                                 capture_output=True, encoding="utf-8", check=True,
                                 env={**os.environ, "GATE_REPO": repo}).stdout
        self.assertIn("- #12 Change the skill", out.splitlines())
        self.assertIn("- A commit made on next itself", out.splitlines())
        self.assertNotIn("tier", out.lower())


class OnTheRepo(unittest.TestCase):
    def test_gate_exits_1_to_stop_and_0_to_go(self):
        with tempfile.TemporaryDirectory() as d:
            res, again = os.path.join(d, "results.json"), os.path.join(d, "again.json")
            with open(res, "w", encoding="utf-8") as f:
                json.dump(results({"t": {"01": "fail"}}), f)
            with open(again, "w", encoding="utf-8") as f:
                json.dump(results({"t": {"01": "pass"}}), f)
            cmd = [sys.executable, os.path.join(HERE, "release.py"), "gate", res]
            tail = ["--rev", shipped(), "--confirm", again]
            self.assertEqual(subprocess.run(cmd + ["success"] + tail, capture_output=True).returncode, 0)
            stop = subprocess.run(cmd + ["failure"] + tail, capture_output=True, encoding="utf-8")
            self.assertEqual(stop.returncode, 1)
            self.assertIn("site round", stop.stdout)


class UnreadTeaching(unittest.TestCase):
    """No release starts while the teaching holds a change the owner was not shown (the owner, Dec 23, 2026)."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.at = folder.name
        self.git("init", "-q")
        self.enterContext(mock.patch.object(release, "git", self.git))
        self.enterContext(mock.patch.object(release, "ROOT", self.at))
        self.base = self.commit({"skills/x/SKILL.md": "one\n", "site/app.ts": "code\n"})

    def git(self, *args):
        return subprocess.run(["git", "-C", self.at, "-c", "user.name=t", "-c", "user.email=t@t", *args], check=True,
                              capture_output=True, encoding="utf-8").stdout

    def commit(self, files):
        for name, words in files.items():
            path = os.path.join(self.at, name)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            if words is None:
                os.remove(path)
            else:
                with open(path, "w", encoding="utf-8") as f:
                    f.write(words)
        self.git("add", "-A")
        self.git("commit", "-qm", "x")
        return self.git("rev-parse", "HEAD").strip()

    def shown(self, sha, login="github-actions[bot]", mark="shown-before-release"):
        return {"number": 1, "user": {"login": login}, "body": f"Words.\n\n<!-- {mark} {sha} -->"}

    def test_a_change_is_unread_until_it_is_shown_before_a_release(self):
        head = self.commit({"skills/x/SKILL.md": "two\n", "site/app.ts": "more\n"})
        self.assertEqual(release.unread([], self.base, head), ["skills/x/SKILL.md"])
        self.assertEqual(release.unread([self.shown(head)], self.base, head), [])
        later = self.commit({"site/app.ts": "yet more\n"})
        self.assertEqual(release.unread([self.shown(head)], self.base, later), [])
        mended = self.commit({"skills/x/SKILL.md": "three\n"})
        self.assertEqual(release.unread([self.shown(head)], self.base, mended), ["skills/x/SKILL.md"])

    def test_a_weekly_digest_or_someone_elses_issue_shows_nothing(self):
        head = self.commit({"skills/x/SKILL.md": "two\n"})
        for issue in (self.shown(head, mark="mason-digest"), self.shown(head, login="someone"), self.shown("f" * 40)):
            self.assertEqual(release.unread([issue], self.base, head), ["skills/x/SKILL.md"])

    def test_teaching_moved_away_is_unread_and_teaching_put_back_is_not(self):
        away = self.commit({"skills/x/SKILL.md": None, "old/SKILL.md": "one\n"})
        self.assertEqual(release.unread([], self.base, away), ["skills/x/SKILL.md"])
        back = self.commit({"skills/x/SKILL.md": "one\n"})
        self.assertEqual(release.unread([self.shown(away)], self.base, back), [])


class ReleaseWorkflowTrigger(unittest.TestCase):
    """C1: the release workflow has no schedule trigger and can be started by hand."""

    def test_c1_no_schedule_trigger_and_started_by_hand(self):
        path = os.path.join(HERE, "..", ".github", "workflows", "release.yml")
        with open(path, encoding="utf-8") as f:
            lines = [l.split("#")[0].rstrip() for l in f.read().splitlines()]
        on = lines[lines.index("on:") + 1:]
        on = on[:next((i for i, l in enumerate(on) if l and not l.startswith(" ")), len(on))]
        self.assertFalse([l for l in on if l.strip().startswith("schedule")], "a schedule trigger remains")
        self.assertFalse([l for l in lines if "cron:" in l], "a cron line remains")
        self.assertTrue([l for l in on if l.strip() == "workflow_dispatch:"], "no start by hand")


class ReleaseFailuresStayHere(unittest.TestCase):
    """A failure of the release is filed in this repo, so the release needs no other repo."""

    def setUp(self):
        path = os.path.join(HERE, "..", ".github", "workflows", "release.yml")
        with open(path, encoding="utf-8") as f:
            self.text = f.read()

    def test_the_workflow_names_no_other_repo_and_asks_no_app_token_for_issues(self):
        self.assertFalse("task-queue" in self.text or "task queue" in self.text, "the task queue is still named")
        self.assertFalse("permission-issues" in self.text, "an App token is still asked for issues")

    def test_the_failure_and_the_wait_use_one_label_that_is_not_the_records(self):
        label = re.search(r"^  FAILED_LABEL: (\S+)$", self.text, re.M)
        self.assertTrue(label, "no FAILED_LABEL")
        self.assertNotEqual(label.group(1), "release", "closing a record labelled release starts the copies")
        waits = 'repos/$GITHUB_REPOSITORY/issues?state=open&labels=$FAILED_LABEL' in self.text
        self.assertTrue(waits, "the first step does not look here for a waiting failure")
        self.assertTrue('--label "$FAILED_LABEL"' in self.text, "the failure is not filed with the label")



# Ticket #272 (blueprint #270): a release runs each conversation test once, with Sonnet coaching, and
# runs again the tests with a statement that fails (since Dec 21, 2026, every such statement).

WORKFLOWS = os.path.join(HERE, "..", ".github", "workflows")
EVALS_DIR = os.path.join(HERE, "evals")


def workflow(name):
    with open(os.path.join(WORKFLOWS, name), encoding="utf-8") as f:
        return f.read()


def block(text, head, indent):
    """The lines under the line `head` at `indent` spaces, up to the next line at that indent or less."""
    lines = text.splitlines()
    start = lines.index(" " * indent + head)
    out = []
    for line in lines[start + 1:]:
        if line.strip() and len(line) - len(line.lstrip()) <= indent:
            break
        out.append(line)
    return "\n".join(out)


def value(text, key):
    found = re.search(rf"(?m)^\s+{re.escape(key)}: (.*)$", text)
    return found.group(1).strip() if found else None


def scalar(text):
    return text[1:-1] if text[:1] in "\"'" and text[-1:] == text[:1] else text


def evaluate(expr, event, inputs):
    """A GitHub expression of the kinds these workflows use (==, !=, !, &&, ||, quoted strings, inputs,
    github.event_name), read as GitHub reads it: && and || give back one of their operands, and an
    input the caller did not pass is null."""
    e = expr.strip()
    if e.startswith("${{"):
        e = e[3:-2]
    e = re.sub(r"inputs\.([\w-]+)", lambda m: f"I.get({m.group(1)!r})", e)
    e = re.sub(r"needs\.[\w-]+\.result", "'success'", e).replace("cancelled()", "False")
    e = e.replace("github.event_name", "E").replace("&&", " and ").replace("||", " or ")
    e = re.sub(r"!(?!=)", " not ", e)
    return eval(e, {"__builtins__": {}}, {"E": event, "I": inputs})  # noqa: S307 (our own workflow files)


def dispatch_default(text, name):
    return scalar(value(block(block(text, "workflow_dispatch:", 2), f"{name}:", 6), "default"))


def release_calls_measure(typed_coaches):
    """The inputs the release passes to measure.yml's full run, when the owner starts it with these coaches."""
    call = block(block(workflow("release.yml"), "measure:", 2), "with:", 4)
    inputs = {k: "sha" for k in re.findall(r"(?m)^\s+([\w-]+):", call)}
    named = value(call, "coaches").replace("needs.look.outputs.coach", "'sonnet'")
    inputs["coaches"] = evaluate(named, "workflow_dispatch", {"coaches": typed_coaches})
    # With no stopped release to reuse from, the job that chooses the tests asks for all of them.
    assert value(call, "tests") == "${{ needs.prior.outputs.tests }}"
    assert "tests=all" in block(workflow("release.yml"), "prior:", 2)
    inputs["tests"] = "all"
    return inputs


def full_run(inputs):
    """(coaches, tests) that measure.yml's full run hands run_tests.py. Called from the release, a
    workflow sees the release's own event, workflow_dispatch."""
    full = block(workflow("measure.yml"), "full:", 2)
    assert evaluate(value(full, "if"), "workflow_dispatch", inputs), "the full run does not run"
    return (evaluate(value(full, "COACHES"), "workflow_dispatch", inputs),
            evaluate(value(full, "TESTS"), "workflow_dispatch", inputs))


def dry_run(tests, coaches):
    """run_tests.py's plan for a full run, from its dry run, which sends nothing."""
    with tempfile.TemporaryDirectory() as d:
        out = subprocess.run([sys.executable, os.path.join(HERE, "run_tests.py"), "run", "--rev", "HEAD",
                              "--out", os.path.join(d, "r.json"), "--cap", "1000", "--dry-run", "--tests", tests]
                             + (["--coaches", coaches] if coaches is not None else []),
                             capture_output=True, encoding="utf-8", check=True).stdout
    return int(re.search(r"full run: (\d+) runs", out).group(1))


class OneRunEachAtRelease(unittest.TestCase):
    """C4: a release, and a full run started by hand with no coaches given, runs each test once with
    Sonnet as the coach, not twice."""

    def test_c4_a_release_with_no_coaches_given_runs_each_test_once_with_sonnet(self):
        typed = dispatch_default(workflow("release.yml"), "coaches")
        for coaches in (typed, ""):  # left as it stands, or blanked
            self.assertEqual(full_run(release_calls_measure(coaches))[0].split(","), ["sonnet"], repr(coaches))

    def test_c4_a_caller_that_names_no_coaches_gets_one_run_with_sonnet(self):
        call = block(block(workflow("measure.yml"), "workflow_call:", 2), "coaches:", 6)
        self.assertEqual(scalar(value(call, "default")).split(","), ["sonnet"])

    def test_c4_a_full_run_by_hand_with_no_coaches_given_runs_each_test_once_with_sonnet(self):
        measure = workflow("measure.yml")
        typed = dispatch_default(measure, "coaches")
        for coaches in (typed, ""):
            inputs = {"cap": "220", "coaches": coaches, "tests": "", "engine": ""}
            self.assertEqual(full_run(inputs)[0].split(","), ["sonnet"], repr(coaches))
        # From the command line too: run_tests.py run with no --coaches runs each test once.
        self.assertEqual(dry_run("opens-for-a-beginner", None), 1)


class EveryTestAtRelease(unittest.TestCase):
    """C7: a release's measure runs every test in the conversation tests folder, with none left out."""

    def test_c7_the_release_run_of_the_measure_leaves_no_test_out(self):
        coaches, tests = full_run(release_calls_measure(dispatch_default(workflow("release.yml"), "coaches")))
        on_disk = [d for d in os.listdir(EVALS_DIR) if os.path.exists(os.path.join(EVALS_DIR, d, "case.yaml"))]
        self.assertTrue(on_disk)
        self.assertEqual(dry_run(tests, coaches), len(on_disk) * len(coaches.split(",")))


class RunAgainWhatFellBack(unittest.TestCase):
    """C5: a statement that fails in the release's one run is listed to run again, and the gate stops
    the release only when it fails in the run again as well."""

    def setUp(self):
        import coverage
        import run_tests
        self.run_tests = run_tests
        self.sha = coverage.git("rev-parse", "HEAD").strip()
        self.t, self.u = coverage.tests("HEAD")[:2]
        self.s = sorted(run_tests.statements(self.t, "HEAD"))[0]
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)

    def write(self, name, data):
        path = os.path.join(self.dir.name, name)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f)
        return path

    def one_run(self, name, failing):
        """A run of one Sonnet coach on each test, where `failing` fails and every other statement passes."""
        rows = [{"test": t, "coach": "sonnet", "cost": 0.0,
                 "verdicts": {s: {"passes": (t, s) != failing, "reason": ""}
                              for s in self.run_tests.statements(t, "HEAD")}} for t in (self.t, self.u)]
        return self.write(name, {"results": rows, "verdicts": self.run_tests.verdicts(rows)})

    def release(self, *args):
        return subprocess.run([sys.executable, os.path.join(HERE, "release.py"), *args],
                              capture_output=True, encoding="utf-8")

    def test_c5_a_statement_that_fails_in_the_one_run_is_listed_to_run_again(self):
        now = self.one_run("results.json", (self.t, self.s))
        base = os.path.join(self.dir.name, "baseline.json")
        cap = os.path.join(self.dir.name, "cap.txt")
        out = self.release("compare", now, "--rev", "HEAD", "--baseline-out", base, "--cap-out", cap)
        self.assertEqual(out.stdout.strip(), self.t)
        with open(cap, encoding="utf-8") as f:
            self.assertEqual(f.read(), "30")
        with open(base, encoding="utf-8") as f:
            self.assertEqual(json.load(f)["verdicts"][self.t][self.s], "pass")

    def test_c5_it_stops_the_release_only_when_it_fails_in_the_run_again_too(self):
        now = self.one_run("results.json", (self.t, self.s))
        gate = ["gate", now, "success", "--rev", shipped(), "--confirm"]
        failed_again = self.release(*gate, self.one_run("again-fails.json", (self.t, self.s)))
        self.assertEqual(failed_again.returncode, 1)
        self.assertIn(f"`{self.t}/{self.s}`", failed_again.stdout)
        passed_again = self.release(*gate, self.one_run("again-passes.json", None))
        self.assertEqual(passed_again.returncode, 0, passed_again.stdout)
        self.assertIn(f"`{self.t}/{self.s}`", passed_again.stdout)  # named in the notes as cleared


class ProofAfterAStoppedRelease(unittest.TestCase):
    """After a release is stopped, the next one starts only on a passing run of what failed, on the same
    commit, or on the reason why none is used."""
    SHA = "a" * 40
    OUT = [{"created_at": "2026-12-20T10:00:00Z"}]
    STOPPED = [{"created_at": "2026-12-30T10:00:00Z"}]
    LINK = "Cheapest proof: the atheism practice round, which passed: https://github.com/o/r/actions/runs/12."
    GOOD = {"conclusion": "success", "head_sha": SHA, "path": ".github/workflows/site-round.yml@next"}

    def why(self, proof, run=None, failures=None):
        return release.unproved(proof, self.STOPPED if failures is None else failures, self.OUT, run or {}, self.SHA)

    def test_another_whole_release_is_not_the_proof_of_a_mend(self):
        self.assertIn("cheapest proof", self.why("Cheapest proof: this run, of the mend to the member."))
        self.assertIn("cheapest proof", self.why("Cheapest proof: this run, of it. Not used because it is."))

    def test_a_passing_run_of_what_failed_on_this_commit_or_a_reason_starts_it(self):
        self.assertEqual(self.why(self.LINK, self.GOOD), "")
        self.assertEqual(self.why("Cheapest proof: a replay. Not used because it replays no member's lines."), "")

    def test_a_run_that_failed_ran_on_another_commit_or_tried_nothing_is_no_proof(self):
        for wrong in ({"conclusion": "failure"}, {"head_sha": "b" * 40}, {"path": ".github/workflows/checks.yml"}):
            with self.subTest(wrong=wrong):
                self.assertNotEqual(self.why(self.LINK, {**self.GOOD, **wrong}), "")

    def test_nothing_more_is_asked_where_no_release_was_stopped_since_the_last_one_out(self):
        first = "Cheapest proof: this run, of the new teaching."
        self.assertEqual(self.why(first, failures=[]), "")
        self.assertEqual(self.why(first, failures=[{"created_at": "2026-12-19T10:00:00Z"}]), "")
        self.assertEqual(self.why(first, failures=[{**self.STOPPED[0], "pull_request": {}}]), "")

    def stopped_at(self, stage, when="2026-12-30T10:00:00Z"):
        return {"created_at": when, "body": f"Text.\n\n<!-- release-failure {stage} {self.SHA} -->"}

    def test_the_checks_own_run_proves_the_mend_only_where_the_checks_stopped_it(self):
        run = {**self.GOOD, "path": ".github/workflows/checks.yml"}
        self.assertEqual(self.why(self.LINK, run, failures=[self.stopped_at("checks")]), "")
        self.assertNotEqual(self.why(self.LINK, run, failures=[self.stopped_at("gate")]), "")
        self.assertNotEqual(self.why(self.LINK, run, failures=[
            self.stopped_at("checks", "2026-12-29T10:00:00Z"), self.stopped_at("gate")]), "")

    def test_the_step_for_a_database_change_is_no_stopped_release(self):
        first = "Cheapest proof: this run, of the new teaching."
        schema = release.failure("schema", self.SHA, "b" * 40, "u")[1]
        self.assertEqual(self.why(first, failures=[{"created_at": "2026-12-30T10:00:00Z", "body": schema}]), "")
        self.assertNotEqual(self.why(first, failures=[self.stopped_at("gate")]), "")

    def test_a_check_whose_name_holds_this_run_still_counts_as_another_check(self):
        self.assertEqual(self.why("Cheapest proof: a replay of this run's ending. Not used because it replays no member."), "")

    def test_the_run_is_read_from_a_link_to_this_repo_alone(self):
        self.assertEqual(release.proof_run(self.LINK, "o/r"), "12")
        self.assertEqual(release.proof_run(self.LINK, "o/other"), "")
        self.assertEqual(release.proof_run("Cheapest proof: this run, of https://github.com/o/r/actions/runs/12.", "o/r"), "")


if __name__ == "__main__":
    unittest.main()
