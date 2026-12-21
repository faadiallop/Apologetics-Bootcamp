"""Tests for run_tests.py: a run the runner did not do is kept as missing, and no verdict stands on
fewer runs than its test was given."""
import contextlib
import io
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import run_tests  # noqa: E402


def row(test, passes=None, error=None, coach="sonnet", cost=2.0):
    verdicts = {} if passes is None else {s: {"passes": p, "reason": ""} for s, p in passes.items()}
    out = {"test": test, "coach": coach, "verdicts": verdicts, "cost": cost}
    if error:
        out["error"] = error
    return out


def runner_writing(arms, cost):
    """A stand-in for `claude plugin eval` that writes a result with these runs in it."""
    def fake(cmd, cwd=None, check=False):
        out = cmd[cmd.index("--json") + 1]
        with open(out, "w", encoding="utf-8") as f:
            json.dump({"costUsd": cost, "cases": [{"arms": {"with": arms}}]}, f)
    return fake


class Verdicts(unittest.TestCase):
    def test_two_runs_decide_as_before(self):
        got = run_tests.verdicts([row("t", {"01": True, "02": False, "03": False}),
                                  row("t", {"01": True, "02": True, "03": False})])
        self.assertEqual(got, {"t": {"01": "pass", "02": "unsteady", "03": "fail"}})

    def test_a_screen_of_one_run_still_decides(self):
        self.assertEqual(run_tests.verdicts([row("t", {"01": False})]), {"t": {"01": "fail"}})

    def test_one_run_of_two_is_incomplete(self):
        got = run_tests.verdicts([row("t", {"01": False, "02": True}), row("t", error="not run")])
        self.assertEqual(got, {"t": {"01": "incomplete", "02": "incomplete"}})

    def test_a_statement_left_ungraded_in_one_run_is_incomplete(self):
        got = run_tests.verdicts([row("t", {"01": True, "02": True}), row("t", {"01": True})])
        self.assertEqual(got, {"t": {"01": "pass", "02": "incomplete"}})


class Coaches(unittest.TestCase):
    def test_a_coach_runs_at_the_sites_effort_unless_it_names_one(self):
        self.assertEqual(run_tests.coach_spec("sonnet"), ("sonnet", run_tests.COACH_EFFORT))
        self.assertEqual(run_tests.coach_spec("haiku:medium"), ("haiku", "medium"))

    def test_sonnet_can_run_with_up_front_thinking_off(self):
        self.assertEqual(run_tests.coach_parts("sonnet:between_tools"), ("sonnet", run_tests.COACH_EFFORT, "between_tools"))
        self.assertEqual(run_tests.coach_parts("sonnet:low:between_tools"), ("sonnet", "low", "between_tools"))
        params = run_tests.coach_request("c", "opens-for-a-beginner", "HEAD", "sonnet:between_tools")["params"]
        self.assertEqual(params["thinking"], {"type": "between_tools"})
        self.assertNotIn("thinking", run_tests.coach_request("c", "opens-for-a-beginner", "HEAD", "sonnet")["params"])

    def test_an_unknown_coach_or_effort_stops_the_run(self):
        for bad in ("gpt", "haiku:hard", "haiku:between_tools", "sonnet:max:between_tools", "sonnet:low:low"):
            with self.assertRaises(SystemExit):
                run_tests.coach_spec(bad)

    def test_every_coach_has_a_price(self):
        for model in run_tests.MODELS.values():
            self.assertIn(model, run_tests.PRICES)


class MissingRuns(unittest.TestCase):
    def run_plan(self, plan, cap, arms, cost):
        with mock.patch.object(run_tests, "plugin_with_rules", lambda root, dest: dest), \
                mock.patch.object(run_tests.subprocess, "run", runner_writing(arms, cost)), \
                contextlib.redirect_stdout(io.StringIO()):
            return run_tests.run_claude_code(".", plan, cap, "test")

    def test_a_run_the_runner_stopped_is_kept_as_not_run(self):
        one = {"costUsd": 7.88, "graders": [{"name": "01", "passed": False}]}
        results = self.run_plan([("t", "sonnet"), ("t", "sonnet")], 7.66, [one], 7.88)
        self.assertEqual(len(results), 2)
        self.assertEqual(results[1]["error"], "not run: the runner returned 1 of 2 runs")
        self.assertEqual(run_tests.verdicts(results), {"t": {"01": "incomplete"}})

    def test_every_run_after_the_cap_is_kept(self):
        one = {"costUsd": 7.88, "graders": [{"name": "01", "passed": True}]}
        plan = [("t", "sonnet"), ("u", "sonnet"), ("u", "sonnet")]
        results = self.run_plan(plan, 7.66, [one], 7.88)
        self.assertEqual([(r["test"], r.get("error")) for r in results],
                         [("t", None), ("u", "cap reached"), ("u", "cap reached")])


class EveryTurn(unittest.TestCase):
    def test_every_test_is_graded_on_the_every_turn_statements_after_its_own(self):
        own = run_tests.statements("opens-for-a-beginner", "HEAD")
        names = list(own)
        shared = [n for n in names if n.startswith("every-turn-")]
        self.assertEqual(shared, ["every-turn-01-no-labels-or-directions", "every-turn-02-no-instructions-read-out",
                                  "every-turn-03-lines-fit-the-scene"])
        self.assertEqual(names[-len(shared):], shared)
        self.assertNotIn("---", own["every-turn-01-no-labels-or-directions"])

    def test_they_are_kept_apart_from_each_tests_own_folder(self):
        for test in ("opens-for-a-beginner", "pauses-on-a-drilled-miss"):
            graders = os.path.join(run_tests.coverage.ROOT, run_tests.coverage.EVALS, test, "graders")
            self.assertFalse([f for f in os.listdir(graders) if f.startswith("every-turn")])


class DryRun(unittest.TestCase):
    def estimate(self, plan, cap, rows):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "results.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"results": rows}, f)
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                run_tests.estimate_claude_code(plan, cap, run_tests.recorded_costs(path), "full run")
            return out.getvalue()

    def test_it_estimates_from_recorded_costs(self):
        rows = [row("t", cost=2.0), row("t", cost=3.0), row("u", cost=5.0), row("u", error="cap reached", cost=0.0)]
        plan = [("t", "sonnet"), ("t", "sonnet"), ("u", "sonnet"), ("u", "sonnet")]
        out = self.estimate(plan, 8.0, rows)
        self.assertIn("about $15.00 (the cap is $8.00)", out)
        self.assertIn("past the cap, so not all their runs would be done: u", out)

    def test_a_test_with_no_recorded_cost_counts_at_the_most(self):
        out = self.estimate([("t", "opus"), ("v", "sonnet")], 100.0, [row("t", coach="sonnet", cost=2.5)])
        self.assertIn(f"about ${2.5 + run_tests.CLAUDE_CODE_RUN_ESTIMATE_USD:.2f}", out)
        self.assertIn("1 of them have no recorded cost", out)



class SonnetGrades(unittest.TestCase):
    """Ticket #271: Sonnet grades every conversation test's statements, through either engine."""

    def test_c1_claude_codes_runner_is_asked_for_sonnet_as_the_judge(self):
        seen = []

        def fake(cmd, cwd=None, check=False):
            seen.append(cmd)
            runner_writing([{"costUsd": 1.0, "graders": [{"name": "01", "passed": True}]}], 1.0)(cmd)

        with mock.patch.object(run_tests, "plugin_with_rules", lambda root, dest: dest), \
                mock.patch.object(run_tests.subprocess, "run", fake), \
                contextlib.redirect_stdout(io.StringIO()):
            run_tests.run_claude_code(".", [("t", "sonnet"), ("u", "opus")], 100.0, "test")
        self.assertEqual(len(seen), 2)
        for cmd in seen:
            self.assertEqual(cmd[cmd.index("--judge-model") + 1], run_tests.MODELS["sonnet"])

    def test_c2_every_grading_request_names_sonnet(self):
        params = run_tests.grader_request("g", "opens-for-a-beginner", "HEAD", "An answer.", None)["params"]
        self.assertEqual(params["model"], "claude-sonnet-5-5")

    def test_c2_the_dry_run_prices_grading_at_sonnets_rates(self):
        # Sonnet 5.5 through the Batch API: $2.50 a million tokens written to the cache, $10 a million out,
        # at half price. Opus's rates are twice these.
        plan = [("opens-for-a-beginner", "sonnet")]
        reply = "x" * int(run_tests.COACH_MAX_TOKENS * run_tests.ESTIMATE_CHARS_PER_TOKEN_LOW)
        grading = run_tests.grader_request("g", "opens-for-a-beginner", "HEAD", reply, None)
        tokens_in = run_tests.request_chars(grading) / run_tests.ESTIMATE_CHARS_PER_TOKEN_LOW
        grade_most = 0.5 * (tokens_in * 2.5 + grading["params"]["max_tokens"] * 10.0) / 1e6
        coach_most = run_tests.most_cost([run_tests.coach_request("c0", t, "HEAD", m) for t, m in plan])
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertIsNone(run_tests.run("HEAD", plan, 100.0, True, "full run"))
        self.assertIn(f"at most ${coach_most + grade_most:.2f} (the cap is $100.00)", out.getvalue())


if __name__ == "__main__":
    unittest.main()
