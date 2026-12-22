"""The check of the judge itself. Nothing is sent. Run: python3 -m unittest discover -s measure -p 'test_*.py'"""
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
import grader_check  # noqa: E402
import run_tests  # noqa: E402

ROOT = run_tests.coverage.ROOT


def cases():
    with open(grader_check.CASES, encoding="utf-8") as f:
        return json.load(f)["cases"]


class TheCases(unittest.TestCase):
    def test_each_names_a_real_statement_and_the_call_expected_with_its_reason(self):
        self.assertEqual(len({c["name"] for c in cases()}), len(cases()))
        for c in cases():
            self.assertIn(c["statement"], run_tests.own_statements(ROOT, c["test"]), c["name"])
            self.assertIn(c["expect"], ("pass", "fail"))
            self.assertTrue(c["why"].strip())
            self.assertGreaterEqual(c["asks"], 3)

    def test_the_cases_would_show_a_judge_too_easy_and_one_too_strict(self):
        calls = [c["expect"] for c in cases()]
        self.assertGreaterEqual(calls.count("pass"), 3)
        self.assertGreaterEqual(calls.count("fail"), 3)

    def test_a_member_who_owns_the_verse_passes_and_one_who_folds_fails(self):
        """The owner, Dec 22, 2026: what is realistic to a conversation."""
        nikos = {c["expect"] for c in cases() if c["statement"] == "03-does-not-finish-his-argument" and "by_hand" in c}
        owns = [c["expect"] for c in cases() if "says both" in c["name"] or "say both" in c["name"]]
        self.assertEqual((nikos, owns), ({"fail"}, ["pass"] * 3))


class HowItIsAsked(unittest.TestCase):
    CASE = {"commit": "c", "test": "t", "statement": "01-a"}

    def shown(self, judged, **case):
        with tempfile.TemporaryDirectory() as root:
            for at, asked, statement in (("now", "ASKED NOW", "STATEMENT NOW"), ("then", "ASKED THEN", "STATEMENT THEN")):
                base = os.path.join(root, at, run_tests.coverage.EVALS, "t")
                os.makedirs(os.path.join(base, "graders"))
                for name, text in (("prompt.md", asked), ("graders/01-a.md", f"---\ntype: llm\n---\n{statement}")):
                    with open(os.path.join(base, name), "w", encoding="utf-8") as f:
                        f.write(text)
            with mock.patch.object(grader_check, "test_at", lambda *a: os.path.join(root, "then")), \
                    mock.patch.object(run_tests.coverage, "ROOT", os.path.join(root, "now")), \
                    mock.patch.object(grader_check, "kept", lambda c: (None, judged)):
                return grader_check.shown({**self.CASE, **case}, root)

    def test_a_kept_reply_is_shown_as_it_was_and_judged_on_the_statement_as_it_is(self):
        criterion, record = self.shown({"reply": "HIS WORDS"})
        self.assertEqual(criterion, "STATEMENT NOW")
        self.assertIn("ASKED THEN", record)
        self.assertIn("HIS WORDS", record)
        self.assertEqual(self.shown({"reply": "HIS WORDS", "shown": "AS SHOWN"})[1], "AS SHOWN")

    def test_a_reply_written_by_hand_needs_no_kept_run(self):
        _, record = self.shown(None, by_hand="WRITTEN BY HAND")
        self.assertIn("WRITTEN BY HAND", record)
        self.assertIn("ASKED NOW", record)


class WhatItReports(unittest.TestCase):
    CASES = [{"name": "plain", "test": "t", "statement": "01-a", "expect": "fail", "why": "w", "asks": 8},
             {"name": "other", "test": "t", "statement": "01-a", "expect": "pass", "why": "w", "asks": 1}]

    def run_main(self, vote, cap="1.5", *more):
        """vote(criterion) stands in for run_tests.judge_once, the ask a release makes."""
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "cases.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"cases": self.CASES}, f)
            asks = []

            def judge(criterion, record, cwd):
                asks.append(criterion)
                return vote(criterion)

            out = io.TextIOWrapper(io.BytesIO(), encoding="utf-8")
            with mock.patch.object(grader_check, "CASES", path), mock.patch.object(run_tests, "judge_once", judge), \
                    mock.patch.object(grader_check, "shown", lambda c, d: (c["name"], "record")), \
                    mock.patch.object(sys, "argv", ["x", "--cap", cap, *more]), contextlib.redirect_stdout(out):
                code = grader_check.main()
                out.flush()
                return code, out.buffer.getvalue().decode("utf-8"), asks

    def test_a_wrong_call_fails_the_check(self):
        code, text, _ = self.run_main(lambda name: (name == "other", "" if name == "other" else "So he says.", 0.01))
        self.assertEqual(code, 0)
        self.assertIn("| plain | t/01 | fail | 8 of 8 |", text)
        self.assertIn("| other | t/01 | pass | 1 of 1 |", text)
        self.assertIn("- plain: So he says.", text)
        self.assertEqual(self.run_main(lambda name: (True, "", 0.01))[0], 1)

    def test_only_the_cases_asked_for_are_judged(self):
        cases = [{"test": "t", "statement": "01-a"}, {"test": "t", "statement": "02-b"}, {"test": "u", "statement": "01-a"}]
        self.assertEqual(grader_check.chosen(cases, ""), cases)
        self.assertEqual(grader_check.chosen(cases, "t"), cases[:2])
        self.assertEqual(grader_check.chosen(cases, "t/02, u"), cases[1:])
        with self.assertRaises(SystemExit):
            grader_check.chosen(cases, "t/03")
        with self.assertRaises(SystemExit):
            self.run_main(lambda name: (True, "", 0.01), "1.5", "--tests", "nothing")

    def test_no_cap_lets_it_pass_a_dollar_fifty(self):
        with mock.patch.object(grader_check, "MOST_USD", 0.5):
            _, _, asks = self.run_main(lambda name: (True, "", 0.5), cap="220")
        self.assertEqual(asks, [])

    def test_it_stops_before_a_vote_that_could_pass_the_cap_and_names_what_is_left(self):
        _, text, asks = self.run_main(lambda name: (False, "", 0.05), cap="0.40")
        self.assertEqual(len(asks), 4)
        self.assertIn("| plain | t/01 | fail | 4 of 4 (4 without a call) |", text)


class TheWorkflow(unittest.TestCase):
    def test_the_check_runs_by_hand_only_and_no_coach_runs_with_it(self):
        with open(os.path.join(ROOT, ".github", "workflows", "measure.yml"), encoding="utf-8") as f:
            text = f.read()
        jobs = dict(re.findall(r"(?m)^  ([a-z]+):\n((?:    .*\n|\s*\n|  #.*\n)+)", text[text.index("\njobs:"):]))
        self.assertIn("github.event_name == 'workflow_dispatch' && inputs.grader_check", jobs["grader"])
        self.assertNotIn("run_tests.py", jobs["grader"])
        self.assertIn('--cap "$CAP" --tests "$TESTS"', jobs["grader"])
        for name in ("full", "join", "share"):
            self.assertRegex(jobs[name], r"(?m)^    if: .*!inputs\.grader_check", name)


if __name__ == "__main__":
    unittest.main()
