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
            self.assertGreaterEqual(c["votes"]["new"], 3)

    def test_plain_cases_would_show_a_judge_too_easy_and_one_too_strict(self):
        plain = [c["expect"] for c in cases() if not c.get("for_the_owner")]
        self.assertGreaterEqual(plain.count("pass"), 3)
        self.assertGreaterEqual(plain.count("fail"), 3)


class HowItIsAsked(unittest.TestCase):
    CASE = {"commit": "c", "test": "t", "statement": "01-a", "expect": "fail", "votes": {"new": 1}, "name": "n"}

    def prompts(self, trace, judged):
        with tempfile.TemporaryDirectory() as root:
            base = os.path.join(root, run_tests.coverage.EVALS, "t")
            os.makedirs(os.path.join(base, "graders"))
            for name, text in (("prompt.md", "WHAT HE ASKED"), ("graders/01-a.md", "---\ntype: llm\n---\nTHE STATEMENT")):
                with open(os.path.join(base, name), "w", encoding="utf-8") as f:
                    f.write(text)
            with mock.patch.object(grader_check, "test_at", lambda *a: root), \
                    mock.patch.object(grader_check, "kept", lambda c: (trace, judged)):
                return grader_check.prompts(self.CASE, root)

    def test_the_new_way_is_exactly_what_a_release_sends(self):
        asked = self.prompts(None, {"reply": "HIS WORDS"})
        record = asked["new"][0].split("THE STATEMENT\n\n")[1].split("\n\n# Your answer")[0]
        sent = []
        with mock.patch.object(run_tests, "ask_judge", lambda *a: sent.append(a)):
            run_tests.judge_once("THE STATEMENT", record, "/")
        self.assertEqual(asked["new"], sent[0][:2])
        self.assertIn("WHAT HE ASKED", record)
        self.assertIn("HIS WORDS", record)

    def test_the_two_steps_differ_in_one_thing_each(self):
        trace = json.dumps({"type": "x", "pad": "MIDDLE " * 20_000}) + "\n" + grader_check.from_reply("HIS WORDS")
        asked = self.prompts(trace, {"reply": "HIS WORDS"})
        self.assertEqual(asked["record"][1], asked["old"][1])
        self.assertIn("WHAT HE ASKED", asked["record"][0])
        self.assertNotIn("WHAT HE ASKED", asked["old"][0])
        self.assertIn("chars elided", asked["old"][0])

    def test_a_run_without_its_raw_record_is_not_asked_the_old_way(self):
        self.assertNotIn("old", self.prompts(None, {"reply": "HIS WORDS"}))


class WhatItReports(unittest.TestCase):
    CASES = [{"name": "plain", "test": "t", "statement": "01-a", "expect": "fail", "why": "w", "votes": {"new": 6, "old": 6}},
             {"name": "his", "test": "t", "statement": "01-a", "expect": "fail", "why": "w", "votes": {"new": 1},
              "for_the_owner": True}]

    def run_main(self, answer, cap="2.9"):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "cases.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"cases": self.CASES}, f)
            asks = []

            def judge(prompt, system, cwd):
                asks.append(prompt)
                return answer(prompt)

            out = io.TextIOWrapper(io.BytesIO(), encoding="utf-8")
            with mock.patch.object(grader_check, "CASES", path), mock.patch.object(run_tests, "ask_judge", judge), \
                    mock.patch.object(grader_check, "prompts", lambda c, d: {w: (f"{c['name']} {w}", "") for w in grader_check.WAYS}), \
                    mock.patch.object(sys, "argv", ["x", "--cap", cap]), contextlib.redirect_stdout(out):
                code = grader_check.main()
                out.flush()
                return code, out.buffer.getvalue().decode("utf-8"), asks

    def test_a_plain_case_called_wrongly_fails_it_and_an_unsettled_one_does_not(self):
        code, text, _ = self.run_main(lambda p: (p.startswith("his"), "So he says.", 0.01))
        self.assertEqual(code, 0)
        self.assertIn("| plain | t/01 | fail | 6 of 6 | - | 6 of 6 |", text)
        self.assertIn("| his | t/01 | fail (for the owner to settle) | 0 of 1 |", text)
        self.assertIn("- his: PASS. So he says.", text)
        self.assertEqual(self.run_main(lambda p: (True, "", 0.01))[0], 1)

    def test_it_stops_before_an_ask_that_could_pass_the_cap_and_names_what_is_left(self):
        _, text, asks = self.run_main(lambda p: (False, "", 0.20 if p.endswith("old") else 0.02), cap="1.0")
        self.assertEqual(len([a for a in asks if a.endswith("old")]), 1)
        self.assertIn("| plain | t/01 | fail | 6 of 6 | - | 1 of 1 (5 without a call) |", text)


class TheWorkflow(unittest.TestCase):
    def test_the_check_runs_by_hand_only_and_no_coach_runs_with_it(self):
        with open(os.path.join(ROOT, ".github", "workflows", "measure.yml"), encoding="utf-8") as f:
            text = f.read()
        jobs = dict(re.findall(r"(?m)^  ([a-z]+):\n((?:    .*\n|\s*\n|  #.*\n)+)", text[text.index("\njobs:"):]))
        self.assertIn("github.event_name == 'workflow_dispatch' && inputs.grader_check", jobs["grader"])
        self.assertNotIn("run_tests.py", jobs["grader"])
        for name in ("full", "join", "share"):
            self.assertRegex(jobs[name], r"(?m)^    if: .*!inputs\.grader_check", name)


if __name__ == "__main__":
    unittest.main()
