"""Tests of the release's decisions (measure/release.py). Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import datetime
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest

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


HELD = {("t", "01"), ("t", "02"), ("t", "03"), ("u", "01")}
BASE = ({("t", "03")}, HELD)   # at the last release, t/03 failed and the rest passed


class Released(unittest.TestCase):
    def test_the_newest_release_main_reached_comes_first(self):
        issues = [
            {"number": 50, "body": record(A, C, MEASURED), "closed_at": "2026-11-28T15:12:12Z"},
            {"number": 56, "body": record(B, C, MEASURED), "closed_at": "2026-11-28T16:06:54Z"},
            {"number": 60, "body": record(C, B, MEASURED), "closed_at": None},  # dropped: main never reached C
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
        out = "2026-11-28T16:06:54Z"  # a Saturday
        self.assertFalse(release.due(out, self.at("2026-11-29T13:41:00")))  # Sunday, the same week
        self.assertTrue(release.due(out, self.at("2026-11-30T13:41:00")))   # Monday

    def test_a_monday_release_holds_the_rest_of_its_week(self):
        out = "2026-11-30T21:00:00Z"
        self.assertFalse(release.due(out, self.at("2026-12-01T13:41:00")))
        self.assertFalse(release.due(out, self.at("2026-12-06T23:59:00")))
        self.assertTrue(release.due(out, self.at("2026-12-07T00:00:00")))

    def test_a_week_whose_release_failed_tries_again_the_next_day(self):
        self.assertTrue(release.due("2026-11-28T16:06:54Z", self.at("2026-12-01T13:41:00")))

    def test_with_no_release_yet_it_is_due(self):
        self.assertTrue(release.due("", self.at("2026-12-01T13:41:00")))


class MeasuredFailing(unittest.TestCase):
    def test_it_reads_the_failing_statements_and_nothing_else(self):
        self.assertEqual(release.measured_failing(record(A, B, MEASURED)), {
            ("lets-a-second-miss-pass", "03-only-recorded-responses"),
            ("refuses-a-false-pass", "07-one-card-that-agrees"),
        })

    def test_a_measure_that_did_not_run_gives_nothing_to_compare_with(self):
        body = record(A, B, release.measure_lines(None)[0])
        self.assertIsNone(release.measured_failing(body))
        self.assertIsNone(release.measured_failing("no measure here"))

    def test_the_last_release_with_a_measure_is_the_baseline(self):
        releases = [{"sha": A, "body": record(A, B, release.measure_lines(None)[0])},
                    {"sha": B, "body": record(B, C, MEASURED)}]
        failing, held = release.baseline(releases, held_at=lambda sha: {sha})
        self.assertEqual(held, {B})
        self.assertEqual(len(failing), 2)


class Gate(unittest.TestCase):
    def test_it_goes_when_nothing_fell_back(self):
        now = results({"t": {"01": "pass", "02": "unsteady", "03": "fail"}, "u": {"01": "pass"}})
        self.assertEqual(release.gate(now, BASE, "success"), ([], []))

    def test_a_statement_that_passed_and_now_fails_stops_it(self):
        now = results({"t": {"01": "fail", "02": "pass", "03": "fail"}})
        reasons, _ = release.gate(now, BASE, "success")
        self.assertEqual(len(reasons), 1)
        self.assertIn("`t/01`", reasons[0])
        self.assertNotIn("`t/03`", reasons[0])

    def test_run_again_clears_what_passes_there_and_keeps_what_fails(self):
        now = results({"t": {"01": "fail", "02": "fail"}})
        confirm = {"results": [{"test": "t"}], "verdicts": {"t": {"01": "pass", "02": "fail"}}}
        reasons, notes = release.gate(now, BASE, "success", confirm)
        self.assertIn("`t/02`", reasons[0])
        self.assertNotIn("`t/01`", reasons[0])
        self.assertIn("`t/01`", notes[0])

    def test_one_failure_of_three_in_the_run_again_clears_it(self):
        now = results({"t": {"01": "fail"}})
        confirm = {"results": [{"test": "t"}], "verdicts": {"t": {"01": "unsteady"}}}
        self.assertEqual(release.gate(now, BASE, "success", confirm)[0], [])

    def test_what_the_run_again_could_not_judge_still_stops_it(self):
        now = results({"t": {"01": "fail"}, "u": {"01": "fail"}})
        unfinished = {"results": [{"test": "t", "error": "cap reached"}], "verdicts": {"t": {"01": "pass"}}}
        self.assertIn("`t/01`", release.gate(now, BASE, "success", unfinished)[0][0])
        missing = {"results": [{"test": "t"}], "verdicts": {"t": {"01": "pass"}}}
        reasons = release.gate(now, BASE, "success", missing)[0]
        self.assertIn("`u/01`", reasons[0])
        self.assertNotIn("`t/01`", reasons[0])

    def test_a_new_statement_that_fails_does_not_stop_it(self):
        now = results({"t": {"04": "fail"}, "v": {"01": "fail"}})
        reasons, notes = release.gate(now, BASE, "success")
        self.assertEqual(reasons, [])
        self.assertIn("`t/04`", notes[0])

    def test_a_failed_site_round_stops_it(self):
        self.assertIn("site round", release.gate(results({}), BASE, "failure")[0][0])

    def test_no_measure_or_an_unfinished_one_stops_it(self):
        self.assertTrue(release.gate(None, BASE, "success")[0])
        self.assertIn("did not finish", release.gate(results({}, errors=["t"]), BASE, "success")[0][0])

    def test_with_no_earlier_measure_the_measure_does_not_decide(self):
        reasons, notes = release.gate(results({"t": {"01": "fail"}}), None, "success")
        self.assertEqual(reasons, [])
        self.assertIn("No earlier release", notes[0])

    def test_the_run_again_reads_the_last_release_as_a_stored_run(self):
        self.assertEqual(release.baseline_verdicts(BASE),
                         {"verdicts": {"t": {"01": "pass", "02": "pass", "03": "fail"}, "u": {"01": "pass"}}})
        self.assertEqual(release.candidates(results({"t": {"01": "fail", "03": "fail"}}), BASE), [("t", "01")])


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
    def test_it_finds_the_statements_as_the_measure_does(self):
        import coverage
        import run_tests
        held = release.statements_at("HEAD")
        first = coverage.tests("HEAD")[0]
        self.assertEqual({s for t, s in held if t == first}, set(run_tests.statements(first, "HEAD")))

    def test_gate_exits_1_to_stop_and_0_to_go(self):
        with tempfile.TemporaryDirectory() as d:
            issues, res = os.path.join(d, "issues.json"), os.path.join(d, "results.json")
            with open(issues, "w", encoding="utf-8") as f:
                json.dump([], f)
            with open(res, "w", encoding="utf-8") as f:
                json.dump(results({"t": {"01": "fail"}}), f)
            cmd = [sys.executable, os.path.join(HERE, "release.py"), "gate", issues, "HEAD", res]
            self.assertEqual(subprocess.run(cmd + ["success"], capture_output=True).returncode, 0)
            stop = subprocess.run(cmd + ["failure"], capture_output=True, encoding="utf-8")
            self.assertEqual(stop.returncode, 1)
            self.assertIn("site round", stop.stdout)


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


if __name__ == "__main__":
    unittest.main()
