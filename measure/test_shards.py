"""The full measure is split over jobs that run side by side, with one cap over all of them, and joined into
the one file a release reads (measure/shards.py; the owner, Dec 21, 2026: it took too long one test after another).

Run: python3 -m unittest discover -s measure -p 'test_*.py'
"""
import contextlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import coverage  # noqa: E402
import release  # noqa: E402
import run_tests  # noqa: E402
import shards  # noqa: E402
from test_measure_engine import evaluate, job, step, workflow  # noqa: E402
from test_run_tests import row, runner_writing  # noqa: E402

TIMES = shards.load(shards.TIMES)["seconds"]
JOBS = 4


def on_disk():
    folder = os.path.join(coverage.ROOT, coverage.EVALS)
    return sorted(d for d in os.listdir(folder) if os.path.exists(os.path.join(folder, d, "case.yaml")))


class TheSplit(unittest.TestCase):
    def test_every_test_is_in_one_share_and_only_one(self):
        for n in (1, 5, 11, 12, 23, 45):
            tests = on_disk()[:n]
            dealt = [t for share in shards.split(tests, JOBS, TIMES) for t in share]
            self.assertEqual(sorted(dealt), tests, n)

    def test_the_shares_are_near_even_in_time(self):
        tests = on_disk()
        mean = sum(TIMES.values()) / len(TIMES)
        loads = [sum(TIMES.get(t, mean) for t in s) for s in shards.split(tests, JOBS, TIMES)]
        self.assertLess(max(loads) - min(loads), 30)

    def test_tests_with_no_time_yet_are_dealt_evenly(self):
        sizes = [len(s) for s in shards.split([f"t{i:02}" for i in range(44)], JOBS, {})]
        self.assertEqual(sizes, [11] * 4)

    def test_a_few_tests_stay_in_one_job_with_the_whole_cap(self):
        tests = ["a", "b", "c", "d", "e", "f"]
        self.assertEqual(shards.split(tests, JOBS, {}), [tests, [], [], []])
        self.assertEqual(shards.share_cap(12, tests, tests), 12.0)

    def test_the_shares_caps_never_pass_the_whole_cap(self):
        tests = on_disk()
        for cap in (220, 30, 7.77):
            caps = [shards.share_cap(cap, s, tests) for s in shards.split(tests, JOBS, TIMES)]
            self.assertLessEqual(round(sum(caps), 2), cap)
            self.assertGreater(sum(caps), cap - 0.05)

    def test_the_times_name_only_tests_there_are(self):
        self.assertEqual(sorted(set(TIMES) - set(on_disk())), [])


class TheJoin(unittest.TestCase):
    def part(self, *rows):
        return {"rev": "r", "rules": "u", "kind": "full run", "results": list(rows), "verdicts": {}, "cost": 0}

    def test_the_parts_become_one_run(self):
        whole = shards.join([self.part(row("b", {"01": False})), self.part(row("a", {"01": True}))], ["a", "b"], ["sonnet"])
        self.assertEqual([r["test"] for r in whole["results"]], ["a", "b"])
        self.assertEqual(whole["verdicts"], {"a": {"01": "pass"}, "b": {"01": "fail"}})
        self.assertEqual((whole["cost"], whole["rev"], whole["rules"], whole["kind"]), (4.0, "r", "u", "full run"))

    def test_a_test_whose_job_left_nothing_stops_the_release(self):
        whole = shards.join([self.part(row("a", {"01": True})), None], ["a", "b"], ["sonnet"])
        reasons, _ = release.gate(whole, "success")
        self.assertEqual(len(reasons), 1, reasons)
        self.assertIn("`b` (sonnet): not run", reasons[0])
        self.assertEqual(release.gate(shards.join([self.part(row("a", {"01": True}))], ["a"], ["sonnet"]), "success")[0], [])

    def test_with_two_runs_of_a_test_one_missing_is_kept_as_missing(self):
        whole = shards.join([self.part(row("a", {"01": True}))], ["a"], ["sonnet", "sonnet"])
        self.assertEqual(len(whole["results"]), 2)
        self.assertEqual(whole["verdicts"], {"a": {"01": "incomplete"}})

    def test_no_part_at_all_leaves_no_results(self):
        """As when the measure holds no token: the release then stops, since the measure left no results."""
        self.assertIsNone(shards.join([], ["a"], ["sonnet"]))


class TheTimes(unittest.TestCase):
    def test_a_run_records_how_long_each_test_took(self):
        one = {"costUsd": 1.0, "graders": [{"name": "01", "passed": True}]}
        clock = iter([100.0, 130.0, 130.0, 142.0])
        with mock.patch.object(run_tests, "plugin_with_rules", lambda root, dest: dest), \
                mock.patch.object(run_tests.subprocess, "run", runner_writing([one], 1.0)), \
                mock.patch.object(run_tests.time, "monotonic", lambda: next(clock)), \
                contextlib.redirect_stdout(io.StringIO()):
            results = run_tests.run_claude_code(".", [("t", "sonnet"), ("u", "sonnet")], 9.0, "test")
        self.assertEqual([r["seconds"] for r in results], [30, 12])
        self.assertEqual(shards.seconds({"results": results}), {"t": 30, "u": 12})

    def test_a_run_that_did_not_finish_gives_no_time(self):
        self.assertEqual(shards.seconds({"results": [{**row("t", error="no result"), "seconds": 2}]}), {})


class TheWorkflow(unittest.TestCase):
    """The steps of measure.yml that take a part and join the parts, run as GitHub would run them."""

    def run_step(self, job_name, name, cwd, event, inputs, part=None):
        env, script = step(job(workflow(), job_name), name)
        env = {k: str(part) if v == "${{ matrix.part }}" else evaluate(v, event, inputs) for k, v in env.items()}
        env["REV"] = "HEAD"
        out = os.path.join(cwd, "output")
        with open(out, "w", encoding="utf-8"):
            pass
        subprocess.run([shutil.which("bash"), "-e", "-c", script], cwd=cwd, check=True, capture_output=True,
                       env={**os.environ, **env, "GITHUB_OUTPUT": out, "GITHUB_STEP_SUMMARY": os.path.join(cwd, "page")})
        with open(out, encoding="utf-8") as f:
            return dict(line.strip().split("=", 1) for line in f)

    def shares(self, inputs):
        with tempfile.TemporaryDirectory() as d:
            os.symlink(HERE, os.path.join(d, "measure"))
            env = {"GIT_DIR": coverage.git("rev-parse", "--absolute-git-dir").strip()}
            with mock.patch.dict(os.environ, env):
                got = [self.run_step("full", "Take this job's part of the tests", d, "workflow_dispatch", inputs, p)
                       for p in range(1, JOBS + 1)]
        return [(g["tests"].split(",") if g.get("tests") else [], float(g.get("cap") or 0)) for g in got]

    def test_a_releases_jobs_run_every_test_once_within_one_cap(self):
        got = self.shares({"ref": "HEAD", "cap": "220", "coaches": "sonnet", "tests": "all", "confirm": ""})
        self.assertEqual(sorted(t for tests, _ in got for t in tests), on_disk())
        self.assertTrue(all(tests for tests, _ in got))
        self.assertLessEqual(round(sum(cap for _, cap in got), 2), 220)

    def test_the_api_way_by_hand_stays_one_batch(self):
        got = self.shares({"cap": "15", "coaches": "sonnet", "tests": "", "engine": "api"})
        self.assertEqual((sorted(got[0][0]), got[0][1], [t for t, _ in got[1:]]), (on_disk(), 15.0, [[], [], []]))

    def test_the_run_uses_its_own_part_and_no_more(self):
        full = "\n".join(job(workflow(), "full"))
        env, _ = step(job(workflow(), "full"), "Full run")
        self.assertEqual((env["TESTS"], env["CAP"]), ("${{ steps.part.outputs.tests }}", "${{ steps.part.outputs.cap }}"))
        self.assertIn(f"part: {list(range(1, JOBS + 1))}", full)
        self.assertIn("fail-fast: false", full)

    def test_the_join_leaves_the_files_the_release_and_the_share_job_read(self):
        with tempfile.TemporaryDirectory() as d:
            os.symlink(HERE, os.path.join(d, "measure"))
            for n, test in ((1, "a"), (2, "b")):
                os.makedirs(os.path.join(d, "parts", f"measure-part-{n}", "runs", f"full-run-{test}-sonnet"))
                with open(os.path.join(d, "parts", f"measure-part-{n}", "runs", f"full-run-{test}-sonnet", "judged.json"), "w") as f:
                    f.write("[]")
                shards.save(os.path.join(d, "parts", f"measure-part-{n}", "results.json"),
                            {"rev": "0" * 40, "rules": "1" * 40, "kind": "full run", "results": [row(test, {"01": True})]})
            self.run_step("join", "Join the parts", d, "workflow_dispatch", {"tests": "a,b,c", "coaches": "sonnet"})
            with open(os.path.join(d, "results.json"), encoding="utf-8") as f:
                whole = json.load(f)
            self.assertEqual([(r["test"], bool(r.get("error"))) for r in whole["results"]],
                             [("a", False), ("b", False), ("c", True)])
            self.assertEqual(sorted(os.listdir(os.path.join(d, "runs"))), ["full-run-a-sonnet", "full-run-b-sonnet"])
        joined = "\n".join(job(workflow(), "join"))
        for name in ("measure-results", "measure-runs"):
            self.assertRegex(joined, rf"(?m)^          name: {name}$")
        self.assertNotIn("secrets.", joined)


if __name__ == "__main__":
    unittest.main()
