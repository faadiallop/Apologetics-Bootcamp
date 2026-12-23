"""A run never passes its cap (Dec 23, 2026: a run capped at $1.20 spent $1.2054, since each step checked only
that the cap was not yet reached). Each step reserves its own most cost before it starts. Nothing is sent.

Run: python3 -m unittest discover -s measure -p 'test_*.py'
"""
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

LLM = "---\ntype: llm\nfocus: trace\nweight: 1\n---\n\n"


def spend(cap, runner_usd=0.30, vote_usd=0.05):
    """(what the run cost in all, the ceiling the runner was given), with a stand-in runner and judge."""
    given = {}
    with tempfile.TemporaryDirectory() as root:
        graders = os.path.join(root, run_tests.coverage.EVALS, "t", "graders")
        os.makedirs(graders)
        for name in ("01-a", "02-b"):
            with open(os.path.join(graders, name + ".md"), "w", encoding="utf-8") as f:
                f.write(LLM + f"Statement {name}.")
        with open(os.path.join(os.path.dirname(graders), "prompt.md"), "w", encoding="utf-8") as f:
            f.write("I'm Caleb. Give your next turn.")
        trace = os.path.join(root, "claude-eval-0", "out", "trace.jsonl")
        os.makedirs(os.path.dirname(trace))
        with open(trace, "w", encoding="utf-8") as f:
            f.write(json.dumps({"type": "result", "result": "Back to Hamza."}) + "\n")

        def fake(cmd, cwd=None, check=False, **kw):
            if cmd[:3] == ["claude", "plugin", "eval"]:
                given["ceiling"] = float(cmd[cmd.index("--max-cost-usd") + 1])
                with open(cmd[cmd.index("--json") + 1], "w", encoding="utf-8") as f:
                    json.dump({"costUsd": runner_usd, "cases": [{"arms": {"with": [
                        {"costUsd": runner_usd, "tracePath": trace, "graders": []}]}}]}, f)
                return None
            return mock.Mock(stdout=json.dumps({"result": "PASS", "total_cost_usd": vote_usd}))

        with mock.patch.object(run_tests, "plugin_with_rules", lambda r, dest: dest), \
                mock.patch.object(run_tests.subprocess, "run", fake), contextlib.redirect_stdout(io.StringIO()):
            rows = run_tests.run_claude_code(root, [("t", "sonnet")], cap, "test")
    return sum(r["cost"] for r in rows), given.get("ceiling"), rows


class TheCapHolds(unittest.TestCase):
    def test_the_runner_is_given_the_cap_less_its_dearest_run(self):
        _, ceiling, _ = spend(2.00)
        self.assertAlmostEqual(ceiling, 2.00 - run_tests.COACH_RUN_MOST_USD)

    def test_no_run_starts_without_room_for_the_dearest_run(self):
        total, ceiling, rows = spend(run_tests.COACH_RUN_MOST_USD - 0.01)
        self.assertEqual((total, ceiling, rows[0]["error"]), (0.0, None, "cap reached"))

    def test_a_vote_starts_only_with_room_for_the_dearest_vote(self):
        with mock.patch.object(run_tests, "COACH_RUN_MOST_USD", 0.05):
            total, _, rows = spend(0.38)
        self.assertLessEqual(total, 0.38)
        self.assertIn("the cap was reached", rows[0]["error"])


if __name__ == "__main__":
    unittest.main()
