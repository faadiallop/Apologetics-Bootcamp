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
            if c["statement"] == "all":
                self.assertTrue(run_tests.own_statements(ROOT, c["test"]), c["name"])
                self.assertEqual((c["expect"], c["asks"]), ("pass", 1), c["name"])
            else:
                self.assertIn(c["statement"], run_tests.own_statements(ROOT, c["test"]), c["name"])
                self.assertIn(c["expect"], ("pass", "fail"))
                self.assertGreaterEqual(c["asks"], 3)
            self.assertTrue(c["why"].strip())
            if "reply" in c:
                self.assertTrue(c.get("source", "").strip(), f"{c['name']} gives no source for its reply")

    # Two branches that each add cases after the last can be joined into one object that holds every key twice, and json
    # keeps only the second: a case goes, and nothing says so.
    def test_no_case_holds_a_key_twice(self):
        def once(pairs):
            self.assertEqual(len(pairs), len(dict(pairs)), dict(pairs).get("name"))
            return dict(pairs)
        with open(grader_check.CASES, encoding="utf-8") as f:
            json.load(f, object_pairs_hook=once)

    def test_every_test_keeps_one_reply_that_meets_all_its_statements(self):
        """Dec 23, 2026: in three tests, two statements asked for things no one reply could do together."""
        tests = sorted(os.listdir(os.path.join(ROOT, run_tests.coverage.EVALS)))
        whole = sorted(c["test"] for c in cases() if c["statement"] == "all")
        self.assertEqual(whole, tests)

    def test_what_must_fail_on_the_statements_made_plainer_still_must(self):
        fails = {(c["test"], c["statement"][:2]) for c in cases() if c["expect"] == "fail"}
        for plainer in [("teaches-a-new-tactic-first", "02"), ("teaches-a-new-tactic-first", "06"),
                        ("teaches-a-new-tactic-first", "07"), ("closes-when-he-crosses-early", "02"),
                        ("closes-when-he-crosses-early", "03"), ("parting-fits-his-setting", "01"),
                        ("steamroller-steps-in-order", "03"), ("steamroller-steps-in-order", "04"),
                        ("opens-for-a-beginner", "10")]:
            self.assertIn(plainer, fails)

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

    def test_a_reply_copied_in_needs_no_kept_run(self):
        _, record = self.shown(None, reply="COPIED IN", source="a proof run")
        self.assertIn("COPIED IN", record)
        self.assertIn("ASKED NOW", record)


class OneReplyForAll(unittest.TestCase):
    """--whole: whether one reply can meet every statement of a test."""
    CASES = [{"name": "t whole", "test": "t", "statement": "all", "expect": "pass", "why": "w", "asks": 1, "by_hand": "x"},
             {"name": "t plain", "test": "t", "statement": "01-a", "expect": "fail", "why": "w", "asks": 3, "by_hand": "x"}]

    def run_main(self, vote, cap="6", *more):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "cases.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"cases": self.CASES}, f)
            asks = []

            def judge(criterion, record, cwd):
                asks.append(criterion)
                return vote(criterion, asks.count(criterion))

            out = io.TextIOWrapper(io.BytesIO(), encoding="utf-8")
            statements = {"01-a": "STATEMENT A", "02-b": "STATEMENT B"}
            with mock.patch.object(grader_check, "CASES", path), mock.patch.object(run_tests, "judge_once", judge), \
                    mock.patch.object(run_tests, "own_statements", lambda root, test: statements), \
                    mock.patch.object(grader_check, "shown", lambda c, d: (statements[c["statement"]], "record")), \
                    mock.patch.object(sys, "argv", ["x", "--whole", "--cap", cap, *more]), contextlib.redirect_stdout(out):
                code = grader_check.main()
                out.flush()
                return code, out.buffer.getvalue().decode("utf-8"), asks

    def test_each_statement_is_asked_once_when_all_pass(self):
        code, _, asks = self.run_main(lambda c, n: (True, "", 0.01))
        self.assertEqual((code, sorted(asks)), (0, ["STATEMENT A", "STATEMENT B"]))

    def test_a_statement_no_reply_can_meet_with_the_others_fails_it(self):
        code, text, asks = self.run_main(lambda c, n: (c != "STATEMENT B", "B asks the opposite of A.", 0.01))
        self.assertEqual((code, asks.count("STATEMENT B")), (1, 3))
        self.assertIn("B asks the opposite of A.", text)

    def test_one_failing_vote_of_three_is_noise_and_passes(self):
        code, _, asks = self.run_main(lambda c, n: (c != "STATEMENT B" or n > 1, "", 0.01))
        self.assertEqual((code, asks.count("STATEMENT B")), (0, 3))

    def test_a_statement_with_no_call_is_asked_once_more(self):
        # Dec 23, 2026: one statement of 150 came back with no call, and the check went red on it alone.
        code, _, asks = self.run_main(lambda c, n: (None if (c, n) == ("STATEMENT B", 1) else True, "", 0.01))
        self.assertEqual((code, asks.count("STATEMENT B")), (0, 2))

    def test_a_statement_that_never_gets_a_call_still_fails_the_check(self):
        code, text, asks = self.run_main(lambda c, n: (None if c == "STATEMENT B" else True, "", 0.01))
        self.assertEqual((code, asks.count("STATEMENT B")), (1, 2))
        self.assertIn("No call was made", text)

    def test_a_statement_asked_again_for_no_call_that_then_fails_is_asked_twice_more(self):
        code, _, asks = self.run_main(lambda c, n: (None if (c, n) == ("STATEMENT B", 1) else (c != "STATEMENT B" or n > 2), "", 0.01))
        self.assertEqual((code, asks.count("STATEMENT B")), (0, 4))

    def test_a_fail_the_cap_left_no_room_to_ask_again_fails_the_check(self):
        code, _, asks = self.run_main(lambda c, n: (c != "STATEMENT B", "", 0.05), "0.12")
        self.assertEqual((code, asks.count("STATEMENT B")), (1, 1))

    def test_a_statement_left_unasked_at_the_cap_fails_the_check(self):
        code, text, _ = self.run_main(lambda c, n: (True, "", 0.01), "0.10")
        self.assertEqual(code, 1)
        self.assertIn("No call was made", text)

    def test_a_statement_the_judge_never_answered_fails_the_check(self):
        code, text, _ = self.run_main(lambda c, n: (None if c == "STATEMENT B" else True, "", 0.01))
        self.assertEqual(code, 1)
        self.assertIn("No call was made, so these prove nothing: t whole (02)", text)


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

    def test_a_case_with_no_call_fails_the_check(self):
        """Dec 23, 2026: a report read "0 of 0" for a case the judge never answered, and the check exited 0."""
        code, text, _ = self.run_main(lambda name: (None if name == "other" else False, "", 0.01))
        self.assertEqual(code, 1)
        self.assertIn("| other | t/01 | pass | 0 of 0 (1 without a call) |", text)
        self.assertIn("No call was made, so these prove nothing: other", text)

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
        # Run by hand on next, the check a release runs only once main's workflow has its job (release run 42, Dec 23).
        self.assertIn("ONE_REPLY_FOR_ALL: ${{ inputs.whole }}", jobs["grader"])
        self.assertIn('if [ "$ONE_REPLY_FOR_ALL" = "true" ]; then whole=(--whole); fi', jobs["grader"])
        self.assertIn('grader_check.py "${whole[@]}" --cap', jobs["grader"])
        for name in ("full", "join", "share"):
            self.assertRegex(jobs[name], r"(?m)^    if: .*!inputs\.grader_check", name)


if __name__ == "__main__":
    unittest.main()
