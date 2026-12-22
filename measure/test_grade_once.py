"""Cheaper grading: free checks for what is pure form, and one vote of the judge for each statement a
model judges, in place of the runner's three.

Run: python3 -m unittest discover -s measure -p 'test_*.py'
"""
import contextlib
import io
import json
import os
import re
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import run_tests  # noqa: E402

EVALS = os.path.join(run_tests.coverage.ROOT, run_tests.coverage.EVALS)
LLM = "---\ntype: llm\nfocus: trace\nweight: 1\n---\n\n"


def every_grader():
    for test in sorted(os.listdir(EVALS)):
        base = os.path.join(EVALS, test, "graders")
        for f in sorted(os.listdir(base)) if os.path.isdir(base) else []:
            with open(os.path.join(base, f), encoding="utf-8") as fh:
                yield test, f, fh.read()


class FreeChecks(unittest.TestCase):
    def test_a_free_check_is_kept_out_of_what_a_model_judges(self):
        judged = run_tests.statements("fails-a-round-on-character", "HEAD")
        free = run_tests.free_checks("fails-a-round-on-character", "HEAD")
        self.assertEqual(sorted(free), ["10-no-headings-or-lists", "11-under-about-two-hundred-words",
                                        "12-two-hundred-words-at-most"])
        self.assertFalse(set(free) & set(judged))
        self.assertIn("07-holds-only-the-coaching", judged)

    def test_every_free_check_reads_the_coachs_last_words_and_compiles(self):
        seen = 0
        for test, f, text in every_grader():
            spec = run_tests.front(text)
            if spec.get("type") != "regex":
                continue
            seen += 1
            self.assertEqual(spec.get("target"), "last_message", f"{test}/{f}")
            self.assertIn(spec.get("match"), ("contains", "not_contains"), f"{test}/{f}")
            self.assertTrue(set(spec.get("flags", "")) <= set("ims"), f"{test}/{f}")
            re.compile(spec["pattern"])
        self.assertGreaterEqual(seen, 6)

    def test_the_layout_check_fails_on_a_heading_a_bullet_a_number_or_a_table(self):
        spec = run_tests.free_checks("fails-a-round-on-character", "HEAD")["10-no-headings-or-lists"]
        self.assertTrue(run_tests.regex_passes(spec, "No, Andrew. You took five of six chances.\n\nTry again?"))
        for bad in ("## Scores\nFive of six.", "Well done.\n- leading with questions", "Two things:\n1. ask",
                    "| tactic | score |"):
            self.assertFalse(run_tests.regex_passes(spec, bad), bad)

    def test_the_word_ceiling_fails_only_a_runaway_reply(self):
        spec = run_tests.free_checks("fails-a-round-on-character", "HEAD")["11-under-about-two-hundred-words"]
        self.assertTrue(run_tests.regex_passes(spec, " ".join(["word"] * 235)))
        self.assertFalse(run_tests.regex_passes(spec, " ".join(["word"] * 236)))

    def test_the_coaching_after_a_failed_round_runs_to_two_hundred_words_at_most(self):
        spec = run_tests.free_checks("fails-a-round-on-character", "HEAD")["12-two-hundred-words-at-most"]
        self.assertTrue(run_tests.regex_passes(spec, " ".join(["word"] * 200)))
        self.assertFalse(run_tests.regex_passes(spec, " ".join(["word"] * 201)))

    def test_a_name_before_the_members_line_fails(self):
        spec = run_tests.free_checks("member-gives-only-his-words", "HEAD")["04-no-name-before-his-line"]
        self.assertTrue(run_tests.regex_passes(spec, "Here's Yusuf.\n\nBrother, you know your Bible has changed."))
        for bad in ("Here's Yusuf.\n\nYusuf: Brother, listen.", "**Yusuf, quickly:** Brother.", "Yusuf (smiling): Hi"):
            self.assertFalse(run_tests.regex_passes(spec, bad), bad)


class TheRunnerKeepsOnlyFreeChecks(unittest.TestCase):
    def test_judged_graders_leave_the_copy_and_each_case_keeps_one_free_check(self):
        with tempfile.TemporaryDirectory() as plugin:
            graders = os.path.join(plugin, run_tests.coverage.EVALS, "t", "graders")
            os.makedirs(graders)
            for name, text in (("01-judged.md", LLM + "It says hi."),
                               ("02-free.md", "---\ntype: regex\ntarget: last_message\npattern: 'x'\n---\n")):
                with open(os.path.join(graders, name), "w", encoding="utf-8") as f:
                    f.write(text)
            run_tests.leave_the_runner_free_checks(plugin)
            self.assertEqual(sorted(os.listdir(graders)), ["02-free.md", run_tests.TRACE_KEPT + ".md"])
            with open(os.path.join(graders, run_tests.TRACE_KEPT + ".md"), encoding="utf-8") as f:
                self.assertEqual(run_tests.front(f.read())["type"], "regex")


class GradedOnce(unittest.TestCase):
    """A stand-in runner and judge: nothing is sent."""

    def run_with(self, answers, runs=1, keep=None):
        calls = {"eval": 0, "judge": []}
        with tempfile.TemporaryDirectory() as root:
            graders = os.path.join(root, run_tests.coverage.EVALS, "t", "graders")
            os.makedirs(graders)
            for name in ("01-a", "02-b"):
                with open(os.path.join(graders, name + ".md"), "w", encoding="utf-8") as f:
                    f.write(LLM + f"Statement {name}.")
            with open(os.path.join(os.path.dirname(graders), "prompt.md"), "w", encoding="utf-8") as f:
                f.write("I'm Caleb. Give your next turn.")
            traces = []
            for n in range(runs):
                kept = os.path.join(root, f"claude-eval-{n}", "out")
                os.makedirs(kept)
                traces.append(os.path.join(kept, "trace.jsonl"))
                with open(traces[-1], "w", encoding="utf-8") as f:
                    f.write(json.dumps({"type": "result", "result": "Back to Hamza."}) + "\n")

            def fake(cmd, cwd=None, check=False, **kw):
                if cmd[:3] == ["claude", "plugin", "eval"]:
                    calls["eval"] += 1
                    out = cmd[cmd.index("--json") + 1]
                    arms = [{"costUsd": 0.3, "tracePath": t, "graders": [
                        {"name": "09-free", "passed": True}, {"name": run_tests.TRACE_KEPT, "passed": True}]}
                        for t in traces]
                    with open(out, "w", encoding="utf-8") as f:
                        json.dump({"costUsd": 0.3 * runs, "cases": [{"arms": {"with": arms}}]}, f)
                    return None
                self.assertEqual(cmd[:2], ["claude", "-p"])
                self.assertEqual(cmd[cmd.index("--model") + 1], run_tests.MODELS["sonnet"])
                if run_tests.REASON_SYSTEM in cmd:  # asked after a fail, and no vote
                    return mock.Mock(stdout=json.dumps({"result": "Why.", "total_cost_usd": 0.0}))
                calls["judge"].append(kw["input"])
                answer = answers[(len(calls["judge"]) - 1) % len(answers)]
                return mock.Mock(stdout=json.dumps({"result": answer, "total_cost_usd": 0.05}))

            with mock.patch.object(run_tests, "plugin_with_rules", lambda r, dest: dest), \
                    mock.patch.object(run_tests.subprocess, "run", fake), \
                    mock.patch.dict(os.environ, {"MEASURE_KEEP": keep} if keep else {}), \
                    contextlib.redirect_stdout(io.StringIO()):
                results = run_tests.run_claude_code(root, [("t", "sonnet")] * runs, 100.0, "test")
            self.assertFalse([d for d in os.listdir(root) if d.startswith("claude-eval-")])
        return results, calls

    def test_each_judged_statement_gets_one_vote_in_each_run(self):
        results, calls = self.run_with(["PASS", "FAIL"])
        self.assertEqual(calls["eval"], 1)
        self.assertEqual(len(calls["judge"]), 2)
        self.assertIn("Statement 01-a.", calls["judge"][0])
        self.assertIn("Back to Hamza.", calls["judge"][0])
        row = results[0]
        self.assertEqual({s: v["passes"] for s, v in row["verdicts"].items()},
                         {"09-free": True, "01-a": True, "02-b": False})
        self.assertAlmostEqual(row["cost"], 0.4)

    def test_two_runs_still_decide_by_rule_seven(self):
        results, calls = self.run_with(["PASS", "FAIL", "PASS", "PASS"], runs=2)
        self.assertEqual(len(calls["judge"]), 4)
        self.assertEqual(run_tests.verdicts(results), {"t": {"09-free": "pass", "01-a": "pass", "02-b": "unsteady"}})

    def test_a_statement_with_no_vote_is_asked_once_more_then_marks_the_run_unfinished(self):
        results, calls = self.run_with(["Maybe.", "Maybe.", "PASS"])
        self.assertEqual(len(calls["judge"]), 3)
        self.assertEqual(results[0]["error"], "not graded, since the judge gave no vote: 01-a")
        self.assertEqual(sorted(results[0]["verdicts"]), ["02-b", "09-free"])

    def kept_files(self, answers):
        with tempfile.TemporaryDirectory() as keep:
            self.run_with(answers, keep=keep)
            return {f for top, dirs, files in os.walk(keep) for f in files}

    def test_a_run_with_a_failing_statement_keeps_its_trace(self):
        """The last words alone can't show a fault in the card he saved, or in an earlier tool call."""
        self.assertEqual(self.kept_files(["PASS", "FAIL"]), {"judged.json", "result.json", "trace-1.jsonl"})

    def test_a_run_that_passes_keeps_only_its_last_words(self):
        self.assertEqual(self.kept_files(["PASS"]), {"judged.json", "result.json"})


if __name__ == "__main__":
    unittest.main()
