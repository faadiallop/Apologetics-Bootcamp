"""Blueprint #391, C27: the command that asks the site's coach (measure/ask_tests.py) takes a release's whole run.
The site's turn, the judge and Claude Code's runner are stand-ins: nothing is sent.
Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ask_tests  # noqa: E402
import release  # noqa: E402
import shards  # noqa: E402

SITE_TEST = "opens-for-a-beginner"
APP = release.APP


class TheWholeRun(unittest.TestCase):
    def ask(self, cmd, tests, cap="30", passes=True, baseline=None, site_cost=1.0):
        """(exit code, the saved results, the plans given to Claude Code's runner with their caps)."""
        runner = []

        def put(specs, coach, dry):
            if dry:
                return [{"request": {}, "later": []} for _ in specs]
            return [{"model": "claude-haiku-5-5", "effort": "low", "thinking": True, "helps": False, "requests": [],
                     "first_word_ms": 1, "first_sentence_ms": 2, "cost": site_cost, "heard": "x", "saved": None, "steps": []}]

        def run_claude_code(root, plan, cap, label):
            runner.append((list(plan), cap))
            return [{"test": t, "coach": m, "cost": 2.0, "verdicts": {"01": {"passes": passes, "reason": ""}}}
                    for t, m in plan]

        def judge(root, rev, row, got, cwd, left):
            row["verdicts"]["01"] = {"passes": passes, "reason": ""}
            return 0.0

        with tempfile.TemporaryDirectory() as d:
            out = os.path.join(d, "out.json")
            argv = ["ask_tests.py", cmd, "--engine", "claude-code", "--rev", "HEAD", "--tests", ",".join(tests),
                    "--coaches", "site", "--out", out, "--cap", cap]
            if baseline is not None:
                path = os.path.join(d, "baseline.json")
                with open(path, "w", encoding="utf-8") as f:
                    json.dump({"verdicts": baseline}, f)
                argv += ["--baseline", path]
            with mock.patch.object(sys, "argv", argv), mock.patch.object(ask_tests, "put", put), \
                    mock.patch.object(ask_tests, "judge", judge), redirect_stdout(io.TextIOWrapper(io.BytesIO())), \
                    mock.patch.object(ask_tests.rt, "run_claude_code", run_claude_code), \
                    mock.patch.object(ask_tests.rt, "keep_run", lambda *a: None), \
                    mock.patch.dict(os.environ):
                code = ask_tests.main()
            with open(out, encoding="utf-8") as f:
                return code, json.load(f), runner

    def test_c27_the_apps_tests_are_run_on_sonnet_inside_the_same_cap_under_the_runs_name(self):
        code, data, runner = self.ask("run", [SITE_TEST, *APP], cap="10", site_cost=1.0)
        self.assertEqual(code, 0)
        self.assertEqual(runner, [([(t, "sonnet") for t in APP], 9.0)])
        rows = {r["test"]: r for r in data["results"]}
        self.assertEqual(sorted(rows), sorted([SITE_TEST, *APP]))
        self.assertEqual({r["coach"] for r in rows.values()}, {"site"})
        self.assertEqual((rows[SITE_TEST]["asked"], rows[SITE_TEST]["model"]), ("site", "claude-haiku-5-5"))
        for t in APP:
            self.assertEqual(rows[t]["asked"], "app")
            self.assertNotIn("model", rows[t])
        self.assertEqual(data["cost"], 7.0)
        # Joined, they stay the run's: the join adds no empty row for any of them.
        whole = shards.join([data], [SITE_TEST, *APP], ["site"])
        self.assertEqual(len(whole["results"]), 4)

    def test_c27_a_share_holding_only_the_apps_tests_runs(self):
        code, data, runner = self.ask("run", list(APP))
        self.assertEqual((code, len(data["results"]), len(runner)), (0, 3, 1))

    def test_c27_the_sites_command_has_a_screen_that_asks_again_of_the_same_coach(self):
        tests = [SITE_TEST, APP[0]]
        baseline = {t: {"01": "pass"} for t in tests}
        code, data, runner = self.ask("screen", tests, baseline=baseline)
        self.assertEqual((code, data["kind"], data["regressions"]), (0, "screen", []))
        self.assertEqual({(r["coach"], r["asked"]) for r in data["results"]}, {("site", "site"), ("site", "app")})
        code, data, _ = self.ask("screen", tests, baseline=baseline, passes=False)
        self.assertEqual(code, 1)
        self.assertEqual(sorted(data["regressions"]), sorted([[t, "01"] for t in tests]))


if __name__ == "__main__":
    unittest.main()
